A shelf of nine cloth-bound books. Every book is live: hover a spine and that book leans out of the row, the way a book tips forward when you hook its top edge. Press it and drag and it slides out on a damped spring that follows the finger; the two books either side lean into the gap it leaves, by half its thickness scaled to how far it has cleared. Once a book is clear of the row it turns about its own vertical axis and presents its front cover, and it stays out until you push it back. Sideways drag turns it yourself while you hold it, so the cover is under your hand rather than on a timer.

Nothing is keyframed. Hover, pull, turn and the neighbours are damped springs, and the drag drives the pull and the turn directly. There is one book model and one set of springs; no book is special-cased, and the tests drive every one of the nine.

```tsx
<Bookshelf />
```

Props: `size` (scene width in points), `paused`, `showControls`, `reducedMotion`, `style`. Reduced motion runs the clock at six tenths speed.

The picture is a perspective projection of the solved geometry into a draw list that Skia paints. Each book is a box with its own proportions, so a thick book is thick and a slim one is slim; the front cover is a board the width of the book, and the spine is the narrow edge you see in the row. Cloth spines carry a woven grain and a shading gradient, foil type is set along the spine's own axis and centred across its width, page blocks show their paper edges at the head and the fore-edge, and a presented book shows a printed jacket: cloth ground, foil frame, title, author and that book's own device. Contact shadows fall from each book onto the plank and stay inside it. The stage is a pale paper wall with a lit shelf, not a dark one.

Honest limits: the boards and the cover are rigid, so there is no page fan, no curled page edges and no spine crease; the cloth weave, the foil and the jacket are drawn gradients and grain rather than a texture or a lighting model, so the foil does not specularly catch a moving light; type is fitted with a per-character width estimate rather than real font metrics, so a very long title on a very narrow spine would set smaller than it needs to; books do not collide with each other or slide along the shelf, and only the two neighbours of an open gap move; and the React Native render is unverified on a physical device.

The type needs the three Crimson Text files in `fonts/` (SIL OFL, licence alongside them). Copy `Bookshelf.tsx`, `shelfMath.ts` and the `fonts/` directory together and keep the LICENSE.
