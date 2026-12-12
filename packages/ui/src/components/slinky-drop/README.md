A slinky hanging from a hook by its top coil. Let go and the bottom does not fall. It hangs in the air, exactly where it was, while the collapse runs down the coil from the top; only when the collapse reaches it does the whole thing fold into a puck and drop to the floor.

```tsx
<SlinkyDrop />
```

Props: `options` (coils, stiffness, mass, gravity, natural pitch, stack height, coil radius, damping), `size`, `paused`, `showControls`, `reducedMotion`, `style`.

## The model

A chain of point masses joined by linear springs, one mass per coil, hanging from a fixed top node. Nothing is keyframed and there is no delay constant anywhere.

- Each spring is stretched by the weight hanging under it, so the coil is open at the top and tight at the bottom, as a real one is.
- Each coil feels gravity plus the difference between the tension below it and the tension above it. At rest that difference is exactly its own weight, so the row of coils does not move.
- Letting go unpins the top coil and nothing else. The bottom coil still has its own weight pulling it down and the same tension holding it up, so its acceleration is zero and it does not move. The top coil is pulled down by the weight of the whole chain, falls into the slack of the first spring, and that slack runs down the coil as the collapse front.
- Coils cannot pass through each other. A pair that meets is closed up to the thickness of the ribbon and its closing velocity is taken out, so the coil folds into a solid stack instead of a tangle. Once that stack is standing on the floor it is closed up from its foot, which is what makes the collapsed slinky a puck.
- The solve runs on a fixed step of 1/720 s, so the motion does not depend on the frame rate, and the same run twice gives the same picture.

The numbers: 72 coils, stiffness 28000 per coil, unit mass, gravity 3000 points per second squared. The coil hangs 292 points, the bottom holds for 260 ms, and the fold is complete about 40 ms later, which is the shape of the real drop: the bottom stays put until the collapse arrives, then everything falls together.

## Rendering

A perspective projection of the coils into a draw list that Skia paints. Every turn is drawn as two arcs, the far half then the near half, each stroked with its own metal gradient, so the coil reads as a ribbon of steel rather than a ladder of rings; where the coils are tight at the bottom the arcs merge into a solid column, as they do in life. The mount is a brass plate, a stem and a hook the top coil sits in, the stage is pale paper, and the coil throws a soft shadow on the floor that tightens as the coil comes down onto it.

## Tests

`node --test packages/ui/src/components/slinky-drop/slinkyMath.test.mjs` covers: the coil hanging at rest with nothing moving, the hang length matching the static solution spring by spring, the bottom coil staying within a quarter of a point for the whole hold, the bottom only starting to move when the collapse front reaches it, a stiffer coil holding for less time and a softer one for longer (the fold time scaling as one over the square root of stiffness, which is what falls out of the physics rather than a constant), the coil folding to the stacked height rather than to nothing, the pile coming to rest on the floor and staying there, the picture staying on the card in every frame of the drop, determinism, and reset.

## Honest limits

The coils are point masses on a line, so the slinky cannot swing, twist or wobble sideways, and it has no wobble in its own plane either; the ribbon is drawn as a helix of fixed radius, so it does not flatten where it is compressed. Contact is a minimum spacing rather than a real ribbon-on-ribbon contact, so the stack has no compliance of its own. There is no air, no internal friction beyond a single velocity damping term, and no sound. The lumped model gives the top coil a very large initial acceleration, which is real for the model but sharper than a physical slinky whose end has vanishing mass. The React Native render is unverified on a physical device.

Copy `SlinkyDrop.tsx` and `slinkyMath.ts` together and keep the LICENSE.
