import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View, type ViewStyle } from 'react-native';
import {
  AlphaType,
  BlendMode,
  Canvas,
  ColorType,
  Picture,
  Skia,
  TileMode,
  type SkFont,
  type SkImage,
  type SkPaint,
  type SkPicture,
} from '@shopify/react-native-skia';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  SC_COLS,
  SC_FOIL,
  SC_H,
  SC_ROWS,
  SC_W,
  scCopy,
  scCreate,
  scDescribe,
  scHitCopy,
  scReveal,
  scReset,
  scStep,
  scStroke,
  type ScEvent,
  type ScState,
} from './scratchMath';
import { SC_STAGE, scDesign, scFoilTexture, type ScItem } from './scratchDesign';

export type { ScPhase, ScState } from './scratchMath';
export { scMakeCode } from './scratchMath';

export type ScratchCardProps = {
  /** Width in points. It keeps its proportions. Default: the available width, up to 360. */
  size?: number;
  /** The code under the foil. Default: one generated from the card's seed. */
  code?: string;
  /** Called with the code when the copy pill is pressed. */
  onCopy?: (code: string) => void;
  /** Called once the foil is off. */
  onReveal?: (code: string) => void;
  /** Hook haptics here: 'rub' while the foil comes away, then 'lift', 'reveal' and 'copy'. */
  onFeedback?: (event: ScEvent) => void;
  /** Runs the peel and the crumbs about three times slower. */
  slowMotion?: boolean;
  reducedMotion?: boolean;
  /** Font family for the drawn text. Default: the platform's own sans. */
  fontFamily?: string;
  style?: ViewStyle;
};

type Rec = ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>;

function skColor(v: string) {
  try {
    return Skia.Color(v);
  } catch {
    const h = v.replace('#', '');
    if (h.length >= 6) {
      const n = parseInt(h.slice(0, 6), 16);
      return Skia.Color(`rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, 1)`);
    }
    return Skia.Color('rgba(0, 0, 0, 1)');
  }
}

const paints = new Map<string, SkPaint>();

function fillPaint(colour: string, alpha = 1) {
  const key = `f|${colour}|${alpha}`;
  const hit = paints.get(key);
  if (hit) return hit;
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(skColor(colour));
  p.setAlphaf(alpha);
  paints.set(key, p);
  return p;
}

function strokePaint(colour: string, width: number, alpha = 1) {
  const key = `s|${colour}|${width}|${alpha}`;
  const hit = paints.get(key);
  if (hit) return hit;
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setStyle(1);
  p.setStrokeWidth(width);
  p.setColor(skColor(colour));
  p.setAlphaf(alpha);
  paints.set(key, p);
  return p;
}

/** Text with the letter spacing the design asks for: Skia has no tracking on
 *  the font, so each glyph is placed by hand. */
function drawText(
  c: Rec,
  font: SkFont,
  s: string,
  x: number,
  y: number,
  size: number,
  colour: string,
  ls: number,
  align: 'left' | 'center' | 'right',
  bold: boolean,
  alpha = 1,
) {
  font.setSize(size);
  font.setEmbolden(bold);
  let width = 0;
  for (const ch of s) width += font.getTextWidth(ch) + ls;
  width -= ls;
  let cx = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
  const paint = fillPaint(colour, alpha);
  for (const ch of s) {
    c.drawText(ch, cx, y, paint, font);
    cx += font.getTextWidth(ch) + ls;
  }
}

function drawShadow(c: Rec, it: { x: number; y: number; w: number; h: number; r: number; dy: number; blur: number; color: string }) {
  // three stacked rectangles stand in for a blur, so the shadow costs nothing
  const layers: [number, number][] = [
    [1, 0.5],
    [2, 0.3],
    [3.2, 0.2],
  ];
  for (const [grow, a] of layers) {
    const r = Skia.RRectXY(Skia.Rect(it.x - grow, it.y + it.dy - grow, it.x + it.w + grow, it.y + it.dy + it.h + grow), it.r + grow, it.r + grow);
    c.drawRRect(r, fillPaint(it.color, a));
  }
}

