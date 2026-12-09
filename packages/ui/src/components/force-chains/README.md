# Force Chains

A pile of clear plastic discs squeezed between a press and a fixed wall, seen through a polariscope. Drag a disc or the press and rainbow fringes bloom at every contact: the bright threads running through the pile are the force chains, the few paths that carry most of the load. Switch to the linear polarizer and dark isoclinic bands appear where the principal stresses line up with the analyzer. A Press button loads the pile and lets it off again.

Built with React Native Skia and Gesture Handler. All motion and colour live in `forceChainsMath.ts`, a plain TypeScript module stepped at a fixed 240 Hz: rigid discs with real mass and moment of inertia, sequential impulses for normal and Coulomb friction contacts against each other and the four walls, and positional correction so the pile does not sink into itself. Each contact's force is fed into the 2D Flamant solution, the stress field of a point load on a half-plane, summed over the contacts of a disc, and the principal-stress difference through the stress-optic law gives a retardation in nanometres. The retardation is read through crossed polarizers: the circular view is `sin^2(pi delta / lambda)` per channel, the linear view multiplies that by the isoclinic term `sin^2(2(phi - analyzer))`. The fringe field is rasterized per pixel and drawn additively over the glass discs, so load paths glow and unloaded discs stay dark.

```tsx
<ForceChains />
```

Everything is a prop:

```tsx
<ForceChains size={280} options={{ gain: 0.02, polarizer: 'linear' }} />
```

`options` takes any subset of: `gain` (stress-optic sensitivity), `polarizer` (`'circular'` or `'linear'`), `analyzer` (analyzer axis in radians for the linear view). `FC_PRESETS` has field, stress and isoclinic.

Other props: `size` (scene width in points), `paused`, `showControls`, `reducedMotion`, `style`.
Reduced motion halves the clock rate.

Honest limits: the discs are rigid 2D circles, not a 3D or soft-contact model; the optical field sums Flamant point-load solutions, which is close to the real disc pattern but does not satisfy the traction-free boundary exactly; contact forces are smoothed over a few frames before they colour the disc; the field is rasterized on the JS thread at half resolution while you drag, so a slow phone may drop frames; and the native renderer is not phone-tested.

Copy `ForceChains.tsx` and `forceChainsMath.ts` together and keep the LICENSE.
