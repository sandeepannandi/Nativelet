import * as THREE from 'three';
import {
  FORM_TARGET,
  GARMENTS,
  cameraPosition,
  clearGrab,
  clothCentroid,
  coastCamera,
  createCamera,
  createCloth,
  fitRelease,
  orbitCamera,
  placeCloth,
  railSlot,
  setGrab,
  setHanging,
  setWorn,
  settleRest,
  stepCloth,
  translateCloth,
  type Camera,
  type GarmentSpec,
} from './fittingMath';
import {
  createEnvironment,
  createFabricTexture,
  createFloor,
  createForm,
  createFormDetails,
  createGarment,
  createLights,
  createRail,
  createStand,
  frameCamera,
  syncGarment,
  type GarmentObject,
} from './fittingModel';

/**
 * The room and the hands that work it, with no React in it: the React Native
 * component and the web preview both drive this, so the interaction is one
 * implementation rather than two.
 */

export type Phase = 'idle' | 'orbit' | 'carry' | 'pull';

type Piece = {
  spec: GarmentSpec;
  object: GarmentObject;
  home: Float32Array;
  restCentre: Float32Array;
  phase: 'rail' | 'carry' | 'worn' | 'return' | 'settling';
};

export type Director = {
  root: THREE.Group;
  camera: THREE.PerspectiveCamera;
  update: (dt: number) => void;
  pointerDown: (nx: number, ny: number) => void;
  pointerMove: (nx: number, ny: number) => void;
  pointerUp: () => void;
  orbitBy: (dx: number, dy: number) => void;
  cancel: () => void;
  describe: () => string;
  environment: (renderer: THREE.WebGLRenderer) => THREE.Texture | null;
  resize: (width: number, height: number) => void;
  dispose: () => void;
};

const CARRY_PLANE = new THREE.Plane();
const PULL_PLANE = new THREE.Plane();
const RAY = new THREE.Raycaster();
const HIT = new THREE.Vector3();
const NDC = new THREE.Vector2();
const CAM_POS = new Float32Array(3);
const CENTROID = new Float32Array(3);
const FORWARD = new THREE.Vector3();
const SCRATCH = new THREE.Vector3();

function homePositions(spec: GarmentSpec, index: number): Float32Array {
  const slot = railSlot(index);
  const cloth = createCloth(spec);
  placeCloth(cloth, slot.x, slot.y, slot.z, slot.rotY);
  return Float32Array.from(cloth.pos);
}

