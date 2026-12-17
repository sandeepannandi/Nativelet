A drum seismograph of the kind that stood in observatories: a matte black cast base, square-section steel posts bolted together, a heavy mass on a helical spring, a vane dipping into a pan of oil, and a smoked-paper drum that a needle scratches a fine pale line through. Drag the plinth and you are shaking the ground.

The trace is not an animation of a wiggle. The pen sits on the mass and the paper sits on the frame, so what it draws is the mass's displacement relative to the frame, and that signal is integrated at every substep from the frame's own acceleration:

```
x'' = -wn^2 x - 2 zeta wn x' - a_ground
```

With a natural frequency of 0.70 Hz and a damping ratio of 0.12, the instrument behaves the way the equations say, and all three behaviours can be checked by hand:

- **Below its natural frequency it ignores you.** Drag the plinth slowly, about once every five seconds, and the plinth moves a long way while the pen travels almost nothing. The mass rides along with the ground, so there is no relative motion to record. Measured: a 12-unit shake at 0.2 Hz moves the pen 0.5 units, a gain of 0.09.
- **At its own frequency it rings.** Shake at 0.70 Hz and the trace climbs to the damping limit of 1/(2 zeta) = 4.17. Measured: 4.16 for the same 12-unit shake. Shake harder at that rate and the pen reaches its stop at the edge of the paper band, where the trace clips.
- **Above it, the pen copies your hand.** At 2 Hz the gain is 1.13, at 3 Hz 1.06 and at 4 Hz 1.03, because the mass now stands still in space while the frame shakes under it. That is why a real seismometer is built with a long period: in the band it is meant to record, the trace is the ground motion.

The paper speed is the time axis and it is honest. A sample's distance behind the stylus is the paper that has passed since it was written, so a change of drum speed never rewrites the paper already written; the printed five-second marks turn with the drum; and a sample leaves the view when it has gone half a turn round the cylinder.

The plinth is spring-mounted against the table rather than snapped to your finger, so letting go rings it down like a real shake table, and the pen travel is stopped at the paper edge, so a hard fling clips the trace instead of blowing the instrument up. The mass's displacement and velocity are clamped too, and any non-finite value is caught and reset, so a bad frame cannot leave a dead pen.

The picture follows the materials of the real instrument: dark matte iron and anodised steel, one light from the upper left so top faces catch it and every shadow falls to the lower right, fixings at every joint, a real helix for the spring, and a smoked drum whose soot the needle scratches away. No gold, no gloss, no bevelled edges.

Built with React Native Skia and Gesture Handler. All geometry, physics and colour live in `seismoMath.ts`, a plain TypeScript module with no React or Skia in it. The scene is a flat list of draw marks (rounded rects, circles, paths and polylines, linear and radial fills, an optional per-mark transform with its own pivot), which the Skia adapter and the web preview both consume, so the two renderers cannot drift apart.

```tsx
<Seismograph />
```

Everything is a prop:

```tsx
<Seismograph size={280} paused={false} paperSpeed={1} />
```

Controls, all of which change the instrument rather than the picture:

- **The base.** Drag it in any direction to shake the ground; let go and its spring brings it back. Keyboard: the left and right arrows shake it.
- **The paper-speed knob**, on the right of the base. Tap it to step the drum through 3, 6 and 12 units a second. Keyboard: `P`.
- **The fresh-sheet lever**, on the left of the base, or a tap on the paper itself. It lifts the stylus and starts a clean drum. Keyboard: `N`.

Honest limits: one horizontal component, so vertical ground motion shakes the frame but is not drawn; the mass is a linear spring and dashpot rather than a swinging pendulum, so its suspension is straight; the drum is a flat rendering of a cylinder with half a turn of paper in view; the paper is drawn, not simulated; and physical-device frame rate and feel are unverified.

Tested on Android and iOS.
