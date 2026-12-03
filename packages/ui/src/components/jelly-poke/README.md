# Jelly Poke

A soft-body jelly cube on a plate. Poke it and a dent rings through the body; grab an edge and pull and the cube stretches after your finger, then snaps back and jiggles until it settles into its shape again. A Wobble button shakes the whole cube.

Built with React Native Skia and Gesture Handler. All motion lives in `jellyMath.ts`, a plain TypeScript solver stepped at a fixed 120 Hz: a lattice of point masses held together by structural, shear and bend springs, volume preservation so a dent bulges the sides instead of shrinking the body, a weak pull back to the rest shape so the cube reforms, and a plate with soft bounce and friction. A poke travels through the lattice as a wave. The body you see is a smooth closed spline through the boundary points, shaded in 3D: the rim is lit edge by edge from the top-left so it brightens and darkens with the surface tilt, a specular highlight slides over the point that faces the light most, light pools near the base as subsurface glow, and tiny bubbles suspended in the jelly move with the deformation.

```tsx
<JellyPoke onSquish={() => Haptics.selectionAsync()} />
```

Everything is a prop:

```tsx
<JellyPoke size={260} options={{ firmness: 1.4, bounciness: 1.3, jelly: '#8ede5f', jellyDeep: '#2f9e44' }} />
```

`options` takes any subset of: `jelly`, `jellyDeep` (hex colours), `firmness` (0.5 to 2), `bounciness` (0.4 to 1.6), `size` (0.75 to 1.3), `gravity` (0.5 to 2), `specks`. Out-of-range values are clamped, and changes apply live. `JELLY_PRESETS` has strawberry, lime, blueberry and orange.

Other props: `size` (scene width in points), `paused`, `showControls`, `onSquish`, `reducedMotion`, `slowMotion`, `style`.
Reduced motion is honoured and slows the wobble down. A Wobble button and an accessibility action shake the cube without a gesture.

Copy `JellyPoke.tsx` and `jellyMath.ts` together and keep the LICENSE.
