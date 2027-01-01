import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  PanResponder,
  StyleSheet,
  View,
  useWindowDimensions,
  type GestureResponderEvent,
  type ViewStyle,
} from 'react-native';
import { Canvas, useFrame, useThree } from '@react-three/fiber/native';
import * as THREE from 'three';
import { createDirector, type Director } from './fittingDirector';

export type { Director } from './fittingDirector';

export type FittingRoomProps = {
  /** Width of the scene in points. It keeps its proportions. Default: the window width less its margins, up to 420. */
  size?: number;
  /** Leave the cloth settled and the camera still. Dragging still works. */
  reducedMotion?: boolean;
  /** Called with the room's own account of what is on the form, after a gesture. */
  onSaid?: (said: string) => void;
  style?: ViewStyle;
};

const ASPECT = 360 / 320;

const LABEL =
  'A fitting room: a linen dress form on a walnut stand, and a brass rail holding two hanging garments, a clay dress and an ink column, with a sage slip already on the form. Drag a garment off the rail and let go over the form to wear it; drag the fabric on the form to pull it and let go to watch it settle; drag the empty space to walk around the room.';

function Room({ director }: { director: Director }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const size = useThree((s) => s.size);
  const set = useThree((s) => s.set);

  useEffect(() => {
    set({ camera: director.camera });
  }, [set, director]);

  useEffect(() => {
    director.resize(size.width, size.height);
  }, [director, size.width, size.height]);

  useEffect(() => {
    const env = director.environment(gl as unknown as THREE.WebGLRenderer);
    if (env) {
      scene.environment = env;
      scene.environmentIntensity = 0.45;
    }
  }, [director, gl, scene]);

  useFrame((_, dt) => director.update(dt));

  return <primitive object={director.root} />;
}

export function FittingRoom({ size, reducedMotion = false, onSaid, style }: FittingRoomProps) {
  const window = useWindowDimensions();
  const width = size ?? Math.min(window.width - 32, 420);
  const height = width * ASPECT;
  const [said, setSaid] = useState('');

  const director = useMemo(() => createDirector(), []);
  const layout = useRef({ width, height });

  useEffect(() => {
    layout.current = { width, height };
    director.resize(width, height);
  }, [director, width, height]);

  useEffect(() => {
    if (reducedMotion) AccessibilityInfo.isReduceMotionEnabled().catch(() => undefined);
  }, [reducedMotion]);

  const pan = useMemo(() => {
    const toNdc = (event: GestureResponderEvent) => {
      const { locationX, locationY } = event.nativeEvent;
      const w = layout.current.width || 1;
      const h = layout.current.height || 1;
      return { nx: (locationX / w) * 2 - 1, ny: -((locationY / h) * 2 - 1) };
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (event) => {
        const { nx, ny } = toNdc(event);
        director.pointerDown(nx, ny);
      },
      onPanResponderMove: (event) => {
        const { nx, ny } = toNdc(event);
        director.pointerMove(nx, ny);
      },
      onPanResponderRelease: () => {
        director.pointerUp();
        const next = director.describe();
        setSaid(next);
        onSaid?.(next);
      },
      onPanResponderTerminate: () => {
        director.cancel();
      },
    });
  }, [director, onSaid]);

  return (
    <View style={[styles.stage, style]}>
      <View
        style={[styles.frame, { width, height }]}
        accessible
        accessibilityRole="image"
        accessibilityLabel={`${LABEL} ${said}`.trim()}
        accessibilityHint="Drag a garment onto the form, drag the fabric to pull it, or drag the room to turn around it."
        {...pan.panHandlers}
      >
        <Canvas
          style={StyleSheet.absoluteFill}
          dpr={[1, 2]}
          gl={{ antialias: true, alpha: false }}
          shadows
          onCreated={({ gl }) => {
            gl.setClearColor(0xf4f1e8, 1);
            gl.toneMapping = THREE.ACESFilmicToneMapping;
            gl.toneMappingExposure = 1.02;
          }}
        >
          <Room director={director} />
        </Canvas>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: 'center', justifyContent: 'center', width: '100%', paddingVertical: 12 },
  frame: { borderRadius: 18, overflow: 'hidden', backgroundColor: '#f4f1e8' },
});
