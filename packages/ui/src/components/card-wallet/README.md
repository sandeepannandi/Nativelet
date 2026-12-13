A tan leather card wallet holding five cards. Tap it and the stack fans out around the pocket like a hand of cards; drag one card away from the fan and it lifts off the others and turns to show its striped back.

The wallet is one pocket, one stack. Closed, the cards sit squared up behind the leather with only their top edges showing, a few points of offset each so the stack reads as several cards and not one. Tapped, every card swings around a pivot inside the pocket onto an arc, the whole fan damped so it settles rather than snaps. The lift and the turn are the same gesture as the drag: pull a card away from where it wants to be and the distance drives the lift first, then the turn, so the card rises out of the fan and only then flips to its back. Let go and it falls back into place.

Built with React Native Skia and Gesture Handler. All geometry, motion and colour live in `walletMath.ts`, a plain TypeScript module with no React or Skia in it. Cards are spring-driven points with position, rotation, lift and turn, each with its own velocity; the fan pose, the stack pose and the drag all feed the same springs, so layering and motion agree. The scene is a flat list of draw marks (rounded rects, circles, paths, linear and radial fills, optional per-mark rotate-scale transform), which the Skia adapter and the web preview both consume, so the two renderers cannot drift apart.

The cards are drawn, not photographed: a chip with its contact lines, a contactless glyph, two overlapping network discs, an embossed number in four groups, a name bar, and on the back a magnetic stripe, a signature panel with a CVV and a few fine rules. Leather is a vertical gradient with a rolled edge highlight, a pressed seam, and running stitches laid out as short dashes along the border. Nothing is loaded from outside; there are no image assets.

```tsx
<CardWallet />
```

Everything is a prop:

```tsx
<CardWallet count={3} size={280} defaultOpen />
```

`count` (2 to 5 cards, default 5), `size` (scene width in points), `paused`, `defaultOpen`, `reducedMotion`, `style`. Reduced motion slows the springs rather than cutting them, so the fan still settles.

The scene is 320 by 440 points and keeps its proportions.

Honest limits: the turn is a horizontal scale of the card, not a perspective projection, so a card edge-on is a thin line rather than a sliver with thickness; the leather is a gradient with stitches, not a normal-mapped surface, so it does not catch light as you tilt a real one; cards are drawn flat, so there is no thickness to the stack beyond the offset and shadow; the fan arc is fixed rather than solved from contact, so at five cards the neighbours overlap by design; dragging a card far off the scene lets it leave the frame until you release; and the native renderer is not phone-tested.

Copy `CardWallet.tsx` and `walletMath.ts` together and keep the LICENSE.
