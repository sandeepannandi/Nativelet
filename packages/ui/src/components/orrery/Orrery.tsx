import React, { useEffect, useMemo, useRef } from 'react';
import { AccessibilityInfo, PanResponder, StyleSheet, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { buildOrEnvironment, buildOrLights, buildOrrery, frameOrCamera, updateOrrery } from './orreryModel';
import { orCreate, orDescribe, orDrag, orGrab, orRelease, orStep, type OrSim } from './orreryMath';

export type { OrSim } from './orreryMath';
export { orDescribe, orRatio, OR_PERIODS } from './orreryMath';

export type OrreryProps = {
  /** Width of the instrument in points. It keeps its proportions. Default: the window width less its margins, up to 420. */
  size?: number;
  /** Stop the clock and leave the crank where it is. Dragging still turns it. */
  paused?: boolean;
  reducedMotion?: boolean;
  /** Called with the mechanism's own account of where the arms are, after a drag. */
  onSaid?: (said: string) => void;
  style?: ViewStyle;
};

const ASPECT = 336 / 320;

const LABEL =
  'A brass orrery on a walnut base: a gilded sun on a central column, six arms carrying Mercury, Venus, Earth with its Moon, Mars, Jupiter and Saturn over an engraved calendar ring, with a ring of geared wheels under the arms and a crank at the side. Drag to turn the crank. One turn of the crank is one Earth year, and every arm turns at its own planet real rate, so Mercury laps the Earth four times while Saturn barely moves.';

/** The scene: the same buildOrrery group and the same lights the web preview draws. */
function Instrument({ sim, paused }: { sim: OrSim; paused: boolean }) {
  const parts = useMemo(() => buildOrrery(), []);
  const lights = useMemo(() => buildOrLights(), []);
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) frameOrCamera(camera);
  }, [camera]);

  useEffect(() => {
    const env = buildOrEnvironment(gl as unknown as THREE.WebGLRenderer);
    if (env) {
      scene.environment = env;
      scene.environmentIntensity = 0.5;
    }
  }, [gl, scene]);

  useFrame((_, dt) => {
    if (!paused) orStep(sim, Math.min(dt, 0.05));
    updateOrrery(parts, sim);
  });

  return (
    <>
      <primitive object={lights} />
      <primitive object={parts.root} />
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.004, 0]}>
        <planeGeometry args={[8, 8]} />
        <meshStandardMaterial color="#f4f1e8" roughness={0.95} metalness={0} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.002, 0]}>
        <circleGeometry args={[0.86, 48]} />
        <meshBasicMaterial color="#3a2f21" transparent opacity={0.2} />
      </mesh>
    </>
  );
}

export function Orrery({ size, paused = false, reducedMotion = false, onSaid, style }: OrreryProps) {
  const win = useWindowDimensions();
  const width = Math.max(200, Math.min(size ?? win.width - 48, 420));
  const height = Math.round(width * ASPECT);
  const sim = useMemo(() => orCreate(), []);
  const last = useRef({ x: 0, y: 0 });

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          last.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
          orGrab(sim);
        },
        onPanResponderMove: (e) => {
          const { pageX, pageY } = e.nativeEvent;
          const dx = pageX - last.current.x;
          const dy = pageY - last.current.y;
          last.current = { x: pageX, y: pageY };
          orDrag(sim, (dx - dy * 0.6) / 70, 1 / 60);
        },
        onPanResponderRelease: () => {
          orRelease(sim);
          const said = orDescribe(sim);
          AccessibilityInfo.announceForAccessibility(said);
          onSaid?.(said);
        },
        onPanResponderTerminate: () => orRelease(sim),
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
        camera={{ fov: 30, near: 0.1, far: 40, position: [1.55, 1.12, 3.9] }}
        gl={{ antialias: true, alpha: true }}
        onCreated={({ gl }) => {
          gl.toneMapping = THREE.ACESFilmicToneMapping;
          gl.toneMappingExposure = 1.05;
        }}
      >
        <Instrument sim={sim} paused={paused || reducedMotion} />
      </Canvas>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { overflow: 'hidden', borderRadius: 12, backgroundColor: '#f4f1e8' },
});
