# Storm Rod

A charged wand that sheds real fractal lightning. Drag the wand and a discharge channel grows from its tip toward three brass ground rods, forking as it goes; when a branch touches a rod the strike flashes and the arc restrikes. A Restrike button grows a fresh channel on demand.

Built with React Native Skia and Gesture Handler. All motion lives in `stormMath.ts`, a plain TypeScript solver stepped at a fixed 120 Hz: the dielectric breakdown model (Niemeyer-Pietronero-Wiesmann), the same algorithm that produces Lichtenberg figures. The channel is held at potential 0 and the rods at 1, the Laplace field between them is relaxed by warm-started SOR on a 64 by 88 grid, and the channel grows one cell at a time into a boundary cell chosen with probability proportional to phi^eta, so arcs fork at their tips and the trunk thickens where current actually flows. The discharge you see is drawn in three passes, a wide glow, the arc colour and a white-hot core, with segment thickness following each cell's downstream cell count, plus a strike flash that washes the sky, a flickering corona on the chrome wand, brass rods that glow where the strike lands, and faint rain.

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
