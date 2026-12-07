# Storm Rod

A charged wand that sheds real lightning. Drag the wand and a stepped leader forks from its tip toward three brass ground rods; the instant a branch touches a rod, a blinding return stroke races back up the tree, the sky flashes, and the channel cools through an afterglow with dart leaders before the cycle restrikes. A Restrike button grows a fresh leader on demand.

Built with React Native Skia and Gesture Handler. All motion lives in `stormMath.ts`, a plain TypeScript solver stepped at a fixed 120 Hz: the dielectric breakdown model (Niemeyer-Pietronero-Wiesmann), the same algorithm that produces Lichtenberg figures. The channel is held at potential 0 and the rods at 1, the Laplace field between them is relaxed by warm-started SOR on a 64 by 88 grid, and the channel grows one cell at a time into a boundary cell chosen with probability proportional to phi^eta, so arcs fork at their tips. Growth runs in fast bursts (about 480 cells a second), so the leader crosses in a fraction of a second like a real stepped leader; contact fires a return-stroke front that sweeps back up the tree at thousands of pixels per second, followed by an afterglow with periodic dart leaders. The discharge is drawn in three passes per taper class, a wide bloom, the arc colour and a white-hot core, with segment width decaying with the square root of each cell's downstream count so trunks read thick and twigs taper to filaments, plus thunder-flash sky illumination, ground-rod glow, a bloom riding the return front, natural per-segment jitter and a flickering corona on the chrome wand.

```tsx
<StormRod onStrike={() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)} />
```

Everything is a prop:

```tsx
<StormRod size={260} options={{ eta: 0.6, arc: '#5db4ff' }} />
```

`options` takes any subset of: `arc` (hex glow colour), `eta` (0.5 to 2.5: low is bushy, high is sparse and direct), `speed` (0.4 to 2), `wand`. Out-of-range values are clamped, and changes apply live. `STORM_PRESETS` has violet, azure and jade.

Other props: `size` (scene width in points), `paused`, `showControls`, `onStrike`, `reducedMotion`, `slowMotion`, `style`.
Reduced motion is honoured and slows the growth. A Restrike button and an accessibility action fire a fresh channel without a gesture.

Honest limits: the field is solved on a coarse grid with a fixed sweep budget rather than to convergence, the channel grows one cell per step instead of all candidates at once, and the glow is drawn, not simulated. The native renderer is not phone-tested.

Copy `StormRod.tsx` and `stormMath.ts` together and keep the LICENSE.
