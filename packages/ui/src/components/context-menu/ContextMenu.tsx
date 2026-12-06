import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, Text, View, useWindowDimensions, type GestureResponderEvent, type ViewStyle } from 'react-native';
import { Blur, Canvas, Circle, Group, LinearGradient, Paint, Path, Rect, RoundedRect, Skia, Text as SkiaText, matchFont, vec } from '@shopify/react-native-skia';
import { CARD, CTX_H, CTX_W, ITEMS, ITEM_H, ITEM_PAD, CtxSim, hitItem, inCard, type CtxFrame } from './ctxMath';

export type ContextMenuProps = {
  /** Width of the scene in points. It keeps its proportions. Default: fills the available width, up to 320. */
  size?: number;
  /** Show the Slow motion button. Default true. */
  showControls?: boolean;
  reducedMotion?: boolean;
  slowMotion?: boolean;
  style?: ViewStyle;
};

const INK = '#1c1c22';
const RED = '#e0342f';
const iconPaths = ITEMS.map(it => Skia.Path.MakeFromSVGString(it.icon));

/** The photo card, drawn both in the blurred content and on top as the floating preview. */
function CardArt({ f, shadow }: { f: CtxFrame; shadow: number }) {
  const { cx, cy, w, h, r, scale } = f.card;
  const x = cx - (w * scale) / 2, y = cy - (h * scale) / 2, ww = w * scale, hh = h * scale;
  return (
    <>
      {shadow > 0.02 && (
        <RoundedRect x={x} y={y + 10 * shadow} width={ww} height={hh} r={r} color="#1a1c2e">
          <Paint opacity={0.28 * shadow}><Blur blur={18 * shadow} /></Paint>
        </RoundedRect>
      )}
      <RoundedRect x={x} y={y} width={ww} height={hh} r={r}>
        <LinearGradient start={vec(x, y)} end={vec(x + ww, y + hh)} colors={['#ff9a56', '#e0559a', '#7a5cff']} />
      </RoundedRect>
      <Circle cx={x + ww * 0.68} cy={y + hh * 0.36} r={ww * 0.09} color="#fff3d6" opacity={0.95} />
      <Circle cx={x + ww * 0.68} cy={y + hh * 0.36} r={ww * 0.14} color="#fff3d6" opacity={0.25} />
    </>
  );
}

