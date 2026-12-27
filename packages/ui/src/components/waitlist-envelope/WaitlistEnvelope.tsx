import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, TextInput, View, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { Canvas, Picture, Skia, type SkFont, type SkPicture } from '@shopify/react-native-skia';
import {
  WL_H,
  WL_W,
  wlBlur,
  wlCreate,
  wlDescribe,
  wlFocus,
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
  /** Width in points. It keeps its proportions. Default: the available width, up to 360. */
  size?: number;
  /** Placeholder inside the field. */
  placeholder?: string;
  /** Label on the button. */
  buttonLabel?: string;
  /** Called with the address once the card has come out of the envelope. */
  onSubmit?: (email: string) => void;
  /** Called as the address becomes valid or stops being valid. */
  onValidChange?: (valid: boolean) => void;
  /** Font family for the drawn text. Default: the platform's own sans. */
  fontFamily?: string;
  /** Focus the field as soon as it appears. */
  autoFocus?: boolean;
  reducedMotion?: boolean;
  style?: ViewStyle;
};

const INK = '#1b1a17';

/** Colours that the marks carry as strings, turned into Skia paints once. */
const paintCache = new Map<string, ReturnType<typeof Skia.Paint>>();

function fillPaint(colour: string) {
  const key = `f|${colour}`;
  const hit = paintCache.get(key);
  if (hit) return hit;
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setColor(Skia.Color(colour));
  paintCache.set(key, p);
  return p;
}

function strokePaint(colour: string, width: number) {
  const key = `s|${colour}|${width}`;
  const hit = paintCache.get(key);
  if (hit) return hit;
  const p = Skia.Paint();
  p.setAntiAlias(true);
  p.setStyle(1);
  p.setStrokeWidth(width);
  p.setColor(Skia.Color(colour));
  paintCache.set(key, p);
  return p;
}

const pathCache = new Map<string, ReturnType<typeof Skia.Path.MakeFromSVGString>>();

function makePath(d: string) {
  const hit = pathCache.get(d);
  if (hit) return hit;
  const p = Skia.Path.MakeFromSVGString(d);
  if (p) pathCache.set(d, p);
  return p;
}

function drawMark(c: ReturnType<ReturnType<typeof Skia.PictureRecorder>['beginRecording']>, m: WlMark, font: SkFont, family: string) {
  if (m.k === 'rect') {
    if (m.fill && m.fill !== 'transparent') {
      c.drawRRect(Skia.RRectXY(Skia.Rect(m.x, m.y, m.x + m.w, m.y + m.h), m.r, m.r), fillPaint(m.fill));
    }
    if (m.stroke) {
      c.drawRRect(Skia.RRectXY(Skia.Rect(m.x, m.y, m.x + m.w, m.y + m.h), m.r, m.r), strokePaint(m.stroke, m.sw ?? 1));
    }
    return;
  }
  if (m.k === 'circle') {
    c.drawCircle(m.x, m.y, m.r, fillPaint(m.fill));
    return;
  }
  if (m.k === 'path') {
    const p = makePath(m.d);
    if (!p) return;
    if (m.fill && m.fill !== 'transparent') c.drawPath(p, fillPaint(m.fill));
    if (m.stroke) c.drawPath(p, strokePaint(m.stroke, m.sw ?? 1));
    return;
  }
  font.setSize(m.size);
  const width = font.getTextWidth(m.s);
  const x = m.align === 'center' ? m.x - width / 2 : m.align === 'right' ? m.x - width : m.x;
  c.drawText(m.s, x, m.y, fillPaint(m.color), font);
}

