import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type ViewStyle } from 'react-native';
import { Blur, Canvas, Circle, ColorMatrix, DashPathEffect, Group, LinearGradient, Mask, Paint, Path, Rect, RoundedRect, Skia, Text as SkiaText, matchFont, vec } from '@shopify/react-native-skia';
import { ARROW, CHECK, CLOUD, MARK, UP_DURATION, UP_H, UP_W, uploadFrame } from './uploadMath';

export type UploadMorphProps = {
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Freeze the animation where it is. */
  paused?: boolean;
  /** Show the Replay and Slow motion buttons. Default true. */
  showControls?: boolean;
  /** Called each time the upload reaches the Uploaded state. */
  onComplete?: () => void;
  reducedMotion?: boolean;
  slowMotion?: boolean;
  style?: ViewStyle;
};

const GREEN = '#128143';
const GOO = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 30, -12.5];
const mix = (a: number[], b: number[], k: number) => '#' + a.map((c, i) => Math.round(c + (b[i] - c) * k).toString(16).padStart(2, '0')).join('');
const cloudPath = Skia.Path.MakeFromSVGString(CLOUD);
const arrowPath = Skia.Path.MakeFromSVGString(ARROW);
// Diagonal stripes, 4 on / 2.5 off, clipped by the goo outline ring so the dashes follow the pill and the tab.
const DASH_LINES = Array.from({ length: 90 }, (_, i) => -60 + i * 6.5);
const dashLine = (x: number) => Skia.Path.MakeFromSVGString(`M${x} 260L${x + 260} 0`)!;
const cursorPath = Skia.Path.MakeFromSVGString('M0 0v13l3.2-3 2.4 5.2 2-.9-2.4-5.1H10Z');
const checkPath = Skia.Path.MakeFromSVGString(CHECK);

