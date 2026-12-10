Draw a stroke with your finger and a machine of rotating circles takes over: each circle carries one harmonic of your drawing, and the tip of the chain retraces the stroke you drew. The biggest circles are the few frequencies that carry the shape; the small ones put the detail back in. Tap a detail button to keep ten, forty-eight or a hundred and ten of them and watch the drawing get simpler or sharper.

Built with React Native Skia and Gesture Handler. All the maths live in `fourierMath.ts`, a plain TypeScript module with no view code: your stroke is resampled evenly by arc length into 512 points and closed into a loop, then transformed with a discrete Fourier transform over every frequency from -256 to 255.

Each coefficient becomes one epicycle. Harmonic `k` gets a circle of radius `|c_k|`, starting at angle `arg(c_k)`, and it turns `k` times per loop, so the chain of circles ends up exactly where the series says the curve is. The pen tip is that sum, evaluated every frame. Nothing is keyframed: the trace on screen is the sum of the harmonics you kept, which is why a sharp corner rings (the Gibbs overshoot) and why dropping to ten circles rounds the drawing off.

The speed eases in from rest over about half a second, so the chain has weight instead of snapping straight to full speed, and the trace is drawn only up to the pen's progress, so you watch the drawing appear rather than seeing it whole. Behind it sits a faint copy of what you actually drew, plus the rings, the arm between them and a light mat, all of it built from the same coefficients.

```tsx
<FourierEpicycles />
```

Everything is a prop:

```tsx
<FourierEpicycles size={280} options={{ harmonics: 24, loopsPerSecond: 0.5 }} />
```

`options` takes any subset of: `harmonics` (how many circles are kept), `loopsPerSecond` (steady speed), `spinUp` (seconds to reach it), `showGuide`, `showCircles`. `FE_PRESETS` has simple, trace and detail.

Other props: `size` (scene width in points), `paused`, `showControls`, `reducedMotion`, `style`. Reduced motion halves the clock rate.

Honest limits: the stroke is treated as a closed loop, so an open stroke gets a closing segment and a drawing that ends far from where it started will loop back; the trace is the truncated series, not your exact path, and the number of circles on the button is the honest count of what is being drawn; the rings are a picture of the coefficients, not a physical linkage that would need to balance; the transform is a naive O(n^2) DFT on the JS thread, refit only when the stroke or the harmonic count changes, so a very long stroke or a redraw mid-animation can drop a frame; and the native renderer is not phone-tested.

Copy `FourierEpicycles.tsx` and `fourierMath.ts` together and keep the LICENSE.
