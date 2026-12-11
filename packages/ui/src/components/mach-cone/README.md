A point source holds still and the medium streams past it. The source emits a wavefront at a fixed rate; each front is a circle that grows at the wave speed, and because the medium is moving, the circle's centre is carried downstream while it grows. Nothing else is drawn: the picture is only the emission history.

Below the wave speed the fronts spread out evenly and nothing forms. Push it past the wave speed and the centres drift apart faster than the circles grow, so the circles stop overlapping and their envelope becomes a shock cone with half-angle asin(c / v). The faster the flow, the tighter the cone.

Four buttons set the flow as a multiple of the wave speed, 0.7c, 1.1c, 1.8c and 2.7c, and the line under the card reads the cone angle straight off the picture next to the angle the theory predicts, so you can watch the two agree as the cone opens and closes.

Built with React Native Skia. All the maths live in `machMath.ts`, a plain TypeScript module with no view code. Working in the frame of the source is what makes the geometry exact: the source is a fixed point, the medium moves past it at `v`, and a front born `age` seconds ago has radius `c × age` and a centre displaced `v × age` downstream. The cone is read back out of that field rather than drawn: the tangent line from the source to a front's circle sits at `asin(r / d)`, and because `r = c × age` and `d = v × age`, that is exactly `asin(c / v)`, independent of age. So the readout is the same number the theory gives, at every speed, and it stays right while the speed is changing. Nothing draws the cone either; the brightness along the two edges is where the fronts crowd together, so the additive blend does the rest.

```tsx
<MachCone />
```

Everything is a prop:

```tsx
<MachCone size={280} options={{ mach: 2.4, maxAge: 1.6 }} />
```

`options` takes any subset of: `mach` (flow speed in multiples of the wave speed), `emitEvery` (seconds between emissions), `maxAge` (seconds a front stays on screen), `fadeIn` (seconds a new front takes to brighten), `showGrid`. `MC_PRESETS` has sub, sonic, super and fast. Changing `mach` eases the flow to the new speed over 0.4 s, so the cone opens and closes smoothly instead of jumping.

Other props: `size` (scene width in points), `paused`, `showControls`, `reducedMotion`, `style`. Reduced motion slows the clock.

The frame: the source is pinned at three quarters of the card width so the cone has room to open upstream, the fronts are skipped while they are smaller than eight points so the emitter is a clean tick rather than a bright blob, and each front fades in, then fades with age while shifting from warm to cool. That keeps the edges readable at the higher speeds without strobing.

Honest limits: the source is a mathematical point, so there is no wake, no turbulence and no pressure amplitude, only the geometry of the fronts; the readout is the tangent angle to the oldest front on screen, which by construction equals asin(c/v), and the tests assert that agreement to 1e-9 over twelve second runs at six speeds, but the brightness along the edge is a drawn falloff, not a measured amplitude, so read the angle from the geometry and the brightness as a visual cue; the wave speed is a constant, with no medium temperature, wind or shear, so the medium is a uniform stream and not air; and the native renderer is not phone-tested.
