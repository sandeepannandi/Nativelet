A pile of clear plastic discs squeezed between a press and a fixed wall, seen through a polariscope. Every contact blooms into white-light fringes, and the bright threads that run from disc to disc are the force chains, the few routes carrying most of the load. Drag a disc or the press and the chains snap and reroute as the load finds a new way through. Switch to the linear polarizer and dark isoclinic bands appear where the principal stresses line up with the analyzer. A Press button loads the pile and lets it off again.

A pile of clear plastic discs squeezed between a press and a fixed wall, seen through a polariscope. Drag a disc or the press and rainbow fringes bloom at every contact: the bright threads running through the pile are the force chains, the few paths that carry most of the load. Switch to the linear polarizer and dark isoclinic bands appear where the principal stresses line up with the analyzer. A Press button loads the pile and lets it off again.

Built with React Native Skia and Gesture Handler. All motion and colour live in `forceChainsMath.ts`, a plain TypeScript module stepped at a fixed 240 Hz: rigid discs with real mass and moment of inertia, sequential impulses for normal and Coulomb friction contacts against each other and the four walls, and positional correction so the pile does not sink into itself.

The picture comes from the contact forces in two layers. Inside each disc, every contact's force is fed into the 2D Flamant solution, the stress field of a point load on a half-plane, summed as a tensor over that disc's contacts; the principal-stress difference through the stress-optic law gives a retardation in nanometres, which is read through crossed polarizers by integrating `sin^2(pi delta / lambda)` over the visible spectrum. That is the white-light fringe sequence real photoelastic discs show: black, grey, white, yellow, red, violet, blue, green as the order climbs. The field is smoothed over the patch a camera would resolve, because it is singular at a contact and aliases into confetti at pixel scale.

The chains are the contact network itself. Each contact links the two disc centres it sits between, weighted by the normal force it carries relative to the 80th percentile of the pile, and each link is stamped as a thread with a hot core and a soft halo, wider and brighter the more load it carries. Contact points get a stamp too, so a chain runs on across the thin gap between discs instead of stopping at every rim. Both layers are rasterized per pixel into one additive field over the glass discs, so the fringes stay the optical measurement and the threads stay the load path the fringes sit on.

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

Honest limits: the discs are rigid 2D circles, not a 3D or soft-contact model, and a hard press can leave a pixel or so of overlap; the optical field sums Flamant point-load solutions, which is close to the real disc pattern but does not satisfy the traction-free boundary exactly; the threads are the contact-force network drawn over that field, a rendering of the same forces rather than something a camera would see; the fringe field only exists inside the discs, so the gaps between them are bridged by the contact stamps, not by a real field; contact forces are smoothed over a few frames before they colour the disc; the field is rasterized on the JS thread at half resolution while you drag, so a slow phone may drop frames; and the native renderer is not phone-tested.

Copy `ForceChains.tsx` and `forceChainsMath.ts` together and keep the LICENSE.
