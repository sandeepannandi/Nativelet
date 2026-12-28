"use client";
import { useEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import {
  SC_FOIL,
  SC_H,
  SC_W,
  scCopy,
  scCreate,
  scDescribe,
  scHitCopy,
  scReset,
  scReveal,
  scStep,
  scStroke,
  type ScState,
} from "../../packages/ui/src/components/scratch-card/scratchMath";
import {
  drawScratchFrame,
  makeFoilAssets,
} from "../../packages/ui/src/components/scratch-card/scratchCanvas";
import styles from "./scratch-card.module.css";

export type ScratchCardPreviewProps = {
  /** The code under the foil. */
  code?: string;
  /** Called with the code when the pill is pressed. */
  onCopy?: (code: string) => void;
  /** Called once the foil is off. */
  onReveal?: () => void;
  /** Open the preview in a given state, for the site's own screenshot harness. */
  demo?: "fresh" | "half" | "lifting" | "revealed" | "copied";
};

export function ScratchCardPreview({ code, onCopy, onReveal, demo }: ScratchCardPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [said, setSaid] = useState("");
  const [slow, setSlow] = useState(false);
  const systemReduce = useReducedMotion();
  const reduced = !!systemReduce;
  const latest = useRef({ slow, reduced, onCopy, onReveal });
  latest.current = { slow, reduced, onCopy, onReveal };
  const sim = useRef<ScState | null>(null);
  if (!sim.current) sim.current = scCreate(0x51c3a7, code);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = SC_W * dpr;
    canvas.height = SC_H * dpr;
    const family = getComputedStyle(document.body).fontFamily || "Geist, system-ui, sans-serif";
    const assets = makeFoilAssets(2);

    let alive = true;
    let last = 0;
    let tick = 0;
    let maskDirty = true;
    const loop = (now: number) => {
      if (!alive) return;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const state = sim.current!;
      const events = scStep(state, dt, latest.current.slow, latest.current.reduced);
      if (events.includes("reveal")) latest.current.onReveal?.();
      if (state.dirty) {
        maskDirty = true;
        state.dirty = false;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      maskDirty = drawScratchFrame(ctx, state, assets, maskDirty, family);
      if (++tick % 12 === 0) setSaid(scDescribe(state));
    };
    const raf = requestAnimationFrame(loop);

    // the states the site's screenshot harness asks for
    if (demo) {
      const state = sim.current!;
      const wipe = (fraction: number) => {
        for (let y = SC_FOIL.y + 4; y <= SC_FOIL.y + SC_FOIL.h - 4; y += 6) {
          for (let x = SC_FOIL.x + 2; x < SC_FOIL.x + 2 + SC_FOIL.w * fraction; x += 5) scStroke(state, x, y);
        }
      };
      if (demo === "half") {
        wipe(0.3);
        wipe(0.34);
        for (let i = 0; i < 30; i++) scStep(state, 1 / 60);
      } else if (demo === "lifting") {
        wipe(1);
        scStep(state, 1 / 60);
        for (let i = 0; i < 12; i++) scStep(state, 1 / 60);
      } else if (demo === "revealed" || demo === "copied") {
        scReveal(state, true);
        for (let i = 0; i < 40; i++) scStep(state, 1 / 60);
        if (demo === "copied") {
          const c = scCopy(state);
          if (c) onCopy?.(c);
        }
      }
      state.dirty = true;
    }

    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo, code]);

  const toLocal = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * SC_W,
      y: ((event.clientY - rect.top) / rect.height) * SC_H,
    };
  };

  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const state = sim.current!;
    const p = toLocal(event);
    if (scHitCopy(state, p.x, p.y)) {
      const c = scCopy(state);
      if (c) {
        void navigator.clipboard?.writeText(c).catch(() => {});
        onCopy?.(c);
      }
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    state.hasLast = false;
    scStroke(state, p.x, p.y);
  };

  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const p = toLocal(event);
    scStroke(sim.current!, p.x, p.y);
  };

  const newCard = () => {
    const state = sim.current!;
    scReset(state);
    if (code) state.code = code;
  };

  const reveal = () => {
    const state = sim.current!;
    scReveal(state, true);
    onReveal?.();
    setSaid(scDescribe(state));
  };

  return (
    <div className={styles.stage}>
      <div className={styles.frame}>
        <canvas
          ref={canvasRef}
          className={styles.canvas}
          style={{ aspectRatio: `${SC_W} / ${SC_H}` }}
          role="img"
          aria-label="Scratch card: a gift card with a foil strip over its code"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(event) => {
            if (event.currentTarget.hasPointerCapture(event.pointerId)) {
              event.currentTarget.releasePointerCapture(event.pointerId);
            }
          }}
        />
        <p className={styles.said} role="status" aria-live="polite">
          {said}
        </p>
        <button type="button" className={styles.srOnly} onClick={reveal}>
          Reveal the code without scratching
        </button>
      </div>
      <div className={styles.controls}>
        <button type="button" aria-pressed={slow} onClick={() => setSlow((v) => !v)}>
          Slow motion
        </button>
        <button type="button" onClick={newCard} aria-label="Start a new card">
          New card
        </button>
      </div>
    </div>
  );
}
