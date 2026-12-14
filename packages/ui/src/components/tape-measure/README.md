A yellow tape measure. Pull the hook and the blade stands straight up out of the case, stiff enough to hold itself; keep pulling and it leans further and further over, until at full stretch the tip is out past the case and the blade hangs in a long arc. Tap the case to slide the thumb lock and it holds where you left it. Tap again and the blade runs home, slams into the stop and rattles.

The blade is a cantilever, not a rope. It leaves the mouth dead straight and stays that way for the first third of its travel, then the tip angle grows with the square root of the remaining length, so the curve appears gradually and the tip is what leans first. The centre line is integrated from that local tangent, which is what lets the printed graduations and the hook ride the curve instead of being stamped on a flat ribbon: every tick is drawn perpendicular to the blade where it sits, and every printed number is rotated to the blade under it, so the numbers slide past the mouth as the blade comes out and turn as the blade bends.

Retraction is a spring with a hard stop, not an ease. The blade accelerates home, hits the stop, rebounds at a third of its speed, and the case kicks and the blade rings on a second, much faster spring that dies out in a couple of hundred milliseconds.

Built with React Native Skia and Gesture Handler. All geometry, motion and colour live in `tapeMath.ts`, a plain TypeScript module with no React or Skia in it. The scene is a flat list of draw marks (rounded rects, circles, paths, linear and radial fills, optional per-mark rotate-scale transform), which the Skia adapter and the web preview both consume, so the two renderers cannot drift apart.

The case is a moulded yellow body in a dark rubber bumper, with a chrome belt clip, a printed label plate, a brass centre screw, a steel mouth with the blade slot through it, and the thumb lock on the face, which slides down when it bites. The blade is steel with a lit edge and a shaded edge, 20 mm ticks with longer ones every 50 and 100, and printed centimetres every 200 mm, drawn as strokes so there are no fonts, images or outside assets anywhere.

```tsx
<TapeMeasure />
```

Everything is a prop:

```tsx
<TapeMeasure size={280} defaultMm={1200} />
```

`size` (scene width in points), `paused`, `defaultMm` (start with the blade out), `reducedMotion`, `style`. Reduced motion slows the springs rather than cutting them, so the blade still runs home and still stops hard.

The scene is 320 by 440 points and keeps its proportions.

Honest limits: the blade leans in one plane only, so it never twists or falls sideways; the lock is a tap, not a drag of the thumb slide; and dragging the hook sets the blade length from the straight-line distance to the mouth, so the blade reads very slightly short when it is bent right over. The web preview draws the same marks in Canvas 2D; the native component draws them in Skia.

Copy `TapeMeasure.tsx` and `tapeMath.ts` together and keep the LICENSE.
