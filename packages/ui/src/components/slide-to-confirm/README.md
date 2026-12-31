# Slide to Confirm

A payment card in a neutral interface palette: one hairline border, one quiet shadow, a muted track and a solid knob. Drag the knob and it follows your finger on a damped spring rather than an offset. A magnet sits in the socket at the right end: inside its field the knob creeps ahead of your finger and, close enough, leaves your hand and clicks in. Release outside the field and the knob springs back and the track takes the hit. Once it seats, the track fills from the socket backwards and the grip becomes a check. Tap to reset.

Nothing here is a tween between two poses.

```
x'' = -k (x - finger) - c x' + M / max(8, d)^2,   d = latch - x
M = 3.0e6, capture radius 62 pt, hold 44 pt
track'' = -150 track - 10 track'   after an impact
```

- **The knob is a spring, not an offset.** It lags a fast drag, keeps up with a slow one, settles when you stop, and comes back with an overshoot that the track absorbs.
- **The magnet is a force, and it is felt rather than drawn.** Its pull is one over distance squared, so it is a gentle tug at the edge of the field and violent near the socket; the knob's shadow deepens and trails as it is pulled, and a single hairline ring tightens around the socket. Inside about 30 points of the socket it beats your finger's hold and takes the knob in on its own, with the finger still down.
- **The socket is a detent.** The knob crosses it, bounces off the seat once, rings the track, and only then confirms. The confirm count can only go up once per seating.
- **The track tells you where you are.** A muted trail follows the knob, the label wipes away as it advances, and the confirm fill sweeps in from the socket.
- **Reduce Motion** keeps every state and drops the bounce.

Props: `size`, `onConfirm`, `onReset`, `onFeedback` (`catch` when the magnet takes the knob, `confirm` when it seats, for haptics), `paused`, `reducedMotion`, `style`. The card is one accessible element with a label, a value that speaks the state, and an activate action that confirms or resets.

Twenty-two unit tests cover the rest position, a press that misses the knob, the lag, both ends of the track, the field's shape, the magnet's falloff, the knob running ahead of the finger inside the field, a held finger being carried in, the release inside and outside the hold, the spring back and the track's ring, the confirm counting once, the fill and the reset, the seat shrink, Reduce Motion, accessibility activation, dragging back out of the field, the scene's knob and label, determinism, the description and the progress.

What is not verified: the React Native render has not been run on a device or an emulator. The web preview shares this same maths and draws it with Canvas 2D.

The component needs the two Geist faces in `fonts/` beside it (`Geist-Regular.ttf`, `Geist-SemiBold.ttf`); the site's copy of them is the same typeface.
