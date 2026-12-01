# Soap Bubble

Blow a soap bubble and watch it live. Press and hold anywhere to inflate one on a wand, drag to steer it, release to send it drifting. The film is almost clear, with thin-film interference colours that lie in horizontal bands, curl with the flow, shift toward the rim with the viewing angle, and drain downward so the top thins to black, and the surface rings like a drop of water when it bumps a wall or another bubble. Bubbles that touch merge. Poke one and it dents, then bursts into a ring of droplets and film shards.

Built with React Native Skia and Gesture Handler. All motion lives in `bubbleMath.ts`, a plain TypeScript solver stepped at a fixed 120 Hz: damped surface modes (2, 3 and 4), drag-limited fall, merging by film area, and a film-thickness field that is turned into colour with the interference formula for n = 1.33.

```tsx
<SoapBubble onPop={() => Haptics.selectionAsync()} />
```

Props: `onPop`, `onMerge`, `reducedMotion`, `slowMotion`, `style`.
Reduced motion is honoured. A Blow button and an accessibility action add a bubble without a gesture.

Copy `SoapBubble.tsx` and `bubbleMath.ts` together and keep the LICENSE.
