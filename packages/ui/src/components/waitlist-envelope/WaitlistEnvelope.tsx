import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, TextInput, View, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  Canvas,
  Group,
  Picture,
  Skia,
  type SkCanvas,
  type SkFont,
  type SkPicture,
} from '@shopify/react-native-skia';
import {
  WL_FIELD_LEFT,
  WL_FIELD_TOP,
  WL_FIELD_H,
  WL_FIELD_W,
  WL_H,
  WL_KEY_H,
  WL_KEY_W,
  WL_TEXT_H,
  WL_TEXT_LEFT,
  WL_TEXT_TOP,
  WL_TEXT_W,
  WL_W,
  wlAccepted,
  wlBlur,
  wlCreate,
  wlDescribe,
  wlFocus,
  wlRejected,
  wlReset,
  wlScene,
  wlStep,
  wlSubmit,
  wlType,
  type WlMark,
  type WlSim,
} from './waitlistMath';

export type { WlPhase, WlSim } from './waitlistMath';
export { wlName, wlValid } from './waitlistMath';

export type WaitlistEnvelopeProps = {
  /** Width in points. It keeps its proportions. Default 360, clamped to 280..420. */
  size?: number;
  /** Placeholder inside the field. */
  placeholder?: string;
  /** Label on the wax key. */
  buttonLabel?: string;
  /** Called with the address once the card has landed. Return a promise to hold
   *  the envelope in "Sealing" until the request settles; a rejection leaves it
   *  shut and says so. */
  onSubmit?: (email: string) => void | Promise<unknown>;
  /** Fires as the stamp lands, as the wax breaks and as the card lands, so the
   *  app can run expo-haptics. The core has no haptics dependency. */
  onFeedback?: (kind: 'seal' | 'crack' | 'land') => void;
  /** Font family for the drawn text. Default: the platform's own sans. */
  fontFamily?: string;
  autoFocus?: boolean;
  /** Every moving part reaches its end at once instead of running. */
  reducedMotion?: boolean;
  style?: ViewStyle;
};

const INK = '#241f19';

const paints = new Map<string, ReturnType<typeof Skia.Paint>>();
function paintFor(key: string, make: () => ReturnType<typeof Skia.Paint>) {
  const hit = paints.get(key);
  if (hit) return hit;
  const p = make();
  paints.set(key, p);
  return p;
}
function fill(colour: string) {
  return paintFor(`f|${colour}`, () => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setColor(Skia.Color(colour));
    return p;
  });
}
function stroke(colour: string, width: number) {
  return paintFor(`s|${colour}|${width}`, () => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setStyle(1);
    p.setStrokeWidth(width);
    p.setColor(Skia.Color(colour));
    return p;
  });
}
function gradient(key: string, stops: [number, string][], radial: boolean, x: number, y: number, w: number, h: number) {
  return paintFor(key, () => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    const colours = stops.map((s) => Skia.Color(s[1]));
    const positions = stops.map((s) => s[0]);
    const shader = radial
      ? Skia.Shader.MakeRadialGradient(Skia.Point(x + w / 2, y + h / 2), Math.max(w, h) / 2, colours, positions, 0)
      : Skia.Shader.MakeLinearGradient(Skia.Point(x, y), Skia.Point(x, y + h), colours, positions, 0);
    p.setShader(shader);
    return p;
  });
}

const paths = new Map<string, ReturnType<typeof Skia.Path.MakeFromSVGString>>();
function pathOf(d: string) {
  const hit = paths.get(d);
  if (hit) return hit;
  const p = Skia.Path.MakeFromSVGString(d);
  if (p) paths.set(d, p);
  return p;
}

