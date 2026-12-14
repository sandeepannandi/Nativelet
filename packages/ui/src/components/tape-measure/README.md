A yellow pocket tape measure. Pull the hook and the blade comes out after your finger: pull it up and it stands straight up out of the case, pull it left and it points left, and once your finger is closer than the blade is long the spare length has to go somewhere, so the blade bows into an arc that still ends at your finger. Slide the thumb lock on the case down to hold the shape you left it in, and slide it back up to let the blade run home, slam into the stop and rattle.

The blade is a strip of spring steel, not a rope, and that is the whole model. Its straight-line reach to the hook and its length out are the only two things the shape needs: a taut blade is the straight line to your finger, and a slack one is the arc whose chord is the reach and whose length is the blade out, which fixes the total heading change. The centre line is walked out from the mouth at that curvature.

The steel is drawn as short quads down the blade, each one filled from a lit edge to a shaded edge, and the strip rolls about its own length as it curls the way a real tape does: the roll is zero while it is taut and grows with the bend, so the sheen travels along the blade, the ribbon narrows and swings as it turns, and the print stays square to the metal. Light comes from above and in front of the paper, so the face of the strip catches it and the two edges fall away from it.

The case leans against the pull while you drag, tipping a few degrees on a spring about its own centre, and settles back upright when you let go. It is built in depth: a dark side wall under a lifted front face, a rubber bumper with a lit bevel, a moulded yellow face with a specular sweep, a printed label plate that casts its own small shadow, a brass screw in a recess, a steel mouth with the blade slot through it, and the thumb lock, which is a real slider you drag rather than a tap.

Retraction is a spring with a hard stop, not an ease. The blade accelerates home, hits the stop, rebounds at a third of its speed, and the case kicks and the blade rings on a second, much faster spring that dies out in a couple of hundred milliseconds.

Built with React Native Skia and Gesture Handler. All geometry, motion and colour live in `tapeMath.ts`, a plain TypeScript module with no React or Skia in it. The scene is a flat list of draw marks (rounded rects, circles, paths, linear and radial fills, optional per-mark transform with its own pivot), which the Skia adapter and the web preview both consume, so the two renderers cannot drift apart.

```tsx
<TapeMeasure />
```

Everything is a prop:

```tsx
<TapeMeasure size={280} defaultMm={1200} />
```

`size` (scene width in points), `paused`, `defaultMm` (start with the blade out and locked), `reducedMotion`, `style`. Reduced motion slows the springs rather than cutting them, so the blade still runs home and still stops hard.

The scene is 320 by 440 points and keeps its proportions.

Honest limits: the shading is a 2D projection of a lit strip, not a renderer, so the roll reads from the silhouette and the shading but there is no true perspective on the blade; the case leans and has depth but is drawn front-on, with no vanishing point; the blade bends in one plane, so it always bows to the same side of the line to your finger and never twists sideways; the hook cannot be dragged past the edge of the card; and physical-device frame rate and feel are unverified. The web preview draws the same marks in Canvas 2D; the native component draws them in Skia.

Copy `TapeMeasure.tsx` and `tapeMath.ts` together and keep the LICENSE.