function drawItem(c: Rec, it: ScItem, font: SkFont) {
  if (it.k === 'foil') return;
  if (it.k === 'shadow') {
    drawShadow(c, it);
    return;
  }
  if (it.k === 'crumb') {
    const s = it.size;
    const path = Skia.Path.Make();
    const pts: [number, number][] = [
      [-s, -s * 0.35],
      [-s * 0.2, -s * 0.72],
      [s, -s * 0.15],
      [s * 0.35, s * 0.6],
      [-s * 0.8, s * 0.45],
    ];
    const cos = Math.cos(it.rot);
    const sin = Math.sin(it.rot);
    pts.forEach(([px, py], i) => {
      const x = it.x + px * cos - py * sin;
      const y = it.y + px * sin + py * cos;
      if (i === 0) path.moveTo(x, y);
      else path.lineTo(x, y);
    });
    path.close();
    c.drawPath(path, fillPaint('#d4d4d8', it.alpha));
    c.drawPath(path, strokePaint('#a1a1aa', 0.6, it.alpha * 0.8));
    return;
  }
  if (it.k === 'rect') {
    const r = Skia.RRectXY(Skia.Rect(it.x, it.y, it.x + it.w, it.y + it.h), it.r, it.r);
    if (it.fill && it.fill !== 'transparent') c.drawRRect(r, fillPaint(it.fill, it.alpha ?? 1));
    if (it.stroke) c.drawRRect(r, strokePaint(it.stroke, it.sw ?? 1, it.alpha ?? 1));
    return;
  }
  if (it.k === 'vgrad' || it.k === 'hgrad') {
    const colours = it.stops.map(([, colour]) => skColor(colour));
    const pos = it.stops.map(([at]) => at);
    const shader =
      it.k === 'vgrad'
        ? Skia.Shader.MakeLinearGradient({ x: it.x, y: it.y }, { x: it.x, y: it.y + it.h }, colours, pos, TileMode.Clamp)
        : Skia.Shader.MakeLinearGradient({ x: it.x, y: it.y }, { x: it.x + it.w, y: it.y }, colours, pos, TileMode.Clamp);
    if (!shader) return;
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setShader(shader);
    if (it.alpha !== undefined) p.setAlphaf(it.alpha);
    if (it.rot) {
      c.save();
      const clip = Skia.RRectXY(Skia.Rect(it.x, it.y, it.x + it.w, it.y + it.h), it.r, it.r);
      c.clipRRect(clip, true);
      c.translate(it.rot.cx, it.rot.cy);
      c.rotate(it.rot.deg, 0, 0);
      c.translate(-it.rot.cx, -it.rot.cy);
      c.drawRect(Skia.Rect(it.x - it.w, it.y - it.h, it.x + it.w * 2, it.y + it.h * 2), p);
      c.restore();
    } else {
      c.drawRRect(Skia.RRectXY(Skia.Rect(it.x, it.y, it.x + it.w, it.y + it.h), it.r, it.r), p);
    }
    return;
  }
  if (it.k === 'line') {
    c.drawLine(it.x1, it.y1, it.x2, it.y2, strokePaint(it.color, it.width, it.alpha ?? 1));
    return;
  }
  drawText(
    c,
    font,
    it.s,
    it.x,
    it.y,
    it.size,
    it.color,
    it.ls ?? 0,
    it.align ?? 'left',
    it.weight === 'bold',
    it.alpha ?? 1,
  );
}