function drawMark(c: SkCanvas, m: WlMark, font: (size: number) => SkFont) {
  if (m.k === 'glow') {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    const base = m.color;
    p.setShader(
      Skia.Shader.MakeRadialGradient(
        Skia.Point(0, 0),
        m.rx,
        [Skia.Color(`rgba(${base},${m.a})`), Skia.Color(`rgba(${base},0)`)],
        [0, 1],
        0,
      ),
    );
    c.save();
    c.translate(m.x, m.y);
    c.scale(1, m.ry / m.rx);
    c.drawCircle(0, 0, m.rx, p);
    c.restore();
    return;
  }

  const xf = m.xf;
  c.save();
  if (xf) {
    c.translate(xf.dx, 0);
    c.rotate(xf.deg, xf.cx, xf.cy);
  }
  if (m.a !== undefined) {
    // Skia paints carry their own alpha; the mark's is folded into the colour
    // below for text, and ignored for the shapes that never fade.
  }

  if (m.k === 'rect') {
    const r = m.r ?? 0;
    const rect = Skia.RRectXY(Skia.Rect(m.x, m.y, m.x + m.w, m.y + m.h), r, r);
    if (m.lin || m.rad) {
      const stops = (m.rad ?? m.lin) as [number, string][];
      const key = `${m.rad ? 'r' : 'l'}|${stops.map((s) => s.join(':')).join(',')}|${m.x},${m.y},${m.w},${m.h}`;
      c.drawRRect(rect, gradient(key, stops, !!m.rad, m.x, m.y, m.w, m.h));
    } else if (m.fill) {
      c.drawRRect(rect, fill(m.fill));
    }
    if (m.stroke) c.drawRRect(rect, stroke(m.stroke, m.sw ?? 1));
    c.restore();
    return;
  }
  if (m.k === 'circle') {
    if (m.lin || m.rad) {
      const stops = (m.rad ?? m.lin) as [number, string][];
      const key = `${m.rad ? 'r' : 'l'}|c|${stops.map((s) => s.join(':')).join(',')}|${m.x},${m.y},${m.r}`;
      c.drawCircle(m.x, m.y, m.r, gradient(key, stops, !!m.rad, m.x - m.r, m.y - m.r, m.r * 2, m.r * 2));
    } else if (m.fill) {
      c.drawCircle(m.x, m.y, m.r, fill(m.fill));
    }
    if (m.stroke) c.drawCircle(m.x, m.y, m.r, stroke(m.stroke, m.sw ?? 1));
    c.restore();
    return;
  }
  if (m.k === 'path') {
    const p = pathOf(m.d);
    if (p) {
      if (m.fill) c.drawPath(p, fill(m.fill));
      if (m.stroke) c.drawPath(p, stroke(m.stroke, m.sw ?? 1));
    }
    c.restore();
    return;
  }
  const f = font(m.size);
  const width = f.getTextWidth(m.s);
  const x = m.align === 'center' ? m.x - width / 2 : m.align === 'right' ? m.x - width : m.x;
  const p = fill(m.color);
  if (m.a !== undefined) p.setAlphaf(m.a);
  c.drawText(m.s, x, m.y, p, f);
  if (m.a !== undefined) p.setAlphaf(1);
  c.restore();
}