export function WaitlistEnvelope({
  size = 320,
  placeholder = 'you@example.com',
  buttonLabel = 'Join the waitlist',
  onSubmit,
  onValidChange,
  fontFamily = 'System',
  autoFocus = false,
  reducedMotion = false,
  style,
}: WaitlistEnvelopeProps) {
  const width = Math.max(240, Math.min(size, 360));
  const height = Math.round((width * WL_H) / WL_W);
  const sim = useRef<WlSim>(wlCreate());
  const [text, setText] = useState('');
  const [frame, setFrame] = useState(0);
  const [opened, setOpened] = useState(false);
  const [said, setSaid] = useState('');

  const font = useMemo(() => {
    const typeface = Skia.Typeface(fontFamily) ?? Skia.Typeface('System');
    return Skia.Font(typeface, 15);
  }, [fontFamily]);

  useEffect(() => {
    let raf = 0;
    let last = 0;
    let tick = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
      last = now;
      const s = sim.current;
      const was = s.phase;
      if (!reducedMotion || s.phase !== 'idle') wlStep(s, dt);
      if (was !== 'opened' && s.phase === 'opened') {
        setOpened(true);
        onSubmit?.(s.sent);
        AccessibilityInfo.announceForAccessibility(wlDescribe(s));
      }
      if (++tick % 6 === 0) setFrame((f) => f + 1);
      if (++tick % 30 === 0) setSaid(wlDescribe(s));
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [onSubmit, reducedMotion]);

  const picture = useMemo(() => {
    const recorder = Skia.PictureRecorder();
    const c = recorder.beginRecording(Skia.XYWHRect(0, 0, WL_W, WL_H));
    for (const m of wlScene(sim.current)) drawMark(c, m, font, fontFamily);
    return recorder.finishRecordingAsPicture();
    // frame is the clock here: every tick redraws the scene from the simulation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frame, font, fontFamily]);

  const submit = useCallback(() => {
    const ok = wlSubmit(sim.current);
    if (ok) {
      AccessibilityInfo.announceForAccessibility(wlDescribe(sim.current));
      setText(sim.current.text);
    } else {
      AccessibilityInfo.announceForAccessibility(wlDescribe(sim.current));
    }
  }, []);

  const tap = useMemo(() => Gesture.Tap().onEnd(() => submit()), [submit]);
  const againTap = useMemo(
    () =>
      Gesture.Tap().onEnd(() => {
        wlReset(sim.current);
        setText('');
        setOpened(false);
      }),
    [],
  );

  const scale = width / WL_W;
  const field = { left: 24 * scale, top: 198 * scale, width: 272 * scale, height: 52 * scale };
  const button = { left: 24 * scale, top: 270 * scale, width: 272 * scale, height: 46 * scale };

  return (
    <View style={[styles.stage, { width, height }, style]}>
      <Canvas style={{ width, height }}>
        <Picture picture={picture as SkPicture} />
      </Canvas>

      {/* the real field, sitting exactly over the rectangle the canvas drew */}
      <TextInput
        style={[
          styles.input,
          {
            left: field.left,
            top: field.top,
            width: field.width,
            height: field.height,
            fontFamily: fontFamily === 'System' ? undefined : fontFamily,
          },
        ]}
        value={text}
        onChangeText={(v) => {
          setText(v);
          wlType(sim.current, v);
          onValidChange?.(sim.current.valid);
        }}
        onFocus={() => wlFocus(sim.current)}
        onBlur={() => wlBlur(sim.current)}
        placeholder={placeholder}
        placeholderTextColor="transparent"
        keyboardType="email-address"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        returnKeyType="go"
        onSubmitEditing={submit}
        accessibilityLabel={placeholder}
        editable={sim.current.phase !== 'opened'}
      />

      <GestureDetector gesture={tap}>
        <View
          style={[styles.button, { left: button.left, top: button.top, width: button.width, height: button.height }]}
          accessibilityRole="button"
          accessibilityLabel={buttonLabel}
          accessibilityState={{ disabled: sim.current.phase === 'opened' }}
        />
      </GestureDetector>

      {opened ? (
        <GestureDetector gesture={againTap}>
          <View style={[styles.again, { top: 314 * scale }]} accessibilityRole="button" accessibilityLabel="Start again" />
        </GestureDetector>
      ) : null}

      <View style={styles.hidden}>
        <TextInput value={said} editable={false} accessibilityLabel={said} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { overflow: 'hidden', borderRadius: 18, backgroundColor: '#f4f1e8' },
  input: {
    position: 'absolute',
    paddingLeft: 18,
    paddingRight: 18,
    fontSize: 15,
    fontWeight: '600',
    color: INK,
    backgroundColor: 'transparent',
  },
  button: { position: 'absolute' },
  again: { position: 'absolute', left: 0, right: 0, height: 24 },
  hidden: { position: 'absolute', width: 1, height: 1, opacity: 0, left: -10, top: -10 },
});
