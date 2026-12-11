# Anamorphic Mirror

An original React Native component. Copy `AnamorphicMirror.tsx` and `mirrorMath.ts` together and keep `LICENSE`.

A printed sheet lies flat on a table and a mirrored cylinder stands on it. The sheet is not a picture: it is the **preimage** of a picture under that cylinder's reflection. Seen flat it is an unreadable smear. Slide the cylinder onto the marked spot and the smear resolves into a monogram in a ring; slide it away and the picture shears apart, because the paper does not change and the reflection does.

Nothing here is a painted gradient. The smear, the picture in the mirror, and the way the picture falls apart are one reflection map solved against the cylinder's surface, with the eye, the cylinder and the paper in the same scene.

## How it works

The scene is a pinhole camera with its eye at `EYE`, a vertical cylinder of radius `CYL_R` and height `CYL_H`, and the table plane `y = 0`.

For a point of the picture at picture coordinate `(u, v)`:

1. `(u, v)` picks a point `Q` on the cylinder's front surface: the azimuth is `asin(u · sin 52°)`, the height runs over the band the paper can reflect into.
2. The eye-to-`Q` ray is reflected about the cylinder's normal `N = (sin θ, 0, cos θ)`, which is horizontal, so the reflected ray keeps the incident elevation and travels down to the table.
3. Where that ray meets `y = 0` is where the picture point has to be printed.

The print is that map applied to the picture's shapes, which is why it looks like a smear. The mirror is rendered the other way round: for every screen pixel, the ray is cast into the cylinder, reflected, and followed to the paper, where the baked print is sampled. On the mark, the sampled print is exactly the picture; off the mark, the same paper is sampled at the wrong places, so the picture breaks.

Shading is chrome: a Fresnel term (`0.58` at normal incidence, rising at grazing), the print where the reflected ray lands on it, and the studio where it does not — a backdrop, a table, a softbox and an overhead panel. The bright band down the cylinder in the reference render is the softbox, not a painted highlight.

## Interaction

- Drag the cylinder to slide it over the sheet. It follows on a critically damped spring, so it starts and stops without overshoot, and a soft `tanh` limit keeps it on the paper instead of hitting a wall.
- Near the marked spot the resting place eases toward the mark, so the picture resolves without clicking into place. Let go far from the mark and the cylinder stays where you left it, the way a real one would.
- Reset puts it back on the mark.

## What the tests check

`mirrorMath.test.mjs` asserts the illusion rather than the pixels:

- every mapped point obeys the reflection law: the reflected ray lands exactly where the map says, the angle of incidence equals the angle of reflection, and the ray travels down to the table;
- the print stays on the sheet, clear of the cylinder;
- the map does not fold: no quad of the picture turns inside out, so no two parts of the print land on the same spot;
- the baked print reproduces the picture through the reflection, sampled away from edges (worst channel error under 26 of 255);
- the picture is **legible on the mark** (over 90% of mirror pixels show the colour the picture has there) and **measurably broken** when the cylinder moves: a nudge of 10 points drops it by more than 25 points, 22 points drops it under half, 40 points leaves under a quarter;
- the picture reads the same way round in the mirror and its monogram strokes are wider than 4 points at card size;
- the smear on the paper is stretched (aspect over 2:1) and does not move;
- the slide is deterministic, bounded per frame, does not jitter, settles where it is let go, and eases home near the mark.

## Honest limits

- The cylinder is an ideal circular cylinder with a perfect mirror surface: no dust, scratches, waviness or edge bevels, and the cap is drawn rather than ray traced.
- The print is a raster bake (256 × 256 over the sheet) that the mirror samples, so edges soften slightly in the reflection, and the paper itself is drawn as flat vector shapes.
- The studio is a few analytic lights rather than an environment map, so the reflection in the cylinder is the print, the softbox, the overhead panel and the horizon, not a photographed room.
- The picture is a designed monogram, not an image you can swap in: `mmArtAt` and `mmArtShapes` define it, and any new picture has to be given both an analytic fill and its outline.
- Physical-device frame rate is unverified. The mirror is re-rendered only when the cylinder moves; a full frame is about 17,000 ray casts.

## Accessibility

The card is an image with a label describing the illusion and the drag. `reducedMotion` (or the system setting) slows the slide. The reset button is a real button with a label.
