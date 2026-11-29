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
import { CH, CW, advance, busy, createWorld, kick, pointerDown, pointerMove, pointerUp, reset, setFreeRun, status, type GearEvent, type World } from "./gearMath";
import { buildFrame, staticScene, type Item } from "./gearDesign";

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

export type ClockworkGearsProps = {
  /** Width in layout points; the movement keeps its 340 x 392 proportions. */
  width?: number;
  slowMotion?: boolean;
  reducedMotion?: boolean;
  /** Let the train run with no escapement, so the gears spin fast until the spring is spent. */
  freeRun?: boolean;
  /** Increment to wind the spring half full and restart the clock. */
  resetTick?: number;
  /** Increment to flick the balance wheel, which restarts a stopped clock. */
  kickTick?: number;
  /** Called when the movement changes: spring wind 0..1, whether it is ticking, and whether it is in free run. */
  onStatus?: (wind: number, ticking: boolean, freeRun: boolean) => void;
  /** Hook haptics here: 'tick' (each escapement beat), 'click' (the winding ratchet), 'grab', 'release'. */
  onFeedback?: (event: GearEvent, strength?: number) => void;
  label?: string;
  style?: ViewStyle;
};

export function ClockworkGears({
  width = CW,
  slowMotion = false,
  reducedMotion,
  freeRun = false,
  resetTick = 0,
  kickTick = 0,
  onStatus,
  onFeedback,
  label = "A clockwork movement with meshing brass gears, a lever escapement and a balance wheel. Drag the crown to wind the spring, drag a gear to turn it, drag the balance to hold it. Kick balance, free run, slow motion and reduce motion are buttons",
  style,
}: ClockworkGearsProps) {
  const scale = width / CW;
  const height = CH * scale;
  const [systemReduce, setSystemReduce] = useState(false);
  const reduce = reducedMotion ?? systemReduce;
  const worldRef = useRef<World | null>(null);
  if (!worldRef.current) worldRef.current = createWorld();
  const latest = useRef({ slowMotion, reduce, freeRun, onStatus, onFeedback });
  latest.current = { slowMotion, reduce, freeRun, onStatus, onFeedback };
  const [still, setStill] = useState<SkPicture | null>(null);
  const [frame, setFrame] = useState<SkPicture | null>(null);
  const seen = useRef({ resetTick, kickTick });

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
    let lastTickFx = 0;
    const loop = (now: number) => {
      if (!alive) return;
      let w = worldRef.current!;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = seen.current;
      if (resetTick !== s.resetTick) { s.resetTick = resetTick; w = reset(); worldRef.current = w; dirty = true; }
      if (kickTick !== s.kickTick) { s.kickTick = kickTick; kick(w); dirty = true; }
      setFreeRun(w, latest.current.freeRun);
      w.slowRate = latest.current.slowMotion ? 0.3 : 1;
      w.reduced = latest.current.reduce;
      const isBusy = busy(w);
      if (isBusy) advance(w, dt * w.slowRate);
      if (w.events.length) {
        for (const ev of w.events) {
          if (ev.e === "tick") {
            if (now - lastTickFx < 60) continue;
            lastTickFx = now;
          }
          latest.current.onFeedback?.(ev.e, ev.s);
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
        const sig = `${Math.round(st.wind * 100)}|${st.ticking}|${st.freeRun}`;
        if (sig !== lastStatus) {
          lastStatus = sig;
          latest.current.onStatus?.(st.wind, st.ticking, st.freeRun);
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
    // the props are read through the closure each frame
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetTick, kickTick]);

  const gesture = useMemo(
    () =>
      Gesture.Pan()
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
        }),
    [scale],
  );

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
