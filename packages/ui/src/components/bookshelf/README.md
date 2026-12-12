A shelf of nine cloth-bound books. Pull the navy volume towards you and it slides out of the row; once it clears its own depth, gravity takes over, the book falls over on the bottom edge of its spine, and the cover swings open on its hinge. The books either side lean into the gap it leaves and close it up again when the book goes back.

The pull is a critically damped spring, so the book follows the finger and stops without ringing. The fall is a pendulum about the bottom edge of the spine, driven by `FALL_K * sin(gamma)` and stopped at square by the shelf. The cover is a second pendulum hanging off the hinge: its torque is `COVER_K * sin(gamma) * cos(phi)`, so while the book is still upright the hinge is vertical and the cover cannot fall open, which is what a real book does, and the cover only starts to swing once the book has tilted past about seven degrees. It stops a little past square. Only the two books adjacent to the gap move, on soft critically damped springs whose target is half the pulled book's width scaled by how far it has cleared, so the row opens because the book's own volume has left it, not on a timer.

```tsx
<Bookshelf />
```

Props: `size` (scene width in points), `paused`, `showControls`, `reducedMotion`, `style`. Reduced motion runs the clock at six tenths speed.

The picture is a perspective projection of the solved geometry into a draw list that Skia paints. Cloth spines carry a woven grain and a shading gradient; the foil type is drawn in Crimson Text over the cloth, and it is the same type you see on a spine at rest and on the fallen book. Page blocks show their paper edges, the cover hangs off a real hinge line, the pulled book throws a contact shadow onto the shelf and onto its neighbours, and the stage is a pale paper wall with a lit shelf rather than a dark one.

Honest limits: the cover and the boards are rigid plates, so there is no page fan, no curling page edges and no spine crease; the cloth weave and the foil are drawn gradients and grain, not a texture or a lighting model, so the foil does not specularly catch a moving light; the book does not slide or tumble off the shelf, and the plank is drawn shallower than the fallen book is tall, so the book comes to rest with its fore-edge just past the lip, because a deeper plank would need the camera pulled back and that shrinks the row in the card; only one book moves at a time and books do not push each other along the shelf; and the React Native render is unverified on a physical device.

The spine type needs the three Crimson Text files in `fonts/` (SIL OFL, licence alongside them). Copy `Bookshelf.tsx`, `shelfMath.ts` and the `fonts/` directory together and keep the LICENSE.
