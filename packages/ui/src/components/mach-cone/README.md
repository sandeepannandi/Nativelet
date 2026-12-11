A point source flies across the card emitting a wavefront at a fixed rate. Each front is a circle centred where the source was at the moment it was emitted, growing outward at the wave speed, and nothing else is drawn: the picture is only the emission history. Below the wave speed the fronts spread evenly in front of the source. Push it past the wave speed and they pile up ahead of it, and their envelope becomes the shock cone, with a half-angle of asin(c / v).

Four buttons set the speed as a multiple of the wave speed, 0.7c, 1.1c, 1.8c and 2.7c, and the line under the card reads the cone angle straight off the picture next to the angle the theory predicts, so you can watch the two agree as the cone opens and closes.

Built with React Native Skia. All the maths live in `machMath.ts`, a plain TypeScript module with no view code. The source holds a constant speed along a closed shallow sweep by moving its path parameter at `v / |dP/dθ|`, and it emits on a fixed clock. Every front stores exactly two things, where it was born and when, so a front's radius is `c × (t − t_emit)` and its centre is a point the source really passed through. The cone is read back out of that field: for a front the source has already left behind, the tangent line from the source to the circle sits at `asin(r / d)`, and because `r = c × age` and `d = v × age`, that is `asin(c / v)`. Nothing draws the cone; the brightness along the two edges is where the fronts crowd together, so the additive blend does the rest.

```tsx
<MachCone />
```

Everything is a prop:

```tsx
<MachCone size={280} options={{ mach: 2.4, maxAge: 1.6 }} />
```

`options` takes any subset of: `mach` (speed in multiples of the wave speed), `emitEvery` (seconds between emissions), `maxAge` (seconds a front stays on screen), `showGrid`. `MC_PRESETS` has sub, sonic, super and fast.

Other props: `size` (scene width in points), `paused`, `showControls`, `reducedMotion`, `style`. Reduced motion slows the clock.

Honest limits: the source is a mathematical point, so there is no wake, no turbulence and no pressure amplitude, only the geometry of the fronts; the path is a shallow closed sweep, so on the turns the cone bends and briefly folds back on itself, and the readout drifts from asin(c/v): measured over a twelve second run the worst gap is 3.6 degrees at 1.1c, and between 2.5 and 3.4 degrees at 1.6c, 1.8c and 2.7c, because the tangent lines from a turning source no longer share one straight edge; fronts are drawn additively with a hand-tuned falloff rather than a solved acoustic field, so the brightness is a visual cue, not a measured amplitude; the wave speed is a constant, with no medium, temperature or wind; and the native renderer is not phone-tested.

Copy `MachCone.tsx` and `machMath.ts` together and keep the LICENSE.
