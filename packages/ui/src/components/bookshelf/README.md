A shelf of nine books in their own printed jackets. Every book is live: hover a spine and that book leans out of the row, the way a book tips forward when you hook its top edge. Press it and drag and it slides out on a damped spring that follows the finger; the two books either side lean into the gap it leaves, by half its thickness scaled to how far it has cleared. Once a book is clear of the row it turns about its own vertical axis and presents its front cover, and it stays out until you push it back. Sideways drag turns it yourself while you hold it, so the cover is under your hand rather than on a timer.

Nothing is keyframed. Hover, pull, turn and the neighbours are damped springs, and the drag drives the pull and the turn directly. There is one book model and one set of springs; no book is special-cased, and the tests drive every one of the nine.

```tsx
<Bookshelf />
```

Props: `size` (scene width in points), `paused`, `showControls`, `reducedMotion`, `style`. Reduced motion runs the clock at six tenths speed.

The picture is a perspective projection of the solved geometry into a draw list that Skia paints. Each book is a box with its own proportions, so a thick book is thick and a slim one is slim; the front cover is a board the width of the book, and the spine is the narrow edge you see in the row. A presented book shows the jacket its edition actually prints: the cover art is mapped onto the front board as a picture, cropped to that book's own proportions rather than stretched, and it is never mirrored or set upside down however the book is turned. Foil type is set along the spine's own axis and centred across its width, in cloth sampled from that same jacket, so the row and the cover read as one binding. Page blocks show their paper edges at the head and the fore-edge, and contact shadows fall from each book onto the plank and stay inside it. The stage is a pale paper wall with a lit shelf, not a dark one.

## The covers

Nine files in `covers/`, one per book, named for the book's id. Each is the cover art from that title's Standard Ebooks edition, cropped to the proportions of the book it sits on and re-encoded at 900 points tall.

Standard Ebooks dedicates the material it produces, cover designs included, to the public domain: "Content produced by or for Standard Ebooks L3C is dedicated to the public domain via the CC0 1.0 Universal Public Domain Dedication." See <https://creativecommons.org/publicdomain/zero/1.0/> and the notice in the footer of any Standard Ebooks page, for example <https://standardebooks.org/ebooks/george-eliot/middlemarch>.

| Book | Source |
| --- | --- |
| Walden | <https://standardebooks.org/ebooks/henry-david-thoreau/walden/downloads/cover.jpg> |
| Meditations | <https://standardebooks.org/ebooks/marcus-aurelius/meditations/george-long/downloads/cover.jpg> |
| The Art of War | <https://standardebooks.org/ebooks/sun-tzu/the-art-of-war/lionel-giles/downloads/cover.jpg> |
| Middlemarch | <https://standardebooks.org/ebooks/george-eliot/middlemarch/downloads/cover.jpg> |
| Moby-Dick | <https://standardebooks.org/ebooks/herman-melville/moby-dick/downloads/cover.jpg> |
| Frankenstein | <https://standardebooks.org/ebooks/mary-shelley/frankenstein/downloads/cover.jpg> |
| The Prince | <https://standardebooks.org/ebooks/niccolo-machiavelli/the-prince/w-k-marriott/downloads/cover.jpg> |
| The Odyssey | <https://standardebooks.org/ebooks/homer/the-odyssey/william-cullen-bryant/downloads/cover.jpg> |
| Essays | <https://standardebooks.org/ebooks/ralph-waldo-emerson/essays/downloads/cover.jpg> |

All nine are CC0 1.0. The paintings underneath them are long out of copyright. No cover here is a scan of a modern edition.

The spine colour for each book is measured from its own jacket: the most common colour of the art above the title plate, so the spine is the binding's colour and not a designer's guess.

Honest limits: the boards are rigid, so there is no page fan, no curled page edges and no spine crease; the jacket is a flat picture on the board, so it carries no cloth grain, foil relief or printed sheen of its own, and the spine is set in type rather than reproducing a printed spine, because these editions print a front cover only; type is fitted with a per-character width estimate rather than real font metrics, so a very long title on a very narrow spine would set smaller than it needs to; books do not collide with each other or slide along the shelf, and only the two neighbours of an open gap move; and the React Native render is unverified on a physical device.

The type needs the three Crimson Text files in `fonts/` (SIL OFL, licence alongside them). Copy `Bookshelf.tsx`, `shelfMath.ts`, the `fonts/` directory and the `covers/` directory together and keep the LICENSE.
