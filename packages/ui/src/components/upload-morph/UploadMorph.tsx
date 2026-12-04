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

const GREEN = '#118647';
const GOO = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 30, -12.5];
const mix = (a: number[], b: number[], k: number) => '#' + a.map((c, i) => Math.round(c + (b[i] - c) * k).toString(16).padStart(2, '0')).join('');
const cloudPath = Skia.Path.MakeFromSVGString(CLOUD);
const arrowPath = Skia.Path.MakeFromSVGString(ARROW);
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
      if (live.current.reduced) clock = MARK.shrink + 0.9;
      else if (!live.current.paused) clock += dt * (live.current.slow ? 0.25 : 1);
      if (clock >= MARK.shrink + 0.5 && !fired) { fired = true; live.current.onComplete?.(); }
      if (clock >= UP_DURATION) fired = false;
      setT(clock);
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [run]);

  const font = useMemo(() => { try { return matchFont({ fontFamily: 'sans-serif', fontSize: 13, fontWeight: '600' }); } catch { return null; } }, []);
  const small = useMemo(() => { try { return matchFont({ fontFamily: 'sans-serif', fontSize: 10, fontWeight: '600' }); } catch { return null; } }, []);
  const width = size ?? Math.min(320, win.width - 32), k = width / UP_W;
  const f = uploadFrame(t);
  const x0 = f.pillX - f.pillW / 2, y0 = f.pillY - f.pillH / 2, r = f.pillH / 2;
  const fade = t > UP_DURATION - 0.3 ? Math.max(0, (UP_DURATION - t) / 0.3) : 1;
  const body = mix([0xe6, 0xe3, 0xdf], [0xcf, 0xe9, 0xd8], f.hover);
  const edge = x0 + f.pillW + 36 - (f.pillW + 60) * f.green;
  const shape = (grow: number, color: string) => (
    <>
      <RoundedRect x={x0 - grow} y={y0 - grow} width={f.pillW + grow * 2} height={f.pillH + grow * 2} r={r + grow} color={color} />
      {f.lumpH > 0 && <RoundedRect x={f.lumpX - f.lumpW / 2 - grow} y={f.lumpY - f.lumpH / 2 - grow} width={f.lumpW + grow * 2} height={f.lumpH + grow * 2} r={Math.min(f.lumpW, f.lumpH) / 2 + grow} color={color} />}
    </>
  );
  const label = font && f.label ? font.measureText(f.label).width : 0;
  const tick = f.icon === 'tick-text';
  const labelX = (tick ? f.pillX + 8 : f.pillX + 18) - label / 2;
  const pctText = f.pct + '%', pctW = small ? small.measureText(pctText).width : 0;
  const ico = (cx: number, s: number) => [{ translateX: cx }, { translateY: f.pillY }, { scale: s }, { translateX: -12 }, { translateY: -12 }];

  return (
    <View style={[styles.wrap, style]} accessible accessibilityLabel="Upload button animation. A file drops onto the pill, a percentage counts up, the pill fills green and settles into an Uploaded check.">
      <Canvas style={{ width, height: UP_H * k, borderRadius: 14, backgroundColor: '#f2eff0' }}>
        <Group transform={[{ scale: k }]} opacity={fade}>
          {/* Goo: blur the shapes, then threshold the alpha, so the pill and the lump melt into one liquid outline. */}
          <Group layer={<Paint><Blur blur={7.5} /><ColorMatrix matrix={GOO} /></Paint>}>
            {shape(3.5, '#ffffff')}
          </Group>
          {!f.done && (
            <Group layer={<Paint><Blur blur={7.5} /><ColorMatrix matrix={GOO} /></Paint>}>
              {shape(0, body)}
            </Group>
          )}
          {f.done && (
            <Group layer={<Paint><Blur blur={7.5} /><ColorMatrix matrix={GOO} /></Paint>}>
              {shape(0, GREEN)}
              {f.bubbles.map((b, i) => <Circle key={i} cx={b.x} cy={b.y} r={b.r} color={GREEN} />)}
            </Group>
          )}
          {!f.done && f.green > 0 && (
            <Mask mode="alpha" mask={<Group layer={<Paint><Blur blur={7.5} /><ColorMatrix matrix={GOO} /></Paint>}>{shape(0, '#ffffff')}</Group>}>
              <Rect x={edge - 30} y={0} width={UP_W} height={UP_H}>
                <LinearGradient start={vec(edge - 30, 0)} end={vec(edge, 0)} colors={['#11864700', GREEN]} />
              </Rect>
              <Rect x={edge} y={0} width={UP_W} height={UP_H} color={GREEN} />
            </Mask>
          )}
          {f.cap > 0 && (
            <Group clip={Skia.RRectXY(Skia.XYWHRect(x0, y0, f.pillW, f.pillH), r, r)}>
              <RoundedRect x={x0} y={y0} width={50} height={f.pillH} r={r} color="#d8d5d0" opacity={f.cap * (1 - f.hover * 0.5)} />
            </Group>
          )}
          {f.dashed > 0 && (
            <RoundedRect x={x0 - 1} y={y0 - 1} width={f.pillW + 2} height={f.pillH + 2} r={r + 1} color={GREEN} style="stroke" strokeWidth={1.4} opacity={f.dashed}>
              <DashPathEffect intervals={[4, 3]} />
            </RoundedRect>
          )}
          {f.icon === 'cloud' && cloudPath && arrowPath && (
            <Group transform={ico(f.iconX, f.iconScale)} opacity={f.iconAlpha}>
              <Path path={cloudPath} style="stroke" strokeWidth={1.7} strokeCap="round" strokeJoin="round" color={f.green > 0.5 ? '#ffffff' : '#2c2c2c'} />
              <Path path={arrowPath} style="stroke" strokeWidth={1.7} strokeCap="round" strokeJoin="round" color={f.green > 0.5 ? '#ffffff' : '#2c2c2c'} opacity={f.arrow} />
            </Group>
          )}
          {(f.icon === 'check' || tick) && checkPath && (
            <Group transform={ico(f.iconX, f.iconScale * (tick ? 1.1 : 1))} opacity={tick ? f.labelAlpha : f.iconAlpha}>
              <Path path={checkPath} style="stroke" strokeWidth={2.2} strokeCap="round" strokeJoin="round" color="#ffffff" />
            </Group>
          )}
          {font && <SkiaText x={labelX} y={f.pillY + 4.5} text={f.label} font={font} color={tick ? '#ffffff' : '#2a2a2a'} opacity={f.labelAlpha} />}
          <Group transform={[{ translateX: f.fileX }, { translateY: f.fileY }, { rotate: (f.fileRot * Math.PI) / 180 }, { scale: f.fileScale }]} opacity={f.fileAlpha}>
            <RoundedRect x={-13} y={-17} width={26} height={34} r={3} color="#ffffff" />
            <RoundedRect x={-8} y={-11} width={13} height={2} r={1} color="#c9c6c6" />
            <RoundedRect x={-8} y={-6.5} width={16} height={2} r={1} color="#c9c6c6" />
            <RoundedRect x={-8} y={-2} width={10} height={2} r={1} color="#c9c6c6" />
            <RoundedRect x={-12} y={5} width={14} height={7} r={1.6} color="#d52b2b" />
          </Group>
          {small && <SkiaText x={x0 + 30 - pctW / 2} y={y0 - 8} text={pctText} font={small} color={f.pct >= 100 ? GREEN : f.pct >= 80 ? '#c88a1a' : '#777777'} opacity={f.pctAlpha} />}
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