export function ContextMenu({ size, showControls = true, reducedMotion, slowMotion, style }: ContextMenuProps) {
  const win = useWindowDimensions();
  const sim = useRef(new CtxSim());
  const [f, setF] = useState<CtxFrame>(() => sim.current.frame());
  const [slow, setSlow] = useState(!!slowMotion);
  const [sysReduced, setSysReduced] = useState(false);
  const reduced = reducedMotion ?? sysReduced;
  const live = useRef({ slow, reduced }); live.current = { slow, reduced };
  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then(setSysReduced).catch(() => {}); }, []);
  useEffect(() => {
    let raf = 0, last = 0, alive = true;
    const frame = (now: number) => {
      if (!alive) return; raf = requestAnimationFrame(frame);
      const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
      sim.current.step(dt * (live.current.slow ? 0.25 : 1), live.current.reduced);
      setF(sim.current.frame());
    };
    raf = requestAnimationFrame(frame);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, []);

  const title = useMemo(() => { try { return matchFont({ fontFamily: 'sans-serif', fontSize: 15.5, fontWeight: '700' }); } catch { return null; } }, []);
  const sub = useMemo(() => { try { return matchFont({ fontFamily: 'sans-serif', fontSize: 11 }); } catch { return null; } }, []);
  const label = useMemo(() => { try { return matchFont({ fontFamily: 'sans-serif', fontSize: 13.5 }); } catch { return null; } }, []);
  const hintFont = useMemo(() => { try { return matchFont({ fontFamily: 'sans-serif', fontSize: 11.5 }); } catch { return null; } }, []);

  const width = size ?? Math.min(320, win.width - 32), k = width / CTX_W;
  const fromHold = useRef(false);
  const at = (e: GestureResponderEvent) => ({ x: e.nativeEvent.locationX / k, y: e.nativeEvent.locationY / k });
  const grant = (e: GestureResponderEvent) => {
    const p = at(e);
    if (sim.current.phase !== 'open' && inCard(p.x, p.y)) { sim.current.press(); fromHold.current = true; }
  };
  const release = (e: GestureResponderEvent) => {
    const p = at(e);
    if (sim.current.phase === 'open') {
      if (fromHold.current) { fromHold.current = false; return; } // the lift that ends the hold keeps the menu open
      const i = hitItem(sim.current.frame(), p.x, p.y);
      if (i >= 0) sim.current.pick(i); else sim.current.dismiss();
    } else { fromHold.current = false; sim.current.release(); }
  };

  const m = f.menu;
  const content = (
    <>
      <Circle cx={40} cy={44} r={10} color="#d8d4de" />
      <RoundedRect x={58} y={38} width={92} height={12} r={6} color="#ddd9e3" />
      <RoundedRect x={268} y={36} width={44} height={16} r={8} color="#e4e0ea" />
      <CardArt f={{ ...f, card: { ...f.card, cy: CARD.y + CARD.h / 2, scale: 1 } }} shadow={0} />
      {[0, 1].map(i => (
        <Group key={i}>
          <RoundedRect x={28} y={288 + i * 48} width={36} height={36} r={9} color="#e0dce6" />
          <RoundedRect x={76} y={296 + i * 48} width={150 - i * 34} height={9} r={4.5} color="#ddd9e3" />
          <RoundedRect x={76} y={311 + i * 48} width={96 - i * 20} height={8} r={4} color="#e6e3eb" />
        </Group>
      ))}
    </>
  );

  return (
    <View style={[styles.wrap, style]} accessible accessibilityLabel="Context menu animation. Press and hold the photo card: it lifts out with a spring while the screen behind it blurs, and a menu cascades in. Tap a menu item or tap outside to dismiss.">
      <View
        onStartShouldSetResponder={() => true}
        onResponderGrant={grant}
        onResponderRelease={release}
        onResponderTerminate={release}
      >
        <Canvas style={{ width, height: CTX_H * k, borderRadius: 14, backgroundColor: '#f2f0f4' }}>
          <Group transform={[{ scale: k }]}>
            {f.blur > 0.05 ? <Group layer={<Paint><Blur blur={f.blur} /></Paint>}>{content}</Group> : <Group>{content}</Group>}
            {f.dim > 0.004 && <Rect x={0} y={0} width={CTX_W} height={CTX_H} color="#101223" opacity={f.dim} />}
            {(f.blur > 0.05 || f.card.scale !== 1) && <CardArt f={f} shadow={Math.max(0, Math.min(1, f.blur / 8))} />}
            {f.card.scale !== 1 && f.blur <= 0.05 && null}
            {title && sub && (f.blur > 0.05 || Math.abs(f.card.scale - 1) > 0.002) && (
              <>
                <SkiaText x={f.card.cx - (f.card.w * f.card.scale) / 2 + 16 * f.card.scale} y={f.card.cy + (f.card.h * f.card.scale) / 2 - 26 * f.card.scale} text="Kyoto, Japan" font={title} color="#ffffff" />
                <SkiaText x={f.card.cx - (f.card.w * f.card.scale) / 2 + 16 * f.card.scale} y={f.card.cy + (f.card.h * f.card.scale) / 2 - 10 * f.card.scale} text="Shared album · 24 photos" font={sub} color="#ffffff" opacity={0.82} />
              </>
            )}
            {title && sub && f.blur <= 0.05 && Math.abs(f.card.scale - 1) <= 0.002 && (
              <>
                <SkiaText x={CARD.x + 16} y={CARD.y + CARD.h - 26} text="Kyoto, Japan" font={title} color="#ffffff" />
                <SkiaText x={CARD.x + 16} y={CARD.y + CARD.h - 10} text="Shared album · 24 photos" font={sub} color="#ffffff" opacity={0.82} />
              </>
            )}
            {hintFont && f.hint > 0.02 && (
              <SkiaText x={(CTX_W - hintFont.measureText('Press and hold the photo').width) / 2} y={CARD.y + CARD.h + 26} text="Press and hold the photo" font={hintFont} color="#8d8a99" opacity={f.hint} />
            )}
            {m.alpha > 0.01 && (
              <Group opacity={m.alpha} transform={[{ translateX: m.x + m.w / 2 }, { translateY: m.y }, { scale: m.scale }, { translateX: -(m.x + m.w / 2) }, { translateY: -m.y }]}>
                <RoundedRect x={m.x} y={m.y + 8} width={m.w} height={m.h} r={16} color="#1a1c2e">
                  <Paint opacity={0.22}><Blur blur={16} /></Paint>
                </RoundedRect>
                <RoundedRect x={m.x} y={m.y} width={m.w} height={m.h} r={16} color="#ffffff" />
                {ITEMS.map((it, i) => {
                  const p = f.items[i];
                  if (p.alpha <= 0.01) return null;
                  const y0 = m.y + ITEM_PAD + i * ITEM_H + p.dy;
                  const ink = it.red ? RED : INK;
                  return (
                    <Group key={it.label} opacity={p.alpha}>
                      {p.flash > 0.01 && <RoundedRect x={m.x + 5} y={y0 + 3} width={m.w - 10} height={ITEM_H - 6} r={10} color={ink} opacity={0.1 * p.flash} />}
                      {iconPaths[i] && (
                        <Group transform={[{ translateX: m.x + 15 }, { translateY: y0 + 11 }, { scale: 0.92 }]}>
                          <Path path={iconPaths[i]!} style="stroke" strokeWidth={1.7} strokeCap="round" strokeJoin="round" color={ink} />
                        </Group>
                      )}
                      {label && <SkiaText x={m.x + 44} y={y0 + ITEM_H / 2 + 5} text={it.label} font={label} color={ink} />}
                      {i < ITEMS.length - 1 && <Rect x={m.x + 44} y={y0 + ITEM_H - 0.5} width={m.w - 52} height={0.5} color={INK} opacity={0.08} />}
                    </Group>
                  );
                })}
              </Group>
            )}
          </Group>
        </Canvas>
      </View>
      {showControls && (
        <View style={styles.row}>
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
