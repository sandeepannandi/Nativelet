import * as THREE from 'three';
import {
  BODY_BOTTOM,
  BODY_TOP,
  CAMERA_FOV,
  FORM_TARGET,
  RAIL,
  bodyRadiusAt,
  createCloth,
  railSlot,
  type Cloth,
  type GarmentSpec,
} from './fittingMath';

/* A warm studio, a pale paper floor and one linen dress form on a walnut stand.
   The same builder is used by the React Native component and by the web
   preview, so the two cannot drift apart. */

export const PAPER = 0xf4f1e8;
const LINEN = 0xe9e2d6;
const WALNUT = 0x6b4a33;
const BRASS = 0xb08d57;

/** A woven fabric, as a small repeating texture rather than a photo. */
export function createFabricTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const warp = Math.sin((x / size) * Math.PI * 32) * 0.5 + 0.5;
      const weft = Math.sin((y / size) * Math.PI * 32) * 0.5 + 0.5;
      const over = ((Math.floor(x / 4) + Math.floor(y / 4)) % 2) === 0;
      const thread = over ? warp : weft;
      const slub = Math.sin((y / size) * Math.PI * 6 + x * 0.11) * 0.5 + 0.5;
      const v = 214 + thread * 26 + slub * 10;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v * 0.99;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** The torso: a surface of revolution that the cloth collides with. */
export function createForm(): THREE.Mesh {
  const segments = 56;
  const rows = 44;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    const y = BODY_BOTTOM + (BODY_TOP - BODY_BOTTOM) * t;
    const { rx, rz } = bodyRadiusAt(y);
    for (let s = 0; s < segments; s++) {
      const theta = (s / segments) * Math.PI * 2;
      positions.push(rx * Math.sin(theta), y, rz * Math.cos(theta));
      uvs.push(s / segments, t);
    }
  }
  for (let r = 0; r < rows - 1; r++) {
    for (let s = 0; s < segments; s++) {
      const a = r * segments + s;
      const b = r * segments + ((s + 1) % segments);
      const c = (r + 1) * segments + s;
      const d = (r + 1) * segments + ((s + 1) % segments);
      indices.push(a, c, b, b, c, d);
    }
  }

  // close the hem of the form and its neck
  const bottom = bodyRadiusAt(BODY_BOTTOM);
  const bottomCentre = positions.length / 3;
  positions.push(0, BODY_BOTTOM, 0);
  uvs.push(0.5, 0);
  for (let s = 0; s < segments; s++) {
    indices.push(bottomCentre, (s + 1) % segments, s);
  }
  const topRing = (rows - 1) * segments;
  const top = bodyRadiusAt(BODY_TOP);
  const topCentre = positions.length / 3;
  positions.push(0, BODY_TOP, 0);
  uvs.push(0.5, 1);
  for (let s = 0; s < segments; s++) {
    indices.push(topCentre, topRing + s, topRing + ((s + 1) % segments));
  }
  void bottom;
  void top;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ color: LINEN, roughness: 0.92, metalness: 0.02 }),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.name = 'form';
  return mesh;
}

/** The neck and the waist tape, so the form reads as a form and not a vase. */
export function createFormDetails(): THREE.Group {
  const group = new THREE.Group();
  const neck = new THREE.Mesh(
    new THREE.CylinderGeometry(0.062, 0.072, 0.13, 28, 1, true),
    new THREE.MeshStandardMaterial({ color: LINEN, roughness: 0.92, side: THREE.DoubleSide }),
  );
  neck.position.y = BODY_TOP + 0.055;
  group.add(neck);

  const cap = new THREE.Mesh(
    new THREE.SphereGeometry(0.062, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: LINEN, roughness: 0.9 }),
  );
  cap.position.y = BODY_TOP + 0.12;
  group.add(cap);

  const waist = bodyRadiusAt(1.0);
  const tape = new THREE.Mesh(
    new THREE.TorusGeometry(1, 0.0075, 8, 64),
    new THREE.MeshStandardMaterial({ color: 0xd8cfbe, roughness: 0.7 }),
  );
  tape.rotation.x = Math.PI / 2;
  tape.position.y = 1.0;
  tape.scale.set(waist.rx + 0.004, waist.rz + 0.004, 1);
  group.add(tape);

  const collar = new THREE.Mesh(
    new THREE.TorusGeometry(0.075, 0.008, 8, 40),
    new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.35, metalness: 0.85 }),
  );
  collar.rotation.x = Math.PI / 2;
  collar.position.y = BODY_TOP + 0.005;
  group.add(collar);
  return group;
}

/** Walnut stand: a turned pole and a weighted base. */
export function createStand(): THREE.Group {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: WALNUT, roughness: 0.52, metalness: 0.05 });
  const brass = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.34, metalness: 0.9 });

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.026, 0.5, 20), wood);
  pole.position.y = 0.27;
  pole.castShadow = true;
  group.add(pole);

  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.235, 0.25, 0.028, 40), wood);
  base.position.y = 0.016;
  base.castShadow = true;
  base.receiveShadow = true;
  group.add(base);

  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.215, 0.006, 8, 48), brass);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.032;
  group.add(ring);

  const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.05, 20), brass);
  foot.position.y = 0.05;
  group.add(foot);
  return group;
}

