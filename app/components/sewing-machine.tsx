"use client";
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { buildEnvironment, buildLights, buildMachine, frameCamera, updateMachine } from '../../packages/ui/src/components/sewing-machine/machineModel';
import { smCreate, smDescribe, smDrag, smGrab, smRelease, smStep } from '../../packages/ui/src/components/sewing-machine/sewingMath';
import styles from './sewing-machine.module.css';

export function SewingMachinePreview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [said, setSaid] = useState('');
  const [failed, setFailed] = useState('');

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (err) {
      setFailed('This browser could not start WebGL, so the three-dimensional preview is not available here. The native source is in the Code tab.');
      return;
    }
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(320, 336, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 320 / 336, 0.1, 40);
    frameCamera(camera);
    scene.add(buildLights());
    const env = buildEnvironment(renderer);
    if (env) { scene.environment = env; scene.environmentIntensity = 0.45; }

    // the machine stands on a sheet of paper, the way every other component does
    const paper = new THREE.Mesh(
      new THREE.PlaneGeometry(6, 6),
      new THREE.MeshStandardMaterial({ color: 0xf4f1e8, roughness: 0.95, metalness: 0 }),
    );
    paper.rotation.x = -Math.PI / 2;
    paper.position.y = -0.56;
    scene.add(paper);

    const parts = buildMachine();
    parts.root.rotation.y = -0.26;
    scene.add(parts.root);

    // a soft contact shadow under the machine
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 0.9),
      new THREE.MeshBasicMaterial({ color: 0x3a2f21, transparent: true, opacity: 0.22 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0.05, -0.553, 0.05);
    scene.add(shadow);

    const sim = smCreate();
    let raf = 0;
    let last = 0;
    let tick = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      smStep(sim, dt);
      updateMachine(parts, sim);
      renderer.render(scene, camera);
      if (++tick % 12 === 0) setSaid(smDescribe(sim));
    };
    raf = requestAnimationFrame(loop);

    // drag anywhere to turn the handwheel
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
      smGrab(sim);
      el.focus();
    };
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      const dx = e.clientX - px;
      const dy = e.clientY - py;
      px = e.clientX;
      py = e.clientY;
      const dt = 1 / 60;
      smDrag(sim, Math.max(0, (dx - dy * 0.6) / 90), dt);
    };
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return;
      pointer = -1;
      smRelease(sim);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        smGrab(sim);
        smDrag(sim, 0.22, 1 / 8);
        smRelease(sim);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        smGrab(sim);
        smDrag(sim, 0.06, 1 / 4);
        smRelease(sim);
      } else if (e.key === ' ') {
        e.preventDefault();
        smGrab(sim);
        smDrag(sim, 0.5, 1 / 60);
        smRelease(sim);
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
        aria-label={`A lockstitch sewing machine in three dimensions: black enamel with gold decals, chrome handwheel and needle plate, a spool of thread and cloth under the presser foot. Drag to turn the handwheel: one turn of the shaft is one stitch. The needle takes the thread through the cloth, the rotary hook catches the loop and carries it round the bobbin, the take-up lever draws it tight, and the feed dogs step the cloth on while the needle is clear. Keys: right arrow turns it on, left arrow a little, space flicks the wheel. ${said}`}
      />
    </div>
  );
}
