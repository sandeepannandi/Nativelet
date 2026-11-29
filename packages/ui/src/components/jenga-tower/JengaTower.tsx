import React, { useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, View, type ViewStyle } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import {
  BlurStyle,
  Canvas,
  Group,
  PaintStyle,
  Picture,
  Skia,
  StrokeCap,
  StrokeJoin,
  TileMode,
  vec,
  type SkCanvas,
  type SkPicture,
} from "@shopify/react-native-skia";
import { CH, CW, advance, busy, createWorld, pointerDown, pointerMove, pointerUp, reset, shake, status, zoom, type JengaEvent, type JengaWorld } from "./jengaMath";
import { buildFrame, staticScene, type Item } from "./jengaDesign";

function safeDispose(o: unknown): void {
  const d = (o as { dispose?: () => void } | null | undefined)?.dispose;
  if (typeof d === "function") {
    try {
      d.call(o);
    } catch {
      /* some hosts free these on their own */
    }
  }
}

function paintItems(canvas: SkCanvas, items: Item[]) {
  const paint = Skia.Paint();
  paint.setAntiAlias(true);
  const blurs = new Map<number, ReturnType<typeof Skia.MaskFilter.MakeBlur>>();
  for (const it of items) {
    paint.setShader(null);
    paint.setMaskFilter(null);
    paint.setStyle(PaintStyle.Fill);
    paint.setColor(Skia.Color(it.color));
    let shader: ReturnType<typeof Skia.Shader.MakeLinearGradient> | null = null;
    if (it.rgrad) {
      shader = Skia.Shader.MakeRadialGradient(vec(it.rgrad.cx, it.rgrad.cy), it.rgrad.r, [Skia.Color(it.rgrad.c0), Skia.Color(it.rgrad.c1)], null, TileMode.Clamp);
      paint.setShader(shader);
    } else if (it.grad) {
      shader = Skia.Shader.MakeLinearGradient(vec(it.grad.x0, it.grad.y0), vec(it.grad.x1, it.grad.y1), [Skia.Color(it.grad.c0), Skia.Color(it.grad.c1)], null, TileMode.Clamp);
      paint.setShader(shader);
    }
    if (it.blur) {
      const key = Math.round(it.blur * 10);
      let f = blurs.get(key);
      if (!f) {
        f = Skia.MaskFilter.MakeBlur(BlurStyle.Normal, it.blur / 2, true);
        blurs.set(key, f);
      }
      paint.setMaskFilter(f);
    }
    paint.setAlphaf(it.alpha ?? 1);
    const path = Skia.Path.Make();
    path.moveTo(it.pts[0], it.pts[1]);
    for (let i = 2; i < it.pts.length; i += 2) path.lineTo(it.pts[i], it.pts[i + 1]);
    path.close();
    if (it.stroke !== undefined) {
      paint.setAlphaf(it.alpha ?? 1);
      paint.setStyle(PaintStyle.Stroke);
      paint.setStrokeWidth(it.stroke);
      paint.setStrokeCap(StrokeCap.Round);
      paint.setStrokeJoin(StrokeJoin.Round);
    }
    canvas.drawPath(path, paint);
    path.dispose?.();
    paint.setShader(null);
    safeDispose(shader);
  }
  blurs.forEach((f) => safeDispose(f));
  safeDispose(paint);
}

function record(items: Item[]): SkPicture {
  const rec = Skia.PictureRecorder();
  const canvas = rec.beginRecording(Skia.XYWHRect(-CW, -CH, CW * 3, CH * 3));
  paintItems(canvas, items);
  return rec.finishRecordingAsPicture();
}

export type JengaTowerProps = {
  /** Width in layout points; the scene keeps its 340 x 392 proportions. */
  width?: number;
  slowMotion?: boolean;
  reducedMotion?: boolean;
  /** Increment to build a fresh tower, or to bump the table. */
  resetTick?: number;
  shakeTick?: number;
  /** Called when the tower changes: blocks pulled out, tower height in units, and whether it has fallen. */
  onStatus?: (removed: number, height: number, fell: boolean) => void;
  /** Hook haptics here: 'grab', 'release', 'knock' (a block hits something), 'fall' (the tower collapses). */
  onFeedback?: (event: JengaEvent, strength?: number) => void;
  label?: string;
  style?: ViewStyle;
};

