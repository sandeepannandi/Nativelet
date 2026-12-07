# Oobleck Pad

A shallow pan of oobleck, the cornstarch-and-water shear-thickening fluid. Jab it fast and it is solid: the surface barely dents, a shock ring races across it and crack lines flash. Press slowly and you sink in while a wetting collar climbs your finger. Pull out slowly and viscous strands stretch, neck down and snap, flicking droplets that fall back and splash. Dents creep back flat over a few seconds.

Built with React Native Skia and Gesture Handler. All motion lives in `oobleckMath.ts`, a plain TypeScript solver stepped at a fixed 120 Hz: a heightfield surface whose stiffness, wave speed and damping swing orders of magnitude with the local strain rate, which is the whole physics of oobleck. Finger approach speed sets contact stiffness through the same rate law, so a fast finger meets a jammed wall with a saturating dent while a slow finger sinks into mud. Strands conserve volume, so they thin as 1/sqrt(length) and let go at the necking instability. The scene you see is one drawing list shared by the native Skia renderer and the web Canvas2D preview: the fluid body with depth shading and cornstarch specks, a wet sheen that goes matte where the surface has jammed, impact rings, crack flashes, strands, droplets and the wetting collar.

```tsx
<OobleckPad onStrike={() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy)} />
```

Everything is a prop:

```tsx
<OobleckPad size={260} options={{ thickening: 1.6, healing: 0.7, fluid: '#dde6cf', fluidDeep: '#8fa476' }} />
```

`options` takes any subset of: `fluid`, `fluidDeep` (hex colours), `thickening` (0.5 to 2, how sharply it solidifies under fast motion), `healing` (0.4 to 2, how fast dents creep flat), `specks`. Out-of-range values are clamped, and changes apply live. `OOBLECK_PRESETS` has cornstarch, matcha, berry and charcoal.

Other props: `size` (scene width in points), `paused`, `showControls`, `onStrike`, `reducedMotion`, `slowMotion`, `style`.
Reduced motion is honoured and slows the fluid down. A Jab button and an accessibility action strike the surface without a gesture.

Copy `OobleckPad.tsx` and `oobleckMath.ts` together and keep the LICENSE.
