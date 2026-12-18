# Wooden Drawer

An oak cabinet with a drawer that works as a surface: the panel on the drawer floor is a real settings panel you can press.

Drag the drawer down and it comes out. It has weight, it slows on its own, and it stays where you let go, because the slide is a mass on a spring with friction rather than a value set by your finger:

```
a = k (target - x) - c x'        while you hold it
a = -catch(x) - mu sign(x')      after you let go
```

- **It has weight.** Your finger sets a target; the drawer chases it through a stiff spring and damper, so a fast flick lags behind your hand and a slow one moves smoothly.
- **It stays where you leave it.** Coulomb friction stops it in a few centimetres, so an open drawer does not creep home.
- **The end of travel is a hard stop.** The runners hit it, the drawer rebounds with a restitution of 0.26, and the front panel rings at 21 Hz for about a fifth of a second while the cabinet rocks on its feet: that is the knock.
- **Pushed back, it seats.** The last few millimetres are taken by the catch, which pulls the drawer in and lets it settle instead of stopping proud.

The panel inside is not a picture of a settings panel. Three rows sit on the drawer floor in the drawer's own plane: a toggle, a three-way choice and a slider. A press is mapped from the scene back onto the floor, so the control you touch is the control that changes. The drawer has to be out far enough to reach them, and the panel is drawn with the same perspective as the floor it lies on.

The wood is drawn, not photographed: grain is a deterministic set of paths in each board's own coordinates, so it moves with the board instead of crawling, and the drawer front carries a routed groove and a finger pull rather than a sheet of texture on a rectangle.

```tsx
<WoodenDrawer />
```

Props: `size` (scene width in points), `paused`, `open` (0 to 1), `reducedMotion`, `style`.

The geometry, the slide dynamics and the draw marks live in `drawerMath.ts`, a plain TypeScript module with no React or Skia in it. The scene is a flat list of draw marks (rounded rects, circles, paths and polygons, linear and radial fills, an optional per-mark transform with its own pivot), which the Skia adapter and the web preview both consume, so the two renderers cannot drift apart.

Controls, all of which change the object rather than the picture:

- **The drawer.** Drag it down to pull it out, up to push it back. Keyboard: the up and down arrows.
- **The panel.** Press the toggle, the three-way choice or the slider on the drawer floor. Keyboard: `T` flips the toggle, `S` changes the choice.

Honest limits: the drawer has one degree of freedom, so it cannot be pulled out crooked and does not rack in its runners; the front panel is a rigid board, so there is no wood flex at the stop, only the knock; the interior is drawn in a fixed oblique projection rather than a real perspective, so a very deep drawer would read wrong; the grain is procedural and the same seed every time, so every install of the component shows the same boards; the panel is three fixed controls rather than arbitrary children; and the React Native render is unverified on a physical device.

Unit tests check that a pull stops at the end of travel and knocks, that the knock rings down, that a released drawer stays where it was left, that the catch seats it only at the end, that a hard fling stays inside its travel, that the floor never inverts, that a press hits the control it lands on, that the same input gives the same drawer, and that the grain is stable.