export function JengaTower({
  width = CW,
  slowMotion = false,
  reducedMotion,
  resetTick = 0,
  shakeTick = 0,
  onStatus,
  onFeedback,
  label = "A Jenga tower. Drag a block to pull it out, drag the background to turn the view, pinch to zoom. Reset and bump table are available as buttons",
  style,
}: JengaTowerProps) {
  const scale = width / CW;
  const height = CH * scale;
  const [systemReduce, setSystemReduce] = useState(false);
  const reduce = reducedMotion ?? systemReduce;
  const worldRef = useRef<JengaWorld | null>(null);
  if (!worldRef.current) worldRef.current = createWorld(3);
  const latest = useRef({ slowMotion, reduce, onStatus, onFeedback });
  latest.current = { slowMotion, reduce, onStatus, onFeedback };
  const [still, setStill] = useState<SkPicture | null>(null);
  const [frame, setFrame] = useState<SkPicture | null>(null);
  const seen = useRef({ resetTick, shakeTick });
  const lastKnock = useRef(0);

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((v) => {
        if (alive) setSystemReduce(v);
      })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setSystemReduce);
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    const pic = record(staticScene());
    setStill(pic);
    return () => {
      setTimeout(() => safeDispose(pic), 1500);
    };
  }, []);

  useEffect(() => {
    let alive = true;
    let last = 0;
    let prev: SkPicture | null = null;
    const retired: unknown[] = [];
    let dirty = true;
    let lastStatus = "";
    let wasBusy = true;
    const loop = (now: number) => {
      if (!alive) return;
      let w = worldRef.current!;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = seen.current;
      if (resetTick !== s.resetTick) { s.resetTick = resetTick; w = reset(w); worldRef.current = w; dirty = true; }
      if (shakeTick !== s.shakeTick) { s.shakeTick = shakeTick; shake(w); dirty = true; }
      w.slowRate = latest.current.slowMotion ? 0.3 : 1;
      w.reduced = latest.current.reduce;
      const isBusy = busy(w);
      if (isBusy) advance(w, dt * w.slowRate);
      if (w.events.length) {
        for (const e of w.events) {
          if (e === "knock") {
            if (now - lastKnock.current < 60) continue;
            lastKnock.current = now;
            latest.current.onFeedback?.(e, 0.5);
          } else latest.current.onFeedback?.(e, e === "fall" ? 1 : 0.6);
        }
        w.events.length = 0;
      }
      if (isBusy || wasBusy || dirty) {
        dirty = false;
        const pic = record(buildFrame(w));
        setFrame(pic);
        if (prev) retired.push(prev);
        prev = pic;
        while (retired.length > 6) safeDispose(retired.shift());
        const st = status(w);
        const sig = `${st.removed}|${Math.round(st.height * 10)}|${st.fell}`;
        if (sig !== lastStatus) {
          lastStatus = sig;
          latest.current.onStatus?.(st.removed, st.height, st.fell);
        }
      }
      wasBusy = isBusy;
      requestAnimationFrame(loop);
    };
    const raf = requestAnimationFrame(loop);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
      const rest = [...retired, prev];
      setTimeout(() => rest.forEach(safeDispose), 1500);
    };
    // the ticks are read through the closure each frame
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetTick, shakeTick]);

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .minDistance(0)
      .maxPointers(1)
      .onBegin((e) => {
        pointerDown(worldRef.current!, e.x / scale, e.y / scale);
      })
      .onUpdate((e) => {
        pointerMove(worldRef.current!, e.x / scale, e.y / scale);
      })
      .onFinalize(() => {
        pointerUp(worldRef.current!);
      });
    let base = 1;
    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onBegin(() => {
        base = 1;
      })
      .onUpdate((e) => {
        zoom(worldRef.current!, e.scale / base);
        base = e.scale;
      });
    return Gesture.Simultaneous(pan, pinch);
  }, [scale]);

  return (
    <GestureHandlerRootView style={{ width, height }}>
      <GestureDetector gesture={gesture}>
        <View
          style={[{ width, height, borderRadius: 18, overflow: "hidden", backgroundColor: "#14161b" }, style]}
          accessibilityLabel={label}
          accessibilityRole="image"
          accessible
        >
          <Canvas pointerEvents="none" style={{ width, height }}>
            <Group transform={[{ scale }]}>
              {still ? <Picture picture={still} /> : null}
              {frame ? <Picture picture={frame} /> : null}
            </Group>
          </Canvas>
        </View>
      </GestureDetector>
    </GestureHandlerRootView>
  );
}
