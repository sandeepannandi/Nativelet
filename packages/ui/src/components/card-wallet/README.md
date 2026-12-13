A tan leather card wallet holding five cards. Tap it and the stack fans out around the pocket like a hand of cards; drag one card away from the fan and it lifts off the others and turns to show its striped back.

The wallet is one pocket, one stack. Closed, the cards sit squared up behind the leather with only their top edges showing, a few points of offset each so the stack reads as several cards and not one. Tapped, every card swings around a pivot inside the pocket onto an arc, the whole fan damped so it settles rather than snaps. The lift and the turn are the same gesture as the drag: pull a card away from where it wants to be and the distance drives the lift first, then the turn, so the card rises out of the fan and only then flips to its back. Let go and it falls back into place.

Built with React Native Skia and Gesture Handler. All geometry, motion and colour live in `walletMath.ts`, a plain TypeScript module with no React or Skia in it. Cards are spring-driven points with position, rotation, lift and turn, each with its own velocity; the fan pose, the stack pose and the drag all feed the same springs, so layering and motion agree. The scene is a flat list of draw marks (rounded rects, circles, paths, linear and radial fills, optional per-mark rotate-scale transform), which the Skia adapter and the web preview both consume, so the two renderers cannot drift apart.

The cards follow ISO ID-1 proportions. A lit laminate edge, soft reflections, an etched gold chip, hand-drawn embossed demo digits, and a foil patch sit over the slate, sand, moss, plum and ink palettes. The back has a magnetic stripe, signature strip and a dummy security code. The leather has a stitched seam that follows the pocket all the way around, fine seeded grain, a rolled mouth, burnished edges and a soft cast shadow. It is all drawn from geometry, with no fonts, images or outside assets.

```tsx
<CardWallet />
```

Everything is a prop:

```tsx
<CardWallet count={3} size={280} defaultOpen />
```

`count` (2 to 5 cards, default 5), `size` (scene width in points), `paused`, `defaultOpen`, `reducedMotion`, `style`. Reduced motion slows the springs rather than cutting them, so the fan still settles.

The scene is 320 by 440 points and keeps its proportions.

Honest limits: the turn is still a horizontal scale of the card, not a perspective projection. The materials use drawn light and texture, not a 3D lighting model. The fixed fan arc intentionally overlaps neighbouring cards; a card dragged far off the scene leaves the frame until released. The web preview draws the same marks in Canvas 2D; the native component draws them in Skia.

Copy `CardWallet.tsx` and `walletMath.ts` together and keep the LICENSE.
