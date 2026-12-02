# Lava Lamp

A lava lamp you can watch for a long time. Wax warms on the heater, sheds a blob, and the blob rises. As it climbs it cools, stalls near the neck and sinks back, where it melts into the pool. Blobs that meet join, and big ones pinch in two. The soft glow around the wax follows the heat.

Press near the wax to warm it and drag to pull it along. Press the base to heat the pool so it sheds a blob sooner. Stir shakes the lamp, and Heat turns the heater up.

Built with React Native Skia and Gesture Handler. All motion lives in `lavaMath.ts`, a plain TypeScript solver stepped at a fixed 120 Hz: a temperature for every blob that relaxes toward the liquid, buoyancy and drag from that temperature, merging that conserves wax volume, and splitting with a short lock so the neck can stretch. The wax surface is an iso-contour (marching squares) of a metaball field, drawn at three levels for the body and the glow.

```tsx
<LavaLamp onMerge={() => Haptics.selectionAsync()} />
```

Props: `onMerge`, `onSplit`, `reducedMotion`, `slowMotion`, `style`.
Reduced motion is honoured and slows the lamp down. A Stir button and an accessibility action shake it without a gesture.

Copy `LavaLamp.tsx` and `lavaMath.ts` together and keep the LICENSE.
