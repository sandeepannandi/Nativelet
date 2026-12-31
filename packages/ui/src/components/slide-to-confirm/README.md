# Slide to Confirm

A payment card with a machined track and a knob in a well at its left end. Drag the knob and it follows your finger on a damped spring rather than an offset. A magnet sits in the socket at the right end: inside its field the knob creeps ahead of your finger, leans toward the socket and, when the field is strong enough, leaves your hand and clicks in by itself. Release outside the field and the knob springs back and the track takes the hit. Once it seats, the confirm fill sweeps across the track, the grip turns into a check and a ring pulses out. Tap to reset.

Nothing here is a tween between two poses.

```
x'' = -k (x - finger) - c x' + M / max(8, d)^2,   d = latch - x
M = 3.0e6, capture radius 66 pt, hold 46 pt
track'' = -150 track - 10 track'   after an impact
```

- **The knob is a spring, not an offset.** It lags a fast drag, keeps up with a slow one, settles when you stop, and comes back with an overshoot that the track absorbs.
- **The magnet is a force.** Its pull is one over distance squared, so it is a gentle tug at the edge of the field and violent near the socket. Inside about 30 points of the socket it beats your finger's hold and takes the knob in on its own, with the finger still down.
- **The socket is a detent.** The knob crosses it, bounces off the seat once, rings the track, and only then confirms. The confirm count can only go up once per seating.
- **The field is drawn from the field.** Three curves from the knob to the socket carry filings that stream toward the magnet, faster the stronger the pull, and the knob carries a charge ring showing how much of the field is on it.
- **Reduce Motion** keeps every state and drops the bounce.

Props: `size`, `onConfirm`, `onReset`, `onFeedback` (`catch` when the magnet takes the knob, `confirm` when it seats, for haptics), `paused`, `reducedMotion`, `style`. The card is one accessible element with a label, a value that speaks the state, and an activate action that confirms or resets.

Twenty-two unit tests cover the rest position, a press that misses the knob, the lag, both ends of the track, the field's shape, the magnet's falloff, the knob running ahead of the finger inside the field, a held finger being carried in, the release inside and outside the hold, the spring back and the track's ring, the confirm counting once, the fill and the reset, the seat shrink, Reduce Motion, accessibility activation, dragging back out of the field, the scene's knob and label, determinism, the description and the progress.

What is not verified: the React Native render has not been run on a device or an emulator. The web preview shares this same maths and draws it with Canvas 2D.

The component needs the two Geist faces in `fonts/` beside it (`Geist-Regular.ttf`, `Geist-SemiBold.ttf`); the site's copy of them is the same typeface.