/** The rail the garments hang on, with one hook per slot. */
export function createRail(slots = 3): THREE.Group {
  const group = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: WALNUT, roughness: 0.5, metalness: 0.05 });
  const brass = new THREE.MeshStandardMaterial({ color: BRASS, roughness: 0.32, metalness: 0.9 });
  const left = RAIL.firstX - 0.13;
  const right = RAIL.firstX + (slots - 1) * RAIL.spacing + 0.13;
  const span = right - left;
  const mid = (left + right) / 2;

  for (const x of [left, right]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, RAIL.topY - 0.02, 14), brass);
    post.position.set(x, (RAIL.topY - 0.02) / 2, RAIL.z);
    post.castShadow = true;
    group.add(post);
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.014, 20), wood);
    foot.position.set(x, 0.007, RAIL.z);
    group.add(foot);
  }

  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, span, 16), brass);
  bar.rotation.z = Math.PI / 2;
  bar.position.set(mid, RAIL.topY, RAIL.z);
  bar.castShadow = true;
  group.add(bar);

  for (let i = 0; i < slots; i++) {
    const slot = railSlot(i);
    const hook = new THREE.Mesh(new THREE.TorusGeometry(0.032, 0.005, 8, 24, Math.PI * 1.35), brass);
    hook.position.set(slot.x, RAIL.topY - 0.012, slot.z);
    hook.rotation.y = Math.PI / 2;
    group.add(hook);
  }
  return group;
}

export type GarmentObject = {
  cloth: Cloth;
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
};

/** One garment: a live cloth and the mesh that draws it. */
export function createGarment(spec: GarmentSpec, fabric: THREE.Texture): GarmentObject {
  const cloth = createCloth(spec);
  const geometry = new THREE.BufferGeometry();
  const position = new THREE.BufferAttribute(cloth.pos, 3);
  position.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', position);
  const uv = new Float32Array(cloth.count * 2);
  for (let v = 0; v < cloth.nv; v++) {
    for (let u = 0; u < cloth.nu; u++) {
      const i = v * cloth.nu + u;
      uv[i * 2] = u / cloth.nu;
      uv[i * 2 + 1] = 1 - v / (cloth.nv - 1);
    }
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geometry.setIndex(new THREE.BufferAttribute(cloth.indices, 1));

  const material = new THREE.MeshStandardMaterial({
    color: spec.color,
    map: fabric,
    roughness: 0.88,
    metalness: 0,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  mesh.name = spec.id;
  return { cloth, mesh, geometry };
}

/** Copy the solver's positions onto the mesh. */
export function syncGarment(garment: GarmentObject): void {
  const attr = garment.geometry.getAttribute('position') as THREE.BufferAttribute;
  attr.needsUpdate = true;
  garment.geometry.computeVertexNormals();
  garment.geometry.computeBoundingSphere();
}

/** One warm key, a cool fill, a rim and a soft sky. */
export function createLights(): THREE.Group {
  const group = new THREE.Group();
  const sky = new THREE.HemisphereLight(0xfff7ec, 0x9a9384, 0.75);
  group.add(sky);

  const key = new THREE.DirectionalLight(0xfff2df, 1.9);
  key.position.set(2.4, 3.4, 2.6);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 12;
  key.shadow.camera.left = -2.5;
  key.shadow.camera.right = 2.5;
  key.shadow.camera.top = 3;
  key.shadow.camera.bottom = -0.5;
  key.shadow.bias = -0.0009;
  group.add(key);

  const fill = new THREE.DirectionalLight(0xdfe8ff, 0.55);
  fill.position.set(-2.8, 1.6, 1.8);
  group.add(fill);

  const rim = new THREE.DirectionalLight(0xfff0d8, 0.7);
  rim.position.set(-1.2, 2.4, -3.2);
  group.add(rim);
  return group;
}

/** The floor the scene stands on, with a soft shadow under the form. */
export function createFloor(): THREE.Group {
  const group = new THREE.Group();
  const paper = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 9),
    new THREE.MeshStandardMaterial({ color: PAPER, roughness: 0.96, metalness: 0 }),
  );
  paper.rotation.x = -Math.PI / 2;
  paper.receiveShadow = true;
  group.add(paper);

  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      const dx = (x / (size - 1) - 0.5) * 2;
      const dy = (y / (size - 1) - 0.5) * 2;
      const d = Math.min(1, Math.sqrt(dx * dx + dy * dy));
      const a = Math.pow(1 - d, 2.2) * 190;
      data[i] = 90;
      data[i + 1] = 78;
      data[i + 2] = 64;
      data[i + 3] = a;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.needsUpdate = true;
  const blob = new THREE.Mesh(
    new THREE.PlaneGeometry(2.6, 2.6),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  blob.rotation.x = -Math.PI / 2;
  blob.position.set(-0.2, 0.002, -0.1);
  group.add(blob);
  return group;
}

/** A studio gradient as an environment, so linen and brass have something to catch. */
export function createEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture | null {
  try {
    const w = 64;
    const h = 32;
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      const v = y / (h - 1);
      let r: number;
      let g: number;
      let b: number;
      if (v < 0.5) {
        const t = v / 0.5;
        r = 250 - t * 26;
        g = 246 - t * 26;
        b = 238 - t * 22;
      } else {
        const t = (v - 0.5) / 0.5;
        r = 224 - t * 96;
        g = 220 - t * 96;
        b = 216 - t * 96;
      }
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        data[i] = r;
        data[i + 1] = g;
        data[i + 2] = b;
        data[i + 3] = 255;
      }
    }
    const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
    tex.mapping = THREE.EquirectangularReflectionMapping;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromEquirectangular(tex).texture;
    pmrem.dispose();
    tex.dispose();
    return env;
  } catch {
    return null;
  }
}

export function frameCamera(camera: THREE.PerspectiveCamera): void {
  camera.fov = CAMERA_FOV;
  camera.near = 0.1;
  camera.far = 40;
  camera.lookAt(FORM_TARGET[0], FORM_TARGET[1], FORM_TARGET[2]);
  camera.updateProjectionMatrix();
}
