"use client";
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { createDirector } from '../../packages/ui/src/components/fitting-room/fittingDirector';
import styles from './fitting-room.module.css';

const W = 320;
const H = 360;

const LABEL =
  'A fitting room: a linen dress form on a walnut stand, and a brass rail holding two hanging garments, a clay dress and an ink column, with a sage slip already on the form. Drag a garment off the rail and let go over the form to wear it; drag the fabric on the form to pull it and let go to watch it settle; drag the empty space to walk around the room.';

export function FittingRoomPreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [said, setSaid] = useState('');
  const [failed, setFailed] = useState('');

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas: el,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch {
      setFailed(
        'This browser could not start WebGL, so the three-dimensional preview is not available here. The native source is in the Code tab.',
      );
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(W, H, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const director = createDirector();
    director.resize(W, H);
    const env = director.environment(renderer);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf4f1e8);
    scene.add(director.root);
    if (env) {
      scene.environment = env;
      scene.environmentIntensity = 0.45;
    }

    const toNdc = (event: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      return {
        nx: ((event.clientX - rect.left) / rect.width) * 2 - 1,
        ny: -(((event.clientY - rect.top) / rect.height) * 2 - 1),
      };
    };

    const down = (event: PointerEvent) => {
      el.setPointerCapture(event.pointerId);
      const { nx, ny } = toNdc(event);
      director.pointerDown(nx, ny);
    };
    const move = (event: PointerEvent) => {
      if (!el.hasPointerCapture(event.pointerId)) return;
      const { nx, ny } = toNdc(event);
      director.pointerMove(nx, ny);
    };
    const up = (event: PointerEvent) => {
      if (el.hasPointerCapture(event.pointerId)) el.releasePointerCapture(event.pointerId);
      director.pointerUp();
      setSaid(director.describe());
    };
    const cancel = () => director.cancel();

    const key = (event: KeyboardEvent) => {
      const step = 0.12;
      if (event.key === 'ArrowLeft') director.orbitBy(-step, 0);
      else if (event.key === 'ArrowRight') director.orbitBy(step, 0);
      else if (event.key === 'ArrowUp') director.orbitBy(0, -step);
      else if (event.key === 'ArrowDown') director.orbitBy(0, step);
      else return;
      event.preventDefault();
    };

    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('keydown', key);

    let raf = 0;
    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      director.update(dt);
      renderer.render(scene, director.camera);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('keydown', key);
      director.dispose();
      renderer.dispose();
    };
  }, []);

  if (failed) return <p role="status">{failed}</p>;

  return (
    <div className={styles.stage}>
      <canvas
        ref={canvas}
        className={styles.canvas}
        width={W}
        height={H}
        tabIndex={0}
        role="img"
        aria-label={`${LABEL} ${said}`.trim()}
      />
    </div>
  );
}
