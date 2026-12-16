A Stirling engine standing on a mug of hot water: a glass displacer cylinder, a steel power cylinder, a brass flywheel and a connecting rod. Drag the flywheel and the engine turns over; let go and it either keeps running or dies, depending on how fast you left it.

The engine is a real model, not a loop. Two spaces share a fixed amount of gas. The displacer shuttles that gas between the hot end, which sits in the mug, and the cold end under the glass cap, and it leads the power piston by a quarter turn, which is what makes the machine work at all. Each space's gas relaxes towards its wall temperature with a first-order lag, so how much of the temperature difference survives the cycle depends on how fast the engine is turning. Turn it too slowly and the gas is at wall temperature all the way round: the work the expansion gives back is handed straight back on the compression, and it stops. Turn it too fast and the gas never has time to take the heat in, and it stops too. Between those two speeds it catches, and it settles at the speed where the gas torque balances the friction instead of holding whatever speed you left it at.

Friction is viscous plus Coulomb plus a little windage, and there is stiction under a threshold, so a slow engine comes to a dead stop rather than creeping. The mug is a finite heat source: it holds its heat for a long while and then cools towards the room, and once it is cold the engine cannot run however hard you spin it. That is the whole trick of a mug engine and it is in the model.

Everything is drawn from the crank angle: the crank pin, the connecting rod, the piston, the displacer rod, the rocker lever and the flywheel spokes all follow the geometry, and the shading follows the same light as the rest of the library. The glass is drawn in sheets with a rim, a specular edge, a refraction band and a shadow on the paper; the brass is drawn as a metal gradient with a lit bevel and a shadow it casts on the deck; the deck is a brass plate resting on the mug's rim.

Built with React Native Skia and Gesture Handler. All geometry, motion and colour live in `stirlingMath.ts`, a plain TypeScript module with no React or Skia in it. The scene is a flat list of draw marks (rounded rects, circles, paths, linear and radial fills, optional per-mark transform with its own pivot), which the Skia adapter and the web preview both consume, so the two renderers cannot drift apart.

```tsx
<StirlingEngine />
```

Everything is a prop:

```tsx
<StirlingEngine size={280} paused={false} />
```

Controls, all of which change the simulation rather than the picture:

- **The flywheel.** Drag it round and let go. Flicked fast enough it catches; flicked slowly it dies.
- **The burner knob**, on the instrument panel clamped to the front of the mug. Drag it up and down. It sets the plate temperature, and the mug's temperature follows it over a couple of minutes, so turning it down slows the engine and eventually stops it.
- **The brake**, the leather strap over the top of the flywheel. Drag it down to tighten and up to release. A light brake drags the running speed down; hard on, it stalls the engine, and releasing it lets the engine pick up again.
- **The mug.** Drag it sideways and it slides off the hot plate; the plate goes cold and the engine stops. Drag it back and the engine runs again.
- **The instruments.** The dial on the left is a tachometer with the running speed marked in red past the useful band, and its red rim arc is the mug's temperature. The thermometer on the right reads the mug directly. The knob's pointer shows the burner setting.

Turning the burner up does not make the engine easier to start: the catch threshold is a property of the gas model, not of the heat, so a slow flick still dies at any burner setting.

`size` (scene width in points), `paused`, `reducedMotion`, `style`. Drag the flywheel to turn it; a quick flick leaves it spinning. Tap the mug for a fresh hot mug.

The scene is 320 by 440 points and keeps its proportions.

Honest limits: the glass carries a refraction band and a base with thickness, but it does not refract what is behind it, so the rod seen through the bore is drawn rather than bent; the linkage has a lit face and a shaded face on each rod, but it is still drawn in one plane with no perspective on the pins; the brass is a multi-stop gradient with a knurl on the knob and a machined line on the plate, not a reflection model; the mug is a tapered cylinder with an elliptical base and a drawn handle rather than a modelled one. The gas model is a two-space lumped model with a first-order wall lag, not a full thermodynamic cycle solver, so the numbers are the behaviour of a plausible engine rather than the calibration of a particular one; the drawing is a lit 2D projection with no true perspective; the displacer rod and the lever are drawn in one plane, so the linkage reads from the silhouette rather than from a solved three-dimensional mechanism; and physical-device frame rate and feel are unverified. The web preview draws the same marks in Canvas 2D; the native component draws them in Skia.

Copy `StirlingEngine.tsx` and `stirlingMath.ts` together and keep the LICENSE.
