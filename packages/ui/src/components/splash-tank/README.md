# Splash Tank

A glass tank of real water. Drag your finger through it and the water parts around you, flick and it throws spray that arcs, breaks into droplets and rains back; a Pour button drops a jug in from the top and it splashes, sloshes and settles.

Built with React Native Skia and Gesture Handler. All motion lives in `splashMath.ts`, a plain TypeScript solver stepped at a fixed 180 Hz (three substeps per frame): smoothed particle hydrodynamics in the Clavet-Beaudoin-Poulin style. Each of the ~780 particles reads its density from a kernel sum over its neighbours on a spatial hash grid, pressure and a sharper near-pressure push pairs apart so the fluid resists compression (the double density relaxation is what keeps a hard flick coherent instead of explosive), viscosity passes between pairs as impulses, XSPH smoothing stills numerical jitter, and a rest freeze lets calm water actually stop. Your finger is a moving solid disc that shoves water aside and drags it along, so a fast stroke throws a real arc of spray.

The smooth surface you see is marching squares over a density splat of the particles, filled with a depth gradient, edged with a specular line; sparse particles render as separate droplets, and caustic light dances inside the body in proportion to how hard the water is moving.

```tsx
<SplashTank onSplash={() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)} />
```

Everything is a prop:

```tsx
<SplashTank size={260} options={{ tint: '#2fd4c4', speed: 1.4 }} />
```

`options` takes any subset of: `tint` (hex water colour; light and deep shades derive from it), `speed` (0.4 to 2), `drip` (ambient droplets from the top until the first touch). Out-of-range values are clamped, and changes apply live. `SPLASH_PRESETS` has ocean, lagoon and punch.

Other props: `size` (scene width in points), `paused`, `showControls`, `onSplash`, `reducedMotion`, `slowMotion`, `style`.
Reduced motion is honoured and slows the water. A Pour button and an accessibility action drop a jug without a gesture.

Honest limits: this is a particle fluid with pairwise forces, not a grid Navier-Stokes solve; the surface is a density-contour reconstruction, not a free-surface mesh; the caustics are drawn, not ray-traced. The native renderer is not phone-tested.

Copy `SplashTank.tsx` and `splashMath.ts` together and keep the LICENSE.
