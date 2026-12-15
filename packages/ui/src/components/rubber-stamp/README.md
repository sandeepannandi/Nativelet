A wooden rubber stamp on a document. Drag it down onto the page and the rubber gives, the die meets the paper and an APPROVED mark is printed where it landed; drag it across to the ink pad and the die drinks ink instead. A tap brings it down where you tapped.

The stamp is built as an object, part by part. The handle is a lathe profile, a knob over a waist over a stem, drawn as one mirrored silhouette so it turns rather than stacks, with the light down one side and the shadow down the other and a ring where the tool left one. Under it sits a brass ferrule, then a chamfered walnut block with grain running across it, then the rubber die bonded to the underside with the bond line showing where the two meet. The die face carries the relief edge-on: the design is authored once as strokes, drawn mirrored into the rubber and the right way round on the paper, so the impression really is the print of the die and not a label that happens to say APPROVED.

The ink is the other half of the work. The mark is laid down unevenly, heavier where the hand pushed and thinner at the far edge, with a wide soft bleed under the strokes, a second pass of ink pooling along the die's edge, and dry flecks where the fine lines break up and the paper shows through. Each press spends ink, so the next mark is paler until the die is dipped again, and the pad's wet sheen brightens while the die is in it.

The stamp hovers on a spring, throws a shadow on the document that tightens as it comes down, squashes when it lands and springs back up when you let go.

Built with React Native Skia and Gesture Handler. All geometry, motion and colour live in `stampMath.ts`, a plain TypeScript module with no React or Skia in it. The scene is a flat list of draw marks (rounded rects, circles, paths, linear and radial fills, optional per-mark transform with a pivot and a mirror), which the Skia adapter and the web preview both consume, so the two renderers cannot drift apart.

```tsx
<RubberStamp />
```

Everything is a prop:

```tsx
<RubberStamp size={280} defaultStamped />
```

`size` (scene width in points), `paused`, `defaultStamped`, `reducedMotion`, `style`. Reduced motion slows the springs rather than cutting them, so the stamp still lands and still springs back.

The scene is 320 by 440 points and keeps its proportions.

Honest limits: the view is straight on, so the die face is seen edge-on rather than from below, which is why the relief is drawn as a band rather than as the whole face; the ink is drawn texture rather than a fluid simulation, so it does not smudge or run; the document and the pad are fixed in place; the mark is a fixed design rather than editable text; and physical-device frame rate and feel are unverified. The web preview draws the same marks in Canvas 2D; the native component draws them in Skia.

Copy `RubberStamp.tsx` and `stampMath.ts` together and keep the LICENSE.
