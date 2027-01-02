# Camera Aperture

A lens barrel seen head on: nine iris blades lying over each other in a pinwheel, a ring you can drag, and the light that gets through the hole.

## The hole is solved, not drawn

The hole is the region every plate leaves uncovered. Each plate's straight leading edge is one side of it, so the hole is the intersection of nine half planes, one per plate, each at the distance the ring asks for. `apHolePolygon` returns that intersection's corners and `apHoleRadius` its inradius, and the plates are built from the same numbers, so the edges stay straight the whole way in and the hole can never disagree with them.

The radius falls with the f-number, which is what a real lens does: f/1.4 to f/22 is eight stops, the radius falls to a sixteenth, and the light through falls with its square, 256 to one.

## The plates

Each plate is the hole's side carried straight out to the rim, an arc round the rim past its own sector so it lies over its neighbour, and a trailing edge that comes back along the circle the hole's corners sit on, so a plate can never reach into the hole. They are drawn in order, and the first one is drawn again last, which closes the pinwheel and hides the last plate's trailing edge under the first. Each carries a gradient across its face, a sheen along it, a dark line where its edge lies over the plate below and a hairline of light on the edge itself.

## The ring

A machined chamfer with ninety-six knurl cuts, the engraved stops and an index mark that turns with the ring. Drag round it and the ring turns with your finger; the detent nearest the finger is where it wants to be, and a spring carries it there with a little overshoot. Arrow keys nudge one stop, Home and End go to the ends, and the whole ring is an adjustable control for a screen reader.

## The sound

Made, not loaded, so there are no assets: a band of filtered noise follows the blades' speed through a bandpass that opens as they move faster, and every detent plays a short click, a noise burst through a highpass with a small triangle ping under it. The web preview does this with Web Audio. The core has no audio dependency; on the phone `onFeedback` fires `slide` and `click` so the app can run its own sound and expo-haptics.

```tsx
<CameraAperture
  size={360}
  onStop={(f) => console.log(f)}
  onFeedback={(kind) => Haptics.selectionAsync()}
/>
```

Props: `size`, `onFeedback(kind)`, `onStop(f)`, `reducedMotion`, `style`.

```
node --test packages/ui/src/components/camera-aperture/apertureMath.test.mjs
```

## What was checked, and what was not

Fifteen unit tests: the f-number law across all nine stops, the hole's polygon with every side at exactly the hole radius, nine distinct plates, the drag and its clamps at both ends, one click per detent and none at rest, the spring's overshoot and its settling dead on the detent, reduced motion, reset, the scene carrying the plates, the hole and the readout, and a long run staying finite and inside the range.

The web preview was looked at in a browser wide open, at f/5.6 and stopped down, and the light through the hole closes with it.

Honest limits: the hole is a polygon, so it is nine straight edges and not the round hole a very wide aperture really gives; the plates are flat and lit by gradients rather than a reflection solve; there is no glass, no lens element and no depth of field; the sound is synthesised in the web preview only; and the React Native render has not been run on a device.
