import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, TextInput, View, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  Canvas,
  Picture,
  Skia,
  type SkFont,
  type SkPicture,
  type SkCanvas,
  type SkPaint,
} from '@shopify/react-native-skia';
import {
  WL_BUTTON_H,
  WL_BUTTON_W,
  WL_FIELD_H,
  WL_FIELD_TOP,
  WL_H,
  WL_W,
  wlAccepted,
  wlBlur,
  wlCreate,
  wlDescribe,
  wlFocus,
  wlRejected,
  wlScene,
  wlStep,
  wlSubmit,
  wlType,
  type WlMark,
  type WlStop,
} from './waitlistMath';

export type { WlPhase, WlSim } from './waitlistMath';
export { wlValid } from './waitlistMath';

export type WaitlistEnvelopeProps = {
  /** Called with the address when join is pressed. Return a promise to hold the
      button in its "Joining…" state until the request settles. */
  onSubmit?: (email: string) => void | Promise<unknown>;
  placeholder?: string;
  buttonLabel?: string;
  /** Text on the card, under the address. */
  successTitle?: string;
  /** Line under the open envelope. */
  successDescription?: string;
  fontFamily?: string;
  autoFocus?: boolean;
  /** Snaps every spring: the same states, reached at once. */
  reducedMotion?: boolean;
  style?: ViewStyle;
};

const paintCache = new Map<string, SkPaint>();

function paintFor(key: string, make: () => SkPaint) {
  const hit = paintCache.get(key);
  if (hit) return hit;
  const p = make();
  paintCache.set(key, p);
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

function linear(stops: WlStop[], x0: number, y0: number, x1: number, y1: number) {
  const key = `l|${x0}|${y0}|${x1}|${y1}|${stops.map((s) => s.join(':')).join(',')}`;
  return paintFor(key, () => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setShader(
      Skia.Shader.MakeLinearGradient(
        { x: x0, y: y0 },
        { x: x1, y: y1 },
        stops.map((s) => Skia.Color(s[1])),
        stops.map((s) => s[0]),
        0,
      ),
    );
    return p;
  });
}

function sweep(stops: WlStop[], angle: number, cx: number, cy: number) {
  const key = `w|${Math.round(angle)}|${cx}|${cy}|${stops.map((s) => s.join(':')).join(',')}`;
  return paintFor(key, () => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setShader(
      Skia.Shader.MakeSweepGradient(
        cx,
        cy,
        stops.map((s) => Skia.Color(s[1])),
        stops.map((s) => s[0]),
        0,
      ),
    );
    return p;
  });
}

const pathCache = new Map<string, ReturnType<typeof Skia.Path.MakeFromSVGString>>();

function pathFor(d: string) {
  const hit = pathCache.get(d);
  if (hit) return hit;
  const p = Skia.Path.MakeFromSVGString(d);
  if (p) pathCache.set(d, p);
  return p;
}

function shadowPaint(colour: string, blur: number) {
  return paintFor(`b|${colour}|${blur}`, () => {
    const p = Skia.Paint();
    p.setAntiAlias(true);
    p.setColor(Skia.Color(colour));
    p.setMaskFilter(Skia.MaskFilter.MakeBlur(0, Math.max(0.5, blur / 2), false));
    return p;
  });
}

function draw(c: SkCanvas, m: WlMark, font: SkFont) {
  if (m.k === 'glow') {
    const p = paintFor(`g|${m.color}|${m.a}`, () => {
      const base = m.color.replace(/[\d.]+\)$/, '');
      const q = Skia.Paint();
      q.setAntiAlias(true);
      q.setShader(
        Skia.Shader.MakeRadialGradient(
          { x: 0, y: 0 },
          m.rx,
          [Skia.Color(`${base}${m.a})`), Skia.Color(`${base}${(m.a * 0.27).toFixed(3)})`), Skia.Color(`${base}0)`)],
          [0, 0.6, 1],
          0,
        ),
      );
      return q;
    });
    c.save();
    c.translate(m.x, m.y);
    c.scale(1, m.ry / m.rx);
    c.drawCircle(0, 0, m.rx, p);
    c.restore();
    return;
  }

  c.save();
  if (m.a !== undefined) {
    const p = fill('#000');
    p.setAlphaf(m.a);
  }
  if (m.xf) {
    c.translate(m.xf.dx, m.xf.dy);
    c.rotate(m.xf.rot, m.xf.cx, m.xf.cy);
  }

  if (m.k === 'rect') {
    const r = Math.min(m.r, m.w / 2, m.h / 2);
    const rect = Skia.RRectXY(Skia.XYWHRect(m.x, m.y, m.w, m.h), r, r);
    if (m.shadow) {
      const sp = shadowPaint(m.shadow.color, m.shadow.blur);
      sp.setAlphaf((m.a ?? 1) * 0.9);
      c.save();
      c.translate(0, m.shadow.dy);
      c.drawRRect(rect, sp);
      c.restore();
    }
    if (m.sweep) {
      c.drawRRect(rect, sweep(m.sweep.stops, m.sweep.angle, m.x + m.w / 2, m.y + m.h / 2));
    } else if (m.lin) {
      c.drawRRect(rect, linear(m.lin, m.x, m.y, m.x, m.y + m.h));
    } else if (m.fill && m.fill !== 'transparent') {
      c.drawRRect(rect, fill(m.fill));
    }
    if (m.stroke) c.drawRRect(rect, stroke(m.stroke, m.sw ?? 1));
    c.restore();
    return;
  }

  if (m.k === 'path') {
    const p = pathFor(m.d);
    if (p) {
      if (m.fill && m.fill !== 'transparent') c.drawPath(p, fill(m.fill));
      if (m.lin) c.drawPath(p, linear(m.lin, 0, 0, 0, 150));
      if (m.stroke) c.drawPath(p, stroke(m.stroke, m.sw ?? 1));
    }
    c.restore();
    return;
  }

  font.setSize(m.size);
  if (m.weight === 'semibold' || m.weight === 'medium') font.setEmbolden(true);
  else font.setEmbolden(false);
  const width = font.getTextWidth(m.s);
  const x = m.align === 'center' ? m.x - width / 2 : m.align === 'right' ? m.x - width : m.x;
  c.drawText(m.s, x, m.y, fill(m.color), font);
  c.restore();
}

