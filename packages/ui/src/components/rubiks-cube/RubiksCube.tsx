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
import { CH, CW, advance, createWorld, isSolved, pointerDown, pointerMove, pointerUp, reset, scramble, solve, undo, type CubeEvent, type CubeWorld } from "./cubeMath";
import { buildFrame, staticScene, type Item } from "./cubeDesign";

export type RubiksCubeProps = {
  /** Width in layout points; the cube keeps its 340 x 392 proportions. */
  width?: number;
  slowMotion?: boolean;
  reducedMotion?: boolean;
  /** Increment to scramble, undo the last move, solve by replaying the moves backwards, or start a new solved cube. */
  scrambleTick?: number;
  undoTick?: number;
  solveTick?: number;
  resetTick?: number;
  /** Called after every committed turn with the running move count and whether the cube is solved. */
  onMove?: (moves: number, solved: boolean) => void;
  /** Hook haptics here: 'grab', 'tick' (a layer passes a quarter turn), 'snap' (a layer clicks home), 'scramble', 'solved'. */
  onFeedback?: (event: CubeEvent, strength?: number) => void;
  label?: string;
  style?: ViewStyle;
};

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

export function RubiksCube({
  width = CW,
  slowMotion = false,
  reducedMotion,
  scrambleTick = 0,
  undoTick = 0,
  solveTick = 0,
  resetTick = 0,
  onMove,
  onFeedback,
  label = "A Rubik's Cube. Drag a face to turn that layer, drag the background to turn the whole cube. Scramble, undo, solve and reset are available as buttons",
  style,
}: RubiksCubeProps) {
  const scale = width / CW;
  const height = CH * scale;
  const [systemReduce, setSystemReduce] = useState(false);
  const reduce = reducedMotion ?? systemReduce;
  const worldRef = useRef<CubeWorld | null>(null);
  if (!worldRef.current) worldRef.current = createWorld(7);
  const latest = useRef({ slowMotion, reduce, onMove, onFeedback });
  latest.current = { slowMotion, reduce, onMove, onFeedback };
  const [still, setStill] = useState<SkPicture | null>(null);
  const [frame, setFrame] = useState<SkPicture | null>(null);
  const seen = useRef({ scrambleTick, undoTick, solveTick, resetTick });
  const lastTick = useRef(0);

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
    let lastSig = "";
    const loop = (now: number) => {
      if (!alive) return;
      let w = worldRef.current!;
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = seen.current;
      if (resetTick !== s.resetTick) { s.resetTick = resetTick; w = reset(w); worldRef.current = w; latest.current.onMove?.(0, true); }
      if (scrambleTick !== s.scrambleTick) { s.scrambleTick = scrambleTick; scramble(w); }
      if (undoTick !== s.undoTick) { s.undoTick = undoTick; undo(w); }
      if (solveTick !== s.solveTick) { s.solveTick = solveTick; solve(w); }
      w.slowRate = latest.current.slowMotion ? 0.3 : 1;
      w.reduced = latest.current.reduce;
      advance(w, dt * w.slowRate);
      if (w.events.length) {
        for (const e of w.events) {
          if (e === "tick") {
            if (now - lastTick.current < 40) continue;
            lastTick.current = now;
            latest.current.onFeedback?.(e, 0.4);
          } else latest.current.onFeedback?.(e, e === "snap" ? 0.8 : 0.6);
          if (e === "snap" || e === "solved") latest.current.onMove?.(w.moves, isSolved(w));
        }
        w.events.length = 0;
      }
      // Nothing moved: keep the picture we have.
      const sig = `${w.q.join(",")}|${w.layer ? w.layer.angle : "-"}|${w.moves}|${w.cubies[0].m.join("")}${w.cubies[13].pos.join("")}${w.cubies[5].pos.join("")}${w.cubies[21].pos.join("")}`;
      if (sig !== lastSig || !prev) {
        lastSig = sig;
        const pic = record(buildFrame(w));
        setFrame(pic);
        if (prev) retired.push(prev);
        prev = pic;
        while (retired.length > 6) safeDispose(retired.shift());
      }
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
  }, [scrambleTick, undoTick, solveTick, resetTick]);

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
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
      <GestureDetector gesture={pan}>
        <View
          style={[{ width, height, borderRadius: 18, overflow: "hidden", backgroundColor: "#101216" }, style]}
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
