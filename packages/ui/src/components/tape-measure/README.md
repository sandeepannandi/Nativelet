A yellow pocket tape measure. Pull the hook and the blade comes out after your finger: pull it up and it stands straight up out of the case, pull it left and it points left, and once your finger is closer than the blade is long the spare length has to go somewhere, so the blade bows into an arc that still ends at your finger. Tap the case to slide the thumb lock and it holds the shape you left it in. Tap again and the blade runs home, slams into the stop and rattles.

The blade is a strip of spring steel, not a rope, and that is the whole model. Its straight-line reach to the hook and its length out are the only two things the shape needs: a taut blade is the straight line to your finger, and a slack one is the arc whose chord is the reach and whose length is the blade out, which fixes the total heading change. The centre line is walked out from the mouth at that curvature, and every graduation, every printed centimetre and the hook ride the walk, so the print stays perpendicular to the metal and turns with it as the blade bends. Dragging anywhere along the blade works, not just the hook.

Retraction is a spring with a hard stop, not an ease. The blade accelerates home, hits the stop, rebounds at a third of its speed, and the case kicks and the blade rings on a second, much faster spring that dies out in a couple of hundred milliseconds.

Built with React Native Skia and Gesture Handler. All geometry, motion and colour live in `tapeMath.ts`, a plain TypeScript module with no React or Skia in it. The scene is a flat list of draw marks (rounded rects, circles, paths, linear and radial fills, optional per-mark rotate-scale transform), which the Skia adapter and the web preview both consume, so the two renderers cannot drift apart.

The case is built in depth: a dark side wall under a lifted front face, a rubber bumper with a lit bevel, a moulded yellow face with a specular sweep, a printed label plate that casts its own small shadow, a brass screw in a recess, a steel mouth with the blade slot through it, and the thumb lock on the face, which drops when it bites. The blade is steel with bands that follow the bend (a lit edge, a hot line, a shaded edge), a soft shadow on the paper, 20 mm ticks with longer ones every 50 and 100, and printed centimetres every 200 mm, drawn as strokes so there are no fonts, images or outside assets anywhere.

```tsx
<TapeMeasure />
```

Everything is a prop:

```tsx
<TapeMeasure size={280} defaultMm={1200} />
```

`size` (scene width in points), `paused`, `defaultMm` (start with the blade out and locked), `reducedMotion`, `style`. Reduced motion slows the springs rather than cutting them, so the blade still runs home and still stops hard.

The scene is 320 by 440 points and keeps its proportions.

Honest limits: the blade bends in one plane, so it always bows to the same side of the line to your finger and never twists or rolls; the hook cannot be dragged past the edge of the card, so a long blade dragged sideways stops at the frame instead of leaving it; the lock is a tap rather than a drag of the thumb slide; and the shading is drawn light rather than a 3D render, so the case has depth but no perspective. The web preview draws the same marks in Canvas 2D; the native component draws them in Skia.

Copy `TapeMeasure.tsx` and `tapeMath.ts` together and keep the LICENSE.