export function ScratchCard({
  size = 320,
  code,
  onCopy,
  onReveal,
  onFeedback,
  slowMotion = false,
  reducedMotion,
  fontFamily = 'System',
  style,
}: ScratchCardProps) {
  const width = Math.max(240, Math.min(size, 360));
  const scale = width / SC_W;
  const height = Math.round(SC_H * scale);
  const sim = useRef<ScState>(scCreate(0x51c3a7, code));
  const [frame, setFrame] = useState(0);
  const [systemReduce, setSystemReduce] = useState(false);
  const reduce = reducedMotion ?? systemReduce;
  const latest = useRef({ slowMotion, reduce, onCopy, onReveal, onFeedback });
  latest.current = { slowMotion, reduce, onCopy, onReveal, onFeedback };

  const font = useMemo(() => {
    const typeface = Skia.Typeface(fontFamily) ?? Skia.Typeface('System');
    return Skia.Font(typeface, 12);
  }, [fontFamily]);

  // the foil texture is built once; the mask is rebuilt only when the foil moves
  const foilImage = useMemo(() => {
    const t = scFoilTexture(2);
    return Skia.Image.MakeImage(
      { width: t.width, height: t.height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul },
      Skia.Data.fromBytes(t.data),
      t.width * 4,
    );
  }, []);

  const maskRef = useRef<{ image: SkImage | null; bytes: Uint8Array }>({
    image: null,
    bytes: new Uint8Array(SC_COLS * SC_ROWS * 4),
  });

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (alive) setSystemReduce(v);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setSystemReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      const events = scStep(s, dt, latest.current.slowMotion, latest.current.reduce);
      for (const e of events) {
        if (e === 'reveal') latest.current.onReveal?.(s.code);
        latest.current.onFeedback?.(e);
      }
      // redraw while anything is moving, and not a frame longer
      const crumbs = s.crumbCount > 0 && s.phase !== 'covered';
      if (s.dirty || s.phase === 'lifting' || s.sheenT >= 0 || (s.hint > 0.01 && s.phase !== 'covered') || crumbs) {
        setFrame((f) => f + 1);
        s.dirty = false;
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const picture = useMemo(() => {
    const s = sim.current;
    const recorder = Skia.PictureRecorder();
    const c = recorder.beginRecording(Skia.XYWHRect(0, 0, SC_W, SC_H));

    // the stage
    c.drawRect(Skia.Rect(0, 0, SC_W, SC_H), fillPaint(SC_STAGE));

    for (const it of scDesign(s)) {
      if (it.k !== 'foil') {
        drawItem(c, it, font);
        continue;
      }
      if (!foilImage) continue;
      // the strip: the foil texture drawn into its own layer, then the mask
      // taken out of it with DstOut, so the rub erases pixels rather than
      // shrinking a shape
      const mask = maskRef.current;
      for (let i = 0; i < s.mask.length; i++) {
        const k = i * 4;
        mask.bytes[k] = 255;
        mask.bytes[k + 1] = 255;
        mask.bytes[k + 2] = 255;
        mask.bytes[k + 3] = 255 - s.mask[i];
      }
      const next = Skia.Image.MakeImage(
        { width: SC_COLS, height: SC_ROWS, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul },
        Skia.Data.fromBytes(mask.bytes),
        SC_COLS * 4,
      );
      if (!next) continue;
      mask.image = next;

      const dst = Skia.XYWHRect(SC_FOIL.x, SC_FOIL.y, SC_FOIL.w, SC_FOIL.h);
      const layer = Skia.Paint();
      c.saveLayer(layer);
      c.drawImageRect(foilImage, Skia.XYWHRect(0, 0, foilImage.width(), foilImage.height()), dst, fillPaint('#ffffff'));
      const cut = Skia.Paint();
      cut.setAntiAlias(true);
      cut.setBlendMode(BlendMode.DstOut);
      c.drawImageRect(next, Skia.XYWHRect(0, 0, SC_COLS, SC_ROWS), dst, cut);
      c.restore();
    }

    return recorder.finishRecordingAsPicture();
    // frame is the clock: every tick redraws the scene from the simulation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame, font, foilImage]);

  const describe = () => {
    const s = sim.current;
    const text = scDescribe(s);
    AccessibilityInfo.announceForAccessibility(text);
  };

  const gesture = useMemo(() => {
    const at = (x: number, y: number) => ({ x: x / scale, y: y / scale });
    return Gesture.Pan()
      .minDistance(0)
      .onBegin((e) => {
        const p = at(e.x, e.y);
        sim.current.hasLast = false;
        scStroke(sim.current, p.x, p.y);
      })
      .onUpdate((e) => {
        const p = at(e.x, e.y);
        scStroke(sim.current, p.x, p.y);
      })
      .onEnd((e) => {
        const p = at(e.x, e.y);
        const s = sim.current;
        if (Math.hypot(e.translationX, e.translationY) < 6 && scHitCopy(s, p.x, p.y)) {
          const c = scCopy(s);
          if (c) {
            latest.current.onCopy?.(c);
            latest.current.onFeedback?.('copy');
            describe();
          }
        }
        s.hasLast = false;
      });
  }, [scale]);

  const revealForAccessibility = () => {
    scReveal(sim.current, true);
    latest.current.onReveal?.(sim.current.code);
    describe();
  };

  const restart = () => {
    scReset(sim.current);
    if (code) sim.current.code = code;
    setFrame((f) => f + 1);
  };

  return (
    <GestureHandlerRootView style={[styles.stage, { width, height }, style]}>
      <GestureDetector gesture={gesture}>
        <View
          style={{ width, height }}
          accessible
          accessibilityRole="image"
          accessibilityLabel={scDescribe(sim.current)}
          accessibilityHint="Rub the foil to reveal the code"
          accessibilityActions={[{ name: 'activate', label: 'Reveal the code' }, { name: 'magicTap', label: 'New card' }]}
          onAccessibilityAction={(event) => {
            if (event.nativeEvent.actionName === 'activate') revealForAccessibility();
            if (event.nativeEvent.actionName === 'magicTap') restart();
          }}
        >
          <Canvas style={{ width, height }}>
            <Picture picture={picture as SkPicture} />
          </Canvas>
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  stage: { overflow: 'hidden', borderRadius: 16, backgroundColor: SC_STAGE },
});
