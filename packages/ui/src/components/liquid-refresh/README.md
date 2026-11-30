# Liquid Pull-to-Refresh

A pull-to-refresh where the list is the liquid. Pull down and a drop of water stretches out of the top edge on a curved, thinning neck. Past the threshold it pinches off with surface-tension ripples, hangs while your work runs, then is absorbed back into a film and a fresh row slides in.

Built with React Native Skia and Gesture Handler. The physics (rubber-band offset, surface-tension modes, Plateau bead, film ripple) live in `refreshMath.ts`, a plain TypeScript solver stepped at a fixed 240 Hz. The water is a signed-distance field contoured every frame, with refraction of the list inside the drop.

```tsx
<LiquidRefresh onRefresh={() => fetchRows()} onThreshold={() => Haptics.selectionAsync()} />
```

Props: `onRefresh` (may return a promise), `onThreshold`, `minHold`, `refreshDuration`, `reducedMotion`, `slowMotion`.
Reduced motion is honoured; a Refresh button and an accessibility action trigger it without a gesture.

Copy `LiquidRefresh.tsx` and `refreshMath.ts` together and keep the LICENSE.