export function createDirector(): Director {
  const root = new THREE.Group();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 40);
  frameCamera(camera);

  const cam: Camera = createCamera();
  const fabric = createFabricTexture();

  root.add(createLights());
  root.add(createFloor());
  root.add(createForm());
  root.add(createFormDetails());
  root.add(createStand());
  root.add(createRail(GARMENTS.length));

  const pieces: Piece[] = GARMENTS.map((spec, index) => {
    const object = createGarment(spec, fabric);
    root.add(object.mesh);
    const home = homePositions(spec, index);
    object.cloth.pos.set(home);
    object.cloth.prev.set(home);
    syncGarment(object);
    const restCentre = clothCentroid(object.cloth, new Float32Array(3));
    return { spec, object, home, restCentre, phase: 'rail' as const };
  });

  // one garment starts on the form, so the room is dressed when it opens
  const opening = pieces[0];
  opening.phase = 'worn';
  opening.object.cloth.pos.set(opening.object.cloth.rest);
  opening.object.cloth.prev.set(opening.object.cloth.rest);
  setWorn(opening.object.cloth, true);
  // the cut fabric relaxes onto the form once, then keeps the shape it took
  for (let i = 0; i < 30; i++) stepCloth(opening.object.cloth, 1 / 60, { iterations: 6 });
  settleRest(opening.object.cloth);
  syncGarment(opening.object);
  for (const piece of pieces.slice(1)) {
    setHanging(piece.object.cloth, true);
    // let the fabric hang once, then leave it settled: a rail does not move
    for (let i = 0; i < 90; i++) stepCloth(piece.object.cloth, 1 / 60, { iterations: 6 });
    syncGarment(piece.object);
  }

  let phase: Phase = 'idle';
  let active = -1;
  const grabOffset = new THREE.Vector3();
  let lastNx = 0;
  let lastNy = 0;
  let frame = 0;

  const setCamera = () => {
    cameraPosition(cam, CAM_POS);
    camera.position.set(CAM_POS[0], CAM_POS[1], CAM_POS[2]);
    camera.lookAt(FORM_TARGET[0], FORM_TARGET[1], FORM_TARGET[2]);
  };
  setCamera();

  function pick(nx: number, ny: number): { index: number; point: THREE.Vector3 } | null {
    NDC.set(nx, ny);
    RAY.setFromCamera(NDC, camera);
    const meshes = pieces.map((p) => p.object.mesh);
    const hits = RAY.intersectObjects(meshes, false);
    if (!hits.length) return null;
    const index = pieces.findIndex((p) => p.object.mesh === hits[0].object);
    if (index < 0) return null;
    return { index, point: hits[0].point.clone() };
  }

  function planePoint(nx: number, ny: number, plane: THREE.Plane, out: THREE.Vector3): THREE.Vector3 {
    NDC.set(nx, ny);
    RAY.setFromCamera(NDC, camera);
    return RAY.ray.intersectPlane(plane, out) ?? out.copy(plane.coplanarPoint(SCRATCH));
  }

  function overForm(nx: number, ny: number): boolean {
    const p = new THREE.Vector3(0, 1.02, 0).project(camera);
    const dx = nx - p.x;
    const dy = ny - p.y;
    return Math.abs(dx) < 0.52 && Math.abs(dy) < 0.62;
  }

  function nearestParticle(piece: Piece, point: THREE.Vector3): number {
    let best = 0;
    let bestD = Infinity;
    const pos = piece.object.cloth.pos;
    for (let i = 0; i < piece.object.cloth.count; i++) {
      const k = i * 3;
      const dx = pos[k] - point.x;
      const dy = pos[k + 1] - point.y;
      const dz = pos[k + 2] - point.z;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  return {
    root,
    camera,

    environment(renderer: THREE.WebGLRenderer) {
      return createEnvironment(renderer);
    },

    resize(width: number, height: number) {
      camera.aspect = width / Math.max(1, height);
      camera.updateProjectionMatrix();
    },

    update(dt: number) {
      const step = Math.min(dt, 1 / 30);
      coastCamera(cam, step);
      setCamera();
      frame++;
      for (const piece of pieces) {
        if (piece.phase === 'worn') {
          stepCloth(piece.object.cloth, step, { selfCollide: frame % 2 === 0, iterations: 6 });
          syncGarment(piece.object);
        } else if (piece.phase === 'settling') {
          const pos = piece.object.cloth.pos;
          const rest = piece.object.cloth.rest;
          const k = Math.min(1, step * 8);
          let moved = 0;
          for (let i = 0; i < pos.length; i++) {
            const d = (rest[i] - pos[i]) * k;
            pos[i] += d;
            moved += Math.abs(d);
          }
          piece.object.cloth.prev.set(pos);
          if (moved < 0.03) {
            pos.set(rest);
            piece.object.cloth.prev.set(rest);
            setWorn(piece.object.cloth, true);
            for (let i = 0; i < 30; i++) stepCloth(piece.object.cloth, 1 / 60, { iterations: 6 });
            settleRest(piece.object.cloth);
            piece.phase = 'worn';
          }
          syncGarment(piece.object);
        } else if (piece.phase === 'carry') {
          syncGarment(piece.object);
        } else if (piece.phase === 'return') {
          const pos = piece.object.cloth.pos;
          const home = piece.home;
          let moved = 0;
          for (let i = 0; i < pos.length; i++) {
            const d = (home[i] - pos[i]) * Math.min(1, step * 9);
            pos[i] += d;
            moved += Math.abs(d);
          }
          piece.object.cloth.prev.set(pos);
          if (moved < 0.004) {
            pos.set(home);
            piece.object.cloth.prev.set(home);
            piece.phase = 'rail';
            setHanging(piece.object.cloth, true);
            for (let i = 0; i < 60; i++) stepCloth(piece.object.cloth, 1 / 60, { iterations: 6 });
            syncGarment(piece.object);
          }
          syncGarment(piece.object);
        }
      }
    },

    pointerDown(nx: number, ny: number) {
      lastNx = nx;
      lastNy = ny;
      const hit = pick(nx, ny);
      if (!hit) {
        phase = 'orbit';
        return;
      }
      const piece = pieces[hit.index];
      if (piece.phase === 'worn') {
        phase = 'pull';
        active = hit.index;
        camera.getWorldDirection(FORWARD);
        PULL_PLANE.setFromNormalAndCoplanarPoint(FORWARD, hit.point);
        setGrab(piece.object.cloth, nearestParticle(piece, hit.point), hit.point.x, hit.point.y, hit.point.z);
        return;
      }
      if (piece.phase === 'return') return;
      phase = 'carry';
      active = hit.index;
      clothCentroid(piece.object.cloth, CENTROID);
      camera.getWorldDirection(FORWARD);
      CARRY_PLANE.setFromNormalAndCoplanarPoint(
        FORWARD,
        new THREE.Vector3(CENTROID[0], CENTROID[1], CENTROID[2]),
      );
      grabOffset.set(hit.point.x - CENTROID[0], hit.point.y - CENTROID[1], hit.point.z - CENTROID[2]);
      piece.phase = 'carry';
      setHanging(piece.object.cloth, false);
    },

    pointerMove(nx: number, ny: number) {
      const dNx = nx - lastNx;
      const dNy = ny - lastNy;
      lastNx = nx;
      lastNy = ny;

      if (phase === 'orbit') {
        orbitCamera(cam, dNx * 100, dNy * 100);
        setCamera();
        return;
      }
      if (active < 0) return;
      const piece = pieces[active];

      if (phase === 'carry') {
        const target = planePoint(nx, ny, CARRY_PLANE, HIT);
        target.sub(grabOffset);
        clothCentroid(piece.object.cloth, CENTROID);
        translateCloth(
          piece.object.cloth,
          target.x - CENTROID[0],
          target.y - CENTROID[1],
          target.z - CENTROID[2],
        );
        return;
      }

      if (phase === 'pull') {
        const target = planePoint(nx, ny, PULL_PLANE, HIT);
        setGrab(piece.object.cloth, piece.object.cloth.grab, target.x, target.y, target.z);
      }
    },

    orbitBy(dx: number, dy: number) {
      orbitCamera(cam, dx * 100, dy * 100);
      setCamera();
    },

    pointerUp() {
      if (phase === 'carry' && active >= 0) {
        const piece = pieces[active];
        if (overForm(lastNx, lastNy)) {
          for (const other of pieces) {
            if (other !== piece && other.phase === 'worn') {
              setWorn(other.object.cloth, false);
              other.phase = 'return';
            }
          }
          setWorn(piece.object.cloth, false);
          piece.phase = 'settling';
        } else {
          setWorn(piece.object.cloth, false);
          piece.phase = 'return';
        }
      }
      if (phase === 'pull' && active >= 0) {
        const piece = pieces[active];
        const grabbed = piece.object.cloth.grab;
        const k = grabbed >= 0 ? grabbed * 3 : 0;
        const reach = Math.hypot(piece.object.cloth.pos[k], piece.object.cloth.pos[k + 2]);
        clearGrab(piece.object.cloth);
        clothCentroid(piece.object.cloth, CENTROID);
        if (fitRelease(CENTROID) !== 'worn' || reach > 0.62) {
          setWorn(piece.object.cloth, false);
          piece.phase = 'return';
        }
      }
      phase = 'idle';
      active = -1;
    },

    cancel() {
      if (phase === 'pull' && active >= 0) clearGrab(pieces[active].object.cloth);
      if (phase === 'carry' && active >= 0) pieces[active].phase = 'return';
      phase = 'idle';
      active = -1;
    },

    describe() {
      const worn = pieces.filter((p) => p.phase === 'worn');
      const onRail = pieces.filter((p) => p.phase === 'rail').length;
      const railWord = onRail === 1 ? 'garment' : 'garments';
      if (!worn.length) return `Nothing on the form, ${onRail} ${railWord} on the rail.`;
      return `${worn.map((p) => p.spec.name).join(' and ')} on the form, ${onRail} on the rail.`;
    },

    dispose() {
      root.traverse((object) => {
        const mesh = object as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((m) => m.dispose());
        else if (material) material.dispose();
      });
      fabric.dispose();
    },
  };
}
