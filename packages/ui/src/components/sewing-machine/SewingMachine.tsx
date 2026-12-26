import React, { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, PanResponder, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { buildEnvironment, buildLights, buildMachine, frameCamera, updateMachine } from './machineModel';
import { smCreate, smDescribe, smDrag, smGrab, smRelease, smStep, type SmSim } from './sewingMath';

export type { SmSim } from './sewingMath';
export { smDescribe } from './sewingMath';

export type SewingMachineProps = {
  /** Width of the machine in points. It keeps its proportions. Default: the window width less its margins, up to 420. */
  size?: number;
  /** Stop the clock and leave the shaft where it is. Dragging still turns it. */
  paused?: boolean;
  reducedMotion?: boolean;
  /** Called with the mechanism's own account of where the shaft is, after a drag. */
  onSaid?: (said: string) => void;
  style?: ViewStyle;
};

const ASPECT = 336 / 320;

const LABEL =
  'A lockstitch sewing machine in three dimensions: black enamel with gold decals, a chrome handwheel and needle plate, a spool of thread and cloth under the presser foot. Drag to turn the handwheel. One turn of the shaft is one stitch: the needle takes the thread through the cloth, the rotary hook catches the loop and carries it round the bobbin, the take-up lever draws it tight, and the feed dogs step the cloth on while the needle is clear.';

/** The scene: the same buildMachine group and the same lights the web preview draws. */
function Machine({ sim, paused }: { sim: SmSim; paused: boolean }) {
  const parts = useMemo(() => buildMachine(), []);
  const lights = useMemo(() => buildLights(), []);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) frameCamera(camera);
    parts.root.rotation.y = -0.26;
  }, [camera, parts]);

  useEffect(() => {
    const env = buildEnvironment(gl as unknown as THREE.WebGLRenderer);
    if (env) {
      scene.environment = env;
      scene.environmentIntensity = 0.45;
    }
  }, [gl, scene]);

  useFrame((_, dt) => {
    if (!paused) smStep(sim, Math.min(dt, 0.05));
    updateMachine(parts, sim);
  });

  return (
    <>
      <primitive object={lights} />
      <primitive object={parts.root} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.56, 0]}>
        <planeGeometry args={[6, 6]} />
        <meshStandardMaterial color="#f4f1e8" roughness={0.95} metalness={0} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0.05, -0.553, 0.05]}>
        <planeGeometry args={[1.9, 0.9]} />
        <meshBasicMaterial color="#3a2f21" transparent opacity={0.22} />
      </mesh>
    </>
  );
}

export function SewingMachine({ size, paused = false, reducedMotion = false, onSaid, style }: SewingMachineProps) {
  const win = useWindowDimensions();
  const width = Math.max(200, Math.min(size ?? win.width - 48, 420));
  const height = Math.round(width * ASPECT);
  const sim = useMemo(() => smCreate(), []);
  const last = useRef({ x: 0, y: 0 });

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          last.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
          smGrab(sim);
        },
        onPanResponderMove: (e) => {
          const { pageX, pageY } = e.nativeEvent;
          const dx = pageX - last.current.x;
          const dy = pageY - last.current.y;
          last.current = { x: pageX, y: pageY };
          smDrag(sim, Math.max(0, (dx - dy * 0.6) / 90), 1 / 60);
        },
        onPanResponderRelease: () => {
          smRelease(sim);
          const said = smDescribe(sim);
          AccessibilityInfo.announceForAccessibility(said);
          onSaid?.(said);
        },
        onPanResponderTerminate: () => smRelease(sim),
      }),
    [sim, onSaid],
  );

  return (
    <View
      style={[styles.stage, { width, height }, style]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={LABEL}
      {...responder.panHandlers}
    >
      <Canvas
        style={{ width, height }}
        camera={{ fov: 32, near: 0.1, far: 40, position: [1.55, 0.6, 3.25] }}
        gl={{ antialias: true, alpha: true }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.1;
        }}
      >
        <Machine sim={sim} paused={paused || reducedMotion} />
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { overflow: 'hidden', borderRadius: 12, backgroundColor: '#f4f1e8' },
});