export function UploadMorph({ size, paused = false, showControls = true, onComplete, reducedMotion, slowMotion, style }: UploadMorphProps) {
  const win = useWindowDimensions();
  const [t, setT] = useState(0);
  const [slow, setSlow] = useState(!!slowMotion);
  const [run, setRun] = useState(0);
  const [sysReduced, setSysReduced] = useState(false);
  const reduced = reducedMotion ?? sysReduced;
  const live = useRef({ paused, slow, reduced, onComplete }); live.current = { paused, slow, reduced, onComplete };
  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then(setSysReduced).catch(() => {}); }, []);
  useEffect(() => {
    let raf = 0, last = 0, clock = 0, alive = true, fired = false;
    const frame = (now: number) => {
      if (!alive) return; raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
      if (live.current.reduced) clock = MARK.shrink1 + 0.8;
      else if (!live.current.paused) clock += dt * (live.current.slow ? 0.25 : 1);
      if (clock >= MARK.shrink1 + 0.2 && !fired) { fired = true; live.current.onComplete?.(); }
      if (clock >= UP_DURATION) fired = false;
      setT(clock);
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [run]);

  const font = useMemo(() => { try { return matchFont({ fontFamily: 'sans-serif', fontSize: 15.5, fontWeight: '700' }); } catch { return null; } }, []);
  const small = useMemo(() => { try { return matchFont({ fontFamily: 'sans-serif', fontSize: 12.5, fontWeight: '700' }); } catch { return null; } }, []);
  const width = size ?? Math.min(320, win.width - 32), k = width / UP_W;
  const f = uploadFrame(t);
  const x0 = f.pillX - f.pillW / 2, y0 = f.pillY - f.pillH / 2, r = f.pillH / 2;
  const body = mix([0xe7, 0xe5, 0xe1], [0xde, 0xeb, 0xe0], f.hover);
  const edge = x0 + 211 + 10 - 260 * f.green;
  const shape = (grow: number, color: string) => (
    <>
      <RoundedRect x={x0 - grow} y={y0 - grow} width={f.pillW + grow * 2} height={f.pillH + grow * 2} r={r + grow} color={color} />
      {f.lumpH > 0 && <RoundedRect x={f.lumpX - f.lumpW / 2 - grow} y={f.lumpY - f.lumpH / 2 - grow} width={f.lumpW + grow * 2} height={f.lumpH + grow * 2} r={Math.min(f.lumpW, f.lumpH) / 2 + grow} color={color} />}
    </>
  );
  const ink = f.iconWhite ? '#ffffff' : '#555555';
  const pctFill = f.pctTone === 'green' ? GREEN : f.pctTone === 'amber' ? '#b08a3e' : '#666666';
  const pctText = f.pct + '%', pctW = small ? small.measureText(pctText).width : 0;
  const ico = [{ translateX: f.iconX }, { translateY: f.pillY }, { scaleX: f.iconScale * f.iconSx }, { scaleY: f.iconScale * f.iconSy }, { translateX: -12 }, { translateY: -12 }];
  const dropLayer = <Paint><Blur blur={7.5} /><ColorMatrix matrix={GOO} /></Paint>;
  const gooLayer = <Paint><Blur blur={6.5} /><ColorMatrix matrix={GOO} /></Paint>;

  return (
    <View style={[styles.wrap, style]} accessible accessibilityLabel="Upload button animation. A file drops onto the pill, a percentage counts up, the pill fills green and settles into an Uploaded check.">
      <Canvas style={{ width, height: UP_H * k, borderRadius: 14, backgroundColor: '#f3eeef' }}>
        <Group transform={[{ scale: k }]}>
          {/* Goo: blur the shapes, then threshold the alpha, so the pill and the lump melt into one liquid outline. */}
          <Group layer={gooLayer}>{shape(3.5, '#fefafb')}</Group>
          <Group layer={gooLayer}>{shape(0, body)}</Group>
          {f.bubbles.length > 0 && <Group layer={dropLayer}>{shape(0, GREEN)}{f.bubbles.map((b, i) => <Circle key={i} cx={b.x} cy={b.y} r={b.r} color={GREEN} />)}</Group>}
          {f.green > 0 && (
            <Mask mode="alpha" mask={<Group layer={gooLayer}>{shape(0, '#ffffff')}</Group>}>
              <Rect x={edge} y={0} width={24} height={UP_H}>
                <LinearGradient start={vec(edge, 0)} end={vec(edge + 24, 0)} colors={['#12814300', GREEN]} />
              </Rect>
              <Rect x={edge + 24} y={0} width={UP_W} height={UP_H} color={GREEN} />
            </Mask>
          )}
          {f.cap > 0 && <Rect x={x0 + 49} y={y0} width={2} height={f.pillH} color="#ffffff" opacity={f.cap} />}
          {f.hover > 0 && (
            <Mask mode="luminance" mask={<Group><Group layer={gooLayer}>{shape(0.9, '#ffffff')}</Group><Group layer={gooLayer}>{shape(-0.9, '#000000')}</Group></Group>}>
              <Group opacity={f.hover}>
                {DASH_LINES.map(x => <Path key={x} path={dashLine(x)} style="stroke" strokeWidth={2.8} color="#6b8f7d" />)}
              </Group>
            </Mask>
          )}
          {cloudPath && arrowPath && checkPath && (
            <Group transform={ico} opacity={f.iconAlpha}>
              {f.icon === 'cloud' && <>
                <Path path={cloudPath} style="stroke" strokeWidth={1.5} strokeCap="round" strokeJoin="round" color={ink} />
                <Path path={arrowPath} style="stroke" strokeWidth={1.5} strokeCap="round" strokeJoin="round" color={ink} opacity={f.arrow} />
              </>}
              {f.icon === 'check' && <Path path={checkPath} style="stroke" strokeWidth={0.9} strokeCap="round" strokeJoin="round" color="#ffffff" />}
            </Group>
          )}
          {font && f.labels.map((l, i) => {
            if (l.alpha <= 0.01) return null;
            const w = font.measureText(l.text).width;
            const text = <SkiaText key={i} x={l.x - w / 2} y={f.pillY + 5.4} text={l.text} font={font} color={i === 3 ? '#ffffff' : '#222222'} opacity={l.alpha * (i === 2 ? 0.9 : 1)} />;
            return i === 3 ? <Group key={i} clip={Skia.XYWHRect(l.x - w / 2 - 2, 0, (w + 4) * l.clip, UP_H)}>{text}</Group> : text;
          })}
          <Group transform={[{ translateX: f.fileX }, { translateY: f.fileY }, { rotate: (f.fileRot * Math.PI) / 180 }, { scale: 1.6 }]} opacity={f.fileAlpha}>
            <RoundedRect x={-13} y={-17} width={26} height={34} r={3} color="#ffffff" />
            <RoundedRect x={-8} y={-11} width={13} height={2} r={1} color="#c9c6c6" />
            <RoundedRect x={-8} y={-6.5} width={16} height={2} r={1} color="#c9c6c6" />
            <RoundedRect x={-8} y={-2} width={10} height={2} r={1} color="#c9c6c6" />
            <RoundedRect x={-12} y={5} width={14} height={7} r={1.6} color="#d52b2b" />
            <Circle cx={13} cy={-8} r={2.2} color="#ffffff" opacity={f.ring} />
            <Circle cx={13} cy={-8} r={2.2} color="#9a9797" style="stroke" strokeWidth={0.8} opacity={f.ring} />
          </Group>
          {small && <SkiaText x={f.pctX - pctW / 2} y={f.pctY} text={pctText} font={small} color={pctFill} opacity={f.pctAlpha} />}
          {f.cursor.a > 0.01 && cursorPath && (
            <Group transform={[{ translateX: f.cursor.x }, { translateY: f.cursor.y }]} opacity={f.cursor.a}>
              <Path path={cursorPath} color="#222222" />
              <Path path={cursorPath} color="#ffffff" style="stroke" strokeWidth={1} />
            </Group>
          )}
        </Group>
      </Canvas>
      {showControls && (
        <View style={styles.row}>
          <Pressable accessibilityRole="button" onPress={() => setRun(n => n + 1)} style={styles.btn}><Text style={styles.btnText}>Replay</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: slow }} onPress={() => setSlow(v => !v)} style={[styles.btn, slow && styles.on]}><Text style={styles.btnText}>{slow ? 'Slow motion on' : 'Slow motion'}</Text></Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  row: { flexDirection: 'row', gap: 8, marginTop: 16 },
  btn: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center', borderRadius: 8, borderWidth: 1, borderColor: '#99a' },
  on: { backgroundColor: '#e2e6e4' },
  btnText: { fontSize: 12, color: '#234' },
});
