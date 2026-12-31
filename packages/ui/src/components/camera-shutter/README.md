# Camera Shutter

A viewfinder looking out of a window at dusk: a plant in the near corner, a mug on the sill, the frame of the window and the lights of the street beyond. Tap anywhere and the lens focuses there. Press the shutter button and five iris blades sweep in from outside the frame, meet for a single frame and open again, and the frame that was up when they met goes into the film strip.

Nothing here is a blur slider.

```
blur(z) = k * |1 / focus - 1 / z|            the circle of confusion of a thin lens
blade i  = disc ∩ { n_i · x >= d } ∩ { n_(i-1) · x >= d }    d = 360 * open
```

- **The defocus is the lens's own.** Blur is proportional to the dioptre error, so the mug and a leaf the same distance from the plane of focus are equally soft, and racking from the mug to the street swings both through sharp and soft on the way. Nothing is switched between "sharp" and "blurry".
- **The bokeh is the aperture.** Background highlights are drawn as five-sided pentagons whose size grows with the defocus, because that is what the iris does to a point of light. The same five sides appear when the blades close.
- **The blades tile the frame.** Each blade is the disc cut by its own straight edge and by the edge of the blade that runs under it, so five of them cover everything outside the aperture and the hole they leave is a pentagon. Wide open the edges sit outside the frame and nothing is seen; closed, the five meet at the centre.
- **The snap is three phases, not an animation.** The blades close in 42 ms with a slight overshoot so the edges overlap, hold for 11 ms, and pull away in 58 ms. The frame is taken the instant they meet, at the plane of focus the lens had at that moment. A press during the snap is ignored.
- **The hunt is a damped ring about the target.** Tap and the lens leaves where it was, crosses the target, comes back and settles, and the box goes green when it locks. Reduce Motion locks at once.
- **The chrome is not behind the lens.** The box, the counter, the strip and the button stay sharp while the picture goes soft, and they stay on top of the blades.

Props: `size`, `onCapture` (the frame, with its plane of focus), `onFeedback` (`lock` for the autofocus, `shutter` for the button, for haptics), `paused`, `reducedMotion`, `style`. The card is one accessible element with a label, a value that names the focus and the count, and an action that takes a frame.

Seventeen unit tests cover the blades tiling the frame and retracting out of it, the aperture closing to nothing, the thin-lens blur, the hunt overshooting and locking, the close-hold-open timing, one frame per press, the strip keeping the newest, slow motion, the hit tests, the scene, determinism and the description.

What is not verified: the React Native render has not been run on a device or an emulator. The web preview shares this same maths and draws it with Canvas 2D, including the per-object blur.

The component needs the two Geist faces in `fonts/` beside it (`Geist-Regular.ttf`, `Geist-SemiBold.ttf`); the site's copy of them is the same typeface.
