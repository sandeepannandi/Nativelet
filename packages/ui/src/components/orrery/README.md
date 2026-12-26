# Orrery

A brass orrery on a walnut base: a gilded sun on a central column, six arms carrying Mercury, Venus, Earth with its Moon, Mars, Jupiter and Saturn over an engraved calendar ring, a stack of geared wheels under the arms, and a crank at the side. Drag the crank and the whole instrument turns with it.

The gear ratios are the real ones. That is the point of an orrery: it is a model you can wind forward and watch the planets keep their real appointments.

## The mechanism

One turn of the crank is one Earth year. Every arm turns at its own planet's rate, taken from its orbital period:

| planet | period (years) | turns per crank turn |
| --- | --- | --- |
| Mercury | 0.2408467 | 4.1520 |
| Venus | 0.61519726 | 1.6255 |
| Earth | 1 | 1 |
| Mars | 1.8808158 | 0.5317 |
| Jupiter | 11.862615 | 0.0843 |
| Saturn | 29.447498 | 0.0340 |

So Mercury laps the Earth four times while Saturn creeps round 12 degrees, which is what the sky does and what a geared orrery shows. The Moon runs at 13.369 turns per year, its own real ratio (27.32 days).

- **The arms are geared, not animated.** `orAngle` is `epoch + years * (1/period) * 2pi`; the wheel under each arm is drawn at `years * (1/period)` turns, so the wheel and the arm cannot disagree.
- **The arms start where the sky put them.** The epoch is 9 September 2017, chosen because the six planets are spread right round the dial on that date rather than bunched on one spoke; the longitudes in `OR_EPOCH` are their mean longitudes then.
- **One crank turn is one year.** The crank angle and the year count are the same number, so the calendar hand over the dial and the arms stay in step, and dragging the crank backwards runs the instrument backwards.
- **A hand sets the speed, the clock does not.** While you drag, the rate follows the speed of your hand, capped; let go and it settles back to the resting rate of one year in 24 seconds.

`orreryMath.ts` holds all of it as plain arithmetic, with no three.js and no React in it, and thirteen tests in `orreryMath.test.mjs` check the ratios and the behaviour: every wheel turns at one over its period, Mercury's ratio is 4.152, one crank turn is one Earth year, the crank and the years cannot drift apart, every angle stays inside one turn, the Moon keeps its own ratio, the calendar counts from zero, and the arms start spread.

```
node --test packages/ui/src/components/orrery/orreryMath.test.mjs
```

## The instrument

`orreryModel.ts` builds the object once and moves it from the mechanism: a turned walnut drum with a brass rim and a black band, an ivory dial with a graduated calendar ring and a brass hand, a brass column, a gilded sun, six brass arms each with its own hub and painted ball (Saturn with a ring, Jupiter with a belt), the Moon on a short arm above the Earth, a stack of toothed brass wheels turning at the six ratios, and the crank on the side of the base. The lights are one warm key from the front left, a cool fill, a rim from behind and a low ambient, over a small generated environment so the brass and the paint have something to reflect.

## Sizes, surfaces and what is not real

The balls are sized from the planets themselves (`OR_RADIUS_KM`) and compressed by a square root: a tabletop orrery cannot use the true ratios, because Jupiter is eleven Earths across and its ball would be wider than Mercury's whole orbit. The compression keeps the order and most of the difference - Jupiter 3.3 times the Earth, Saturn 3.0, Mercury 0.62.

The surfaces are **drawn, not photographed**: each ball carries a generated map with that planet's own colour and its broad markings - Jupiter's belts and its spot, Saturn's pale bands, Mars' dark maria, Mercury's speckle, Earth's oceans and ice. They are the right shapes and the right colours, and they are not NASA imagery; if you want photographs, replace `planetTexture` with a texture loader and the rest of the model takes it unchanged.

The drum is turned walnut and the dial face is a graduated engraving, both as generated textures. Saturn has two rings with the Cassini division between them. The key light casts and the instrument receives, so the arms and the planets throw shadows on the dial, and a painted occlusion ring darkens the dial where the column and the rim meet it.

## Two renderers, one model

`orreryMath.ts` and `orreryModel.ts` are the whole of it, and neither knows what draws it.

- **Native.** `Orrery.tsx` puts the same `buildOrrery()` group and the same `buildOrLights()` into a `@react-three/fiber` canvas over `expo-gl`. `useFrame` steps the mechanism and calls `updateOrrery`. PanResponder turns the drag into crank angle and the release announces where the instrument has got to.
- **Web preview.** The preview on this site runs its own `THREE.WebGLRenderer` on a canvas and makes the same two calls. **It does not use the shared Canvas2D adapter**: every other component here draws a flat list of marks that the Skia adapter and the web preview both consume, and this one has no marks to share because it is a scene.

**This component needs three, expo-gl, @react-three/fiber and expo-asset.** The rest of the library needs only Skia and Gesture Handler, so this one is the heavier install:

```
npx expo install three expo-gl @react-three/fiber expo-asset
```

```tsx
<Orrery />
```

Props: `size` (width in points), `paused`, `reducedMotion`, `onSaid` (called with the mechanism's account of the arms after a drag), `style`.

Controls, all of which turn the crank rather than play an animation:

- **Drag the crank**, or anywhere on the instrument: a horizontal drag turns it forward, a vertical drag adds a little the way a hand coming over the top of the crank would, and dragging back runs time backwards.
- Keyboard on the web preview: the right arrow advances half a year, the left arrow goes back, space gives the crank a flick.

## What was checked, and what was not

The web preview was built and looked at in a browser: the drum, the dial, the arms, the planets, Saturn's ring and the crank all draw, and the drag turns the instrument. The thirteen mechanism tests pass.

The native path is the same model, the same lights and the same step, drawn through `expo-gl` instead of a browser canvas, and it has **not** been run on a device or a simulator. There is no iOS or Android build in the environment this was written in. To check it, in an app with the dependencies above:

```
npx expo start
```

then open the example on the device and drag the crank: the arms should turn with your finger, Mercury should visibly outrun Saturn, and the calendar hand should sweep once per crank turn.
