"use client";
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { buildOrEnvironment, buildOrLights, buildOrrery, frameOrCamera, updateOrrery } from '../../packages/ui/src/components/orrery/orreryModel';
import { orCreate, orDescribe, orDrag, orGrab, orRelease, orStep } from '../../packages/ui/src/components/orrery/orreryMath';
import styles from './orrery.module.css';

export function OrreryPreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [said, setSaid] = useState('');
  const [failed, setFailed] = useState('');

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setFailed('This browser could not start WebGL, so the three-dimensional preview is not available here. The native source is in the Code tab.');
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(320, 336, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(30, 320 / 336, 0.1, 40);
    frameOrCamera(camera);
    scene.add(buildOrLights());
    const env = buildOrEnvironment(renderer);
    if (env) {
      scene.environment = env;
      scene.environmentIntensity = 0.5;
    }

    // the instrument stands on a sheet of paper, the way every other component does
    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 8),
      new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.95, metalness: 0 }),
    );
    paper.rotation.x = -Math.PI / 2;
    paper.position.y = -0.004;
    scene.add(paper);

    const parts = buildOrrery();
    scene.add(parts.root);

    // a soft contact shadow under the drum
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.86, 48),
      new THREE.MeshBasicMaterial({ color: 0x3a2f21, transparent: true, opacity: 0.2 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -0.002;
    scene.add(shadow);

    const sim = orCreate();
    let raf = 0;
    let last = 0;
    let tick = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      orStep(sim, dt);
      updateOrrery(parts, sim);
      renderer.render(scene, camera);
      if (++tick % 12 === 0) setSaid(orDescribe(sim));
    };
    raf = requestAnimationFrame(loop);

    // drag anywhere to turn the crank
    let pointer = -1;
    let px = 0;
    let py = 0;
    const down = (e: PointerEvent) => {
      if (pointer !== -1) return;
      pointer = e.pointerId;
      try {
        el.setPointerCapture(pointer);
      } catch {
        // a pointer that is already gone cannot be captured; the drag still works
      }
      px = e.clientX;
      py = e.clientY;
      orGrab(sim);
      el.focus();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const dx = e.clientX - px;
      const dy = e.clientY - py;
      px = e.clientX;
      py = e.clientY;
      orDrag(sim, (dx - dy * 0.6) / 70, 1 / 60);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
      orRelease(sim);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        orGrab(sim);
        orDrag(sim, 0.5, 1 / 8);
        orRelease(sim);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        orGrab(sim);
        orDrag(sim, -0.2, 1 / 4);
        orRelease(sim);
      } else if (e.key === ' ') {
        e.preventDefault();
        orGrab(sim);
        orDrag(sim, 1.2, 1 / 60);
        orRelease(sim);
      }
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('keydown', key);
    return () => {
      cancelAnimationFrame(raf);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('keydown', key);
      renderer.dispose();
    };
  }, []);

  if (failed) return <p role="status">{failed}</p>;
  return (
    <div className={styles.stage}>
      <canvas
        ref={canvas}
        className={styles.canvas}
        width={320}
        height={336}
        tabIndex={0}
        role="img"
        aria-label={`A brass orrery on a walnut base: a gilded sun on a central column, six arms carrying Mercury, Venus, Earth with its Moon, Mars, Jupiter and Saturn, a ring of geared wheels under the arms, and a calendar ring engraved in the base. Drag to turn the crank: one turn of the crank is one Earth year, and every arm turns at its own planet's real rate, so Mercury laps the Earth four times while Saturn barely moves. ${said}`}
      />
    </div>
  );
}