export function WaitlistEnvelope({
  size = 360,
  placeholder = 'you@example.com',
  buttonLabel = 'Seal it',
  onSubmit,
  onFeedback,
  fontFamily = 'System',
  autoFocus = false,
  reducedMotion = false,
  style,
}: WaitlistEnvelopeProps) {
  const width = Math.max(280, Math.min(size, 420));
  const scale = width / WL_W;
  const height = Math.round(WL_H * scale);
  const sim = useRef<WlSim>(wlCreate(reducedMotion));
  const [text, setText] = useState('');
  const [frame, setFrame] = useState(0);
  const [slow, setSlow] = useState(false);
  const slowRef = useRef(slow);
  slowRef.current = slow;
  const said = useRef('');
  const cracked = useRef(false);

  const font = useMemo(() => {
    const typeface = Skia.Typeface(fontFamily) ?? Skia.Typeface('System');
    const cache = new Map<number, SkFont>();
    return (size: number) => {
      const hit = cache.get(size);
      if (hit) return hit;
      const f = Skia.Font(typeface, size);
      cache.set(size, f);
      return f;
    };
  }, [fontFamily]);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    let tick = 0;
    let was = sim.current.phase;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      wlStep(s, dt * (slowRef.current ? 0.35 : 1));
      if (s.cracked && !cracked.current) {
        cracked.current = true;
        onFeedback?.('crack');
      }
      if (was !== s.phase) {
        was = s.phase;
        if (s.phase === 'open') {
          onSubmit?.(s.sent);
          onFeedback?.('land');
        }
        const line = wlDescribe(s);
        if (line !== said.current) {
          said.current = line;
          AccessibilityInfo.announceForAccessibility(line);
        }
      }
      if (++tick % 2 === 0) setFrame((f) => f + 1);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [onSubmit, onFeedback]);

  const picture = useMemo(() => {
    const recorder = Skia.PictureRecorder();
    const c = recorder.beginRecording(Skia.XYWHRect(0, 0, WL_W, WL_H));
    for (const m of wlScene(sim.current)) drawMark(c, m, font);
    return recorder.finishRecordingAsPicture();
    // frame is the clock: every tick redraws the scene from the simulation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame, font]);

  const submit = useCallback(() => {
    const s = sim.current;
    const ok = wlSubmit(s);
    AccessibilityInfo.announceForAccessibility(wlDescribe(s));
    if (!ok) return;
    onFeedback?.('seal');
    cracked.current = s.cracked;
    setText(s.text);
    Promise.resolve(onSubmit ? onSubmit(s.sent) : undefined)
      .then(() => wlAccepted(s))
      .catch(() => wlRejected(s));
  }, [onSubmit, onFeedback]);

  const keyTap = useMemo(() => Gesture.Tap().onEnd(() => submit()), [submit]);

  const key = {
    left: (WL_FIELD_LEFT + WL_FIELD_W - WL_KEY_W - 6) * scale,
    top: (WL_FIELD_TOP + (WL_FIELD_H - WL_KEY_H) / 2) * scale,
    width: WL_KEY_W * scale,
    height: WL_KEY_H * scale,
  };

  return (
    <View style={[styles.stage, style]}>
      <View style={{ width, height }}>
        <Canvas style={{ width, height }}>
          <Group transform={[{ scale }]}>
            <Picture picture={picture as SkPicture} />
          </Group>
        </Canvas>

        {/* the real field, sitting exactly over the rectangle the canvas drew */}
        <TextInput
          style={[
            styles.input,
            {
              left: WL_TEXT_LEFT * scale,
              top: WL_TEXT_TOP * scale,
              width: WL_TEXT_W * scale,
              height: WL_TEXT_H * scale,
              fontSize: 13 * scale,
              fontFamily: fontFamily === 'System' ? undefined : fontFamily,
            },
          ]}
          value={text}
          onChangeText={(v) => {
            setText(v);
            wlType(sim.current, v);
          }}
          onFocus={() => wlFocus(sim.current)}
          onBlur={() => wlBlur(sim.current)}
          placeholder={placeholder}
          placeholderTextColor="rgba(120,108,88,0.55)"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="email"
          returnKeyType="go"
          onSubmitEditing={submit}
          autoFocus={autoFocus}
          accessibilityLabel={placeholder}
          editable={sim.current.phase !== 'sealing' && sim.current.phase !== 'open'}
        />

        <GestureDetector gesture={keyTap}>
          <View
            style={[styles.key, { left: key.left, top: key.top, width: key.width, height: key.height }]}
            accessibilityRole="button"
            accessibilityLabel={buttonLabel}
            accessibilityState={{ disabled: sim.current.phase === 'sealing' || sim.current.phase === 'open' }}
          />
        </GestureDetector>
      </View>

      <View style={styles.controls}>
        <Pressable
          onPress={() => setSlow((v) => !v)}
          style={[styles.chip, slow && styles.chipOn]}
          accessibilityRole="switch"
          accessibilityState={{ checked: slow }}
          accessibilityLabel="Slow motion">
          <Text style={[styles.chipText, slow && styles.chipTextOn]}>Slow motion: {slow ? 'on' : 'off'}</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            wlReset(sim.current);
            cracked.current = false;
            setText('');
          }}
          style={styles.chip}
          accessibilityRole="button"
          accessibilityLabel="Start again">
          <Text style={styles.chipText}>Again</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { alignItems: 'center' },
  input: {
    position: 'absolute',
    padding: 0,
    margin: 0,
    fontWeight: '500',
    color: INK,
    backgroundColor: 'transparent',
  },
  key: { position: 'absolute' },
  controls: { flexDirection: 'row', gap: 8, marginTop: 14 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: '#eae2d2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipOn: { backgroundColor: '#3d3227' },
  chipText: { fontSize: 12, color: '#4b4033', fontWeight: '600' },
  chipTextOn: { color: '#f7f1e2' },
});
