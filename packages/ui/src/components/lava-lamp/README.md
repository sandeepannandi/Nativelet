# Lava Lamp

A lava lamp you can watch for a long time. Wax warms on the heater, sheds a blob, and the blob rises. As it climbs it cools, stalls near the neck and sinks back, where it melts into the pool. Blobs that meet join, and big ones pinch in two. The soft glow around the wax follows the heat.

Press near the wax to warm it and drag to pull it along. Press the base to heat the pool so it sheds a blob sooner. Stir shakes the lamp, and Heat turns the heater up.

Built with React Native Skia and Gesture Handler. All motion lives in `lavaMath.ts`, a plain TypeScript solver stepped at a fixed 120 Hz: a temperature for every blob that relaxes toward the liquid, buoyancy and drag from that temperature, merging that conserves wax volume, and splitting with a short lock so the neck can stretch. The wax surface is an iso-contour (marching squares) of a metaball field, drawn at three levels for the body and the glow.

```tsx
<LavaLamp onMerge={() => Haptics.selectionAsync()} />
```

Wax and glass are shaded from the physics: each blob is tinted by its temperature, lit from below by the heater, with a darker rim, a halo, and specks drifting in the liquid. The liquid circulates, rising over the heater and sinking along the glass, and hot wax is runnier than cool wax. The glass has curved edge shading and reflections, and the cap and base come in brass, chrome, black or copper.

Everything is a prop:

```tsx
<LavaLamp size={240} options={{ heat: 0.8, maxBlobs: 6, blobSize: 1.3, viscosity: 1.5, waxCool: '#1fb6d6', waxHot: '#7df0c4', metal: 'chrome' }} />
```

`options` takes any subset of: `heat` (0 to 1), `maxBlobs` (2 to 14), `blobSize` (0.5 to 1.8), `speed` (0.25 to 3), `viscosity` (0.4 to 2.5), `gravity` (buoyancy, 0.5 to 2), `waxAmount` (0.5 to 1.6), `convection` (0 to 2), `waxCool`, `waxHot`, `liquidTop`, `liquidBottom` (hex colours), `glow` (0 to 1.5), `metal`, `specks`. Out of range values are clamped, and changes apply live. `LAVA_PRESETS` has classic, ocean, toxic and sunset.

Other props: `size` (lamp width in points), `paused`, `showControls`, `onMerge`, `onSplit`, `reducedMotion`, `slowMotion`, `style`.
Reduced motion is honoured and slows the lamp down. A Stir button and an accessibility action shake it without a gesture.

Copy `LavaLamp.tsx` and `lavaMath.ts` together and keep the LICENSE.
