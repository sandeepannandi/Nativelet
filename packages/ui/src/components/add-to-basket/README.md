# Add to Basket

A shop list with a basket bar under it. Press Add on a product and its thumbnail lifts out of the row, is thrown along a curved arc into the basket, spins down to a third of its size and drops behind the rim; the basket takes the weight, squashes and rings back, and the count and the total tick over. Several taps can be in the air at once, and the list keeps scrolling underneath them.

Nothing here is a tween between two poses.

```
B(u) = (1-u)^3 P0 + 3(1-u)^2 u C1 + 3(1-u) u^2 C2 + u^3 P3,   u = t^0.86
y'' = -k y - c y'   on a fixed 1/240 s substep, one impulse per catch
```

- **The arc is solved from the row.** Every flight stores the row's thumbnail centre and the basket's mouth, and the curve is rebuilt from them each frame: the apex is held above the higher of the two ends and a sideways bow alternates by flight, so an item thrown from the top of the list rises a little and falls a long way, and one thrown from the bottom lifts over the rows in between.
- **Flights live in stage coordinates.** That is the whole reason the list can be scrolled while an item is in the air: the row moves, the item does not. Scrolling mid-flight changes nothing about where it is going.
- **Arrivals are spaced, not departures.** The last stretch of every flight converges on the same mouth, so departures are pulled forward or pushed back until each catch is at least 150 ms after the one before it. A burst of taps queues up instead of piling into one point, and four items in a burst never come within 14 points of each other.
- **The basket is a photograph with its background cut away.** It is drawn after the flights, so an item crossing the rim disappears into the opening in the picture; the spring squashes it about its foot.
- **The basket is a spring, not an animation.** Each catch adds one impulse to a damped spring; two catches in quick succession stack instead of restarting. The count badge takes the same impulse and rings longer.
- **The row shows the gap.** While an item is in the air its row draws the tile as an outline, and the picture comes back when the item lands.
- **The list is a real scroller.** Momentum with friction, rubber-band ends with a spring back, and a wheel path for the web. A drag past 8 points is a scroll, not a tap.

Props: `size`, `onAdd` (the product that was thrown), `onFeedback` (`add` for the throw, `catch` for the landing, for haptics), `paused`, `reducedMotion`, `style`. Reduce Motion counts the item without throwing it. The card is one accessible element with a label, a value that names the count and the total, and an action that adds the next product.

Twenty-three unit tests cover the layout, the hit test on the Add button and on the basket, the landing point behind the rim, the arc rising above the straight line, the shrink and the spin, one impulse per catch and the settle, stacking, the burst spacing, every tap landing, momentum and the ends, the wheel, a scroll mid-flight leaving the item on its path, Reduce Motion, the total, the money format, determinism and the scene.

What is not verified: the React Native render has not been run on a device or an emulator. The web preview shares this same maths and draws it with Canvas 2D.

Photos: the eight product photographs and the basket are from Pexels, used under the Pexels licence (free to use, no attribution required). The products are `photos/*.jpg`, cropped square at 176 points; the basket is `photos/basket.png`, a cutout with its background removed. The web preview loads the same files from `/add-to-basket/`. Ids: mug 27589853, throw 6633533, candle 11137699, notebook 7657381, glass 10482146, tote 6787035, planter 17962521, soap 6690839, basket 9695849. Swap a file to change a product; the list, the names and the prices live in `basketMath.ts`, and the basket's box and the point inside its opening that items fly to are `BA_BASKET_IMG`.

The component needs the two Geist faces in `fonts/` beside it (`Geist-Regular.ttf`, `Geist-SemiBold.ttf`); the site's copy of them is the same typeface.
