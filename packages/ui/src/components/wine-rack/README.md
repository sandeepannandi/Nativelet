A wooden cellar rack of three stepped treads, a shaped scoop cut into each, and a bottle lying in every scoop with its axis across the rack. Drag a bottle down and it rolls out of its cradle, turns until its printed label faces you and comes to rest against the rail; push it back and it settles into the notch. Hover a bottle and it lifts a little off its rest.

Every bottle is live and no bottle is special-cased: the tests pull all three.

```tsx
<WineRack />
```

Props: `size` (scene width in points), `paused`, `showControls`, `reducedMotion`, `style`. Reduced motion runs the clock at six tenths speed.

The bottle is a real rolling cylinder on the cradle's own surface. The surface is a scoop cut to the bottle's radius, the tread it sits on, and the rail at the tread's edge; the bottle's centre follows the offset of that surface by its radius, with every convex corner rounded by the arc the centre really follows, so it rides up the scoop, over its lip and down onto the tread instead of sliding across it. The turn is the contact distance over the radius, which is why the label comes round exactly as far as the bottle travels: bottles are laid label away from the front, and the roll turns the label up to face you.

Nothing is keyframed. The dynamics are a rolling cylinder rather than a spring: `1.5 v dv/ds = -g dH/ds` less rolling resistance and drag. The tread tips forward, so a bottle let go past the lip rolls to the rail and stays there, and the scoop is snug, so a bottle let go inside it is captured by the notch instead of being left rocking on the arc. That is what keeps it from hunting.

The neck rests in a wooden saddle. Its front shoulder is cut down so the neck rides out over it as the bottle is drawn forward; the tests measure the gap between the neck and the cut-out at every point of the travel, and that the cut-out adds clearance over the same travel without it. A real neck is a third of the body's width, so it would clear the square corner on its own; the cut-out is what turns that hairline into a margin.

The picture is a perspective projection of the solved geometry into a draw list that Skia paints: three treads between two cheeks on a plinth, the scoops shaded by their own curvature, wood grain running along each board, dark glass over wine - near-black through the middle, green only where the wall turns edge-on - with a specular band that follows the lamp, condensation beads with their own highlights, and a grower's label on laid paper: a crest, the producer, a hairline frame, the appellation, the vintage and the controlled-appellation line, all of which catch the light as the bottle turns. The bottles are proportioned as a Bordeaux: a 75mm body, a 35mm shoulder and a 75mm neck on a 300mm length, with a foil capsule and the cork's end inside the lip. The stage is a pale bench with the rack's shadow on it, not a dark card.

Honest limits: three bottles, one per tread, and they do not collide with each other; the glass is a lit cylinder strip rather than a refraction solve, so what is seen through it is not bent; the label is printed on the surface rather than a sheet of paper with a lifted edge and its own cast shadow; condensation is beads on the outside of the glass only; the treads, scoops and saddles are rigid; and the React Native render is unverified on a physical device.

Copy `WineRack.tsx`, `rackMath.ts` and the `fonts/` directory together and keep the LICENSE. The type needs the three Crimson Text files in `fonts/` (SIL OFL, licence alongside them).