export function WaitlistEnvelope({
  onSubmit,
  placeholder = 'Enter your email',
  buttonLabel = 'Join waitlist',
  successTitle = 'You joined the waitlist.',
  successDescription = 'We will let you know when it is your turn.',
  fontFamily = 'System',
  autoFocus = false,
  reducedMotion = false,
  style,
}: WaitlistEnvelopeProps) {
  const sim = useRef(wlCreate(reducedMotion, successTitle, successDescription));
  const [text, setText] = useState('');
  const [frame, setFrame] = useState(0);
  const [gone, setGone] = useState(false);

  const font = useMemo(() => Skia.Font(Skia.Typeface(fontFamily) ?? Skia.Typeface('System'), 14), [fontFamily]);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    let tick = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      wlStep(s, dt);
      if (s.phase === 'success' && !gone) {
        setGone(true);
        AccessibilityInfo.announceForAccessibility(wlDescribe(s));
      }
      if (++tick % 4 === 0) setFrame((f) => f + 1);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [gone]);

  const picture = useMemo(() => {
    const recorder = Skia.PictureRecorder();
    const c = recorder.beginRecording(Skia.XYWHRect(0, 0, WL_W, WL_H));
    for (const m of wlScene(sim.current)) draw(c, m, font);
    return recorder.finishRecordingAsPicture();
    // frame is the clock: the scene is rebuilt from the simulation each tick
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame, font]);

  const submit = useCallback(async () => {
    const ok = wlSubmit(sim.current);
    if (!ok) return;
    setText(sim.current.text);
    try {
      await Promise.resolve(onSubmit ? onSubmit(sim.current.sent) : undefined);
      wlAccepted(sim.current);
    } catch {
      wlRejected(sim.current);
    }
  }, [onSubmit]);

  const tap = useMemo(() => Gesture.Tap().onEnd(() => void submit()), [submit]);

  const field = { left: 17, top: WL_FIELD_TOP + 1, width: WL_W - WL_BUTTON_W - 34, height: WL_FIELD_H - 2 };
  const button = {
    left: WL_W - 8 - WL_BUTTON_W,
    top: WL_FIELD_TOP + (WL_FIELD_H - WL_BUTTON_H) / 2,
    width: WL_BUTTON_W,
    height: WL_BUTTON_H,
  };

  return (
    <View style={[styles.stage, style]}>
      <Canvas style={{ width: WL_W, height: WL_H }}>
        <Picture picture={picture as SkPicture} />
      </Canvas>

      {gone ? null : (
        <>
          <TextInput
            style={[styles.input, { left: field.left, top: field.top, width: field.width, height: field.height }]}
            value={text}
            onChangeText={(v) => {
              setText(v);
              wlType(sim.current, v);
            }}
            onFocus={() => wlFocus(sim.current)}
            onBlur={() => wlBlur(sim.current)}
            placeholder={placeholder}
            placeholderTextColor="rgba(0,0,0,0.4)"
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            autoFocus={autoFocus}
            returnKeyType="go"
            onSubmitEditing={() => void submit()}
            accessibilityLabel={placeholder}
          />
          <GestureDetector gesture={tap}>
            <View
              style={[styles.button, { left: button.left, top: button.top, width: button.width, height: button.height }]}
              accessibilityRole="button"
              accessibilityLabel={buttonLabel}
            />
          </GestureDetector>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { width: WL_W, height: WL_H, overflow: 'visible' },
  input: {
    position: 'absolute',
    paddingLeft: 16,
    paddingRight: 8,
    fontSize: 14,
    fontWeight: '500',
    letterSpacing: -0.14,
    color: '#111111',
    backgroundColor: 'transparent',
  },
  button: { position: 'absolute' },
});
