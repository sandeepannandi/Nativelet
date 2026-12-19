# Liquid Compass

A hand-bearing compass: a black lacquered brass body with a machined knurled bezel, a graduated verge ring, and under a domed glass a printed card floating in fluid. Turn the bezel and it clicks round in two-degree steps; turn the case and the card stays on north and settles; heel it and the bubble runs to the high side while the card reads off by the dip error.

The card is a physical card, not an animation. It hangs on a pivot in liquid, so it is a damped oscillator with a real period and a real damping ratio:

```
a = -w^2 sin(theta - north) - 2 zeta w v      w = 2 pi 0.5,  zeta = 0.45
```

- **It settles instead of snapping.** Flick it or tap the glass and it swings past north, comes back, and is quiet inside about four seconds. The period is 2.24 seconds damped, and the first overshoot is about 20 percent, which is what those two numbers give.
- **The restoring torque goes as sin, not as the angle.** That is what a magnetic card does: a big deflection swings more slowly than a small one, so a spin behaves differently from a nudge.
- **The card seeks world north, not the case.** Turning the case does not turn the card; the card stays where it is and the case turns around it. The reading under the lubber line is therefore the case's heading, which is the whole point of the instrument.
- **Heel it and it reads wrong.** A card that is not level is pulled by the vertical component of the earth's field. The error goes as

  ```
  delta = atan(tan(dip) * sin(tilt)) * sin(azimuth)
  ```

  with dip at 45 degrees: worst when the instrument is heeled across the heading, zero when it is heeled along it, and it changes sign when you heel the other way. That is the dip error, and it is why a real compass has to be held flat.
- **The bubble is overdamped.** It runs to the high side of the bowl and lags your hand instead of following it. Level, there is no high side, so it sits at the top of the bowl the way a bubble trap does.
- **The bezel has detents.** Two degrees each, with a click and a shiver of the knurled ring, and the ring springs into its detent rather than sitting between two.

The instrument is drawn, not photographed, and it is drawn as an object rather than a diagram:

- **The card is printed.** Ticks every two degrees, longer ones every ten and thirty, numerals every thirty, cardinal letters, an index line at north, and a faint grain over the print so the ink is not vector-clean. It floats: it casts its own shadow on the bowl floor just outside its edge, and its rim catches the light.
- **The fluid shows itself.** A meniscus climbs the rim, the card's edge is doubled by refraction, and the fluid is dragged round with the case: turn it and a faint swirl lags behind and catches up.
- **The glass is a dome with thickness.** There is a shadow where it meets the bowl, a bright edge catch on the lit side, the bezel reflected across it as a pale band, and a specular that slides as the instrument is heeled, because the light does not move.
- **The body is machined.** Each knurl is a raised ridge with a lit edge and a shadowed one, the outer edge has a chamfer, the lacquer carries a deterministic patina, and the bezel overhangs the bowl and drops a shadow onto it.
- **The tilt is three-dimensional.** The whole instrument is one group rotated about the two screen axes and projected, so a heel is the object turning rather than the drawing shearing, and the contact shadow stays on the surface and slides away from the light.

The geometry is generated, so it turns with the parts it belongs to instead of crawling. The numerals are a small stroke font drawn as paths, so the Skia adapter and the web preview render the same shapes without a font file.

```tsx
<Compass />
```

Props: `size` (scene width in points), `paused`, `heading` (degrees from a magnetometer), `tilt` (`{ x, y }` radians from a motion sensor), `reducedMotion`, `style`.

On a device, feed the sensors in and the instrument uses them; with neither, the card still settles to north and the pointer stands in for the hand:

```tsx
const [heading, setHeading] = useState<number | null>(null);
useEffect(() => {
  const sub = Magnetometer.addListener(({ x, y }) => setHeading((Math.atan2(y, x) * 180) / Math.PI));
  return () => sub.remove();
}, []);
<Compass heading={heading} tilt={tilt} />;
```

The geometry, the card dynamics and the draw marks live in `compassMath.ts`, a plain TypeScript module with no React or Skia in it. The scene is a flat list of draw marks (circles, paths and polygons, linear and radial fills, an optional per-mark transform with its own pivot), which the Skia adapter and the web preview both consume, so the two renderers cannot drift apart.

Controls, all of which change the instrument rather than the picture:

- **Turn the bezel.** Drag the knurled ring. It clicks round in two-degree steps and carries its brass marker with it.
- **Turn the case.** Drag the glass. The case turns, the card stays on north and settles, and the lubber line shows the new heading.
- **Heel it.** Hold the pointer away from the centre: the further out, the more tilt. The bubble runs to the high side, the reflection slides on the dome, and the card reads off by the dip error. Let go and it comes back level.
- **Tap the glass.** The card takes a kick and rings down.
- Keyboard: left and right arrows turn the case, `[` and `]` click the bezel, space taps the glass.

Honest limits: the tilt is a single vector, so there is no separate roll and pitch and no card pivot friction; it is an orthographic projection of a rotation rather than a rendered three-dimensional scene, so there is no real perspective or parallax inside the bowl; the dip error is applied as a bias on the card's equilibrium rather than solved from the full field, so it does not wobble; the fluid is damping, a bubble, a meniscus and a rendered swirl, not a simulated surface; the web preview has no magnetometer, so the heading there comes from dragging the case rather than from the earth's field; and the React Native render is unverified on a physical device.
