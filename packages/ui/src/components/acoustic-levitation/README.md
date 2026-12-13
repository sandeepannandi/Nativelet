An ultrasonic levitator: a brass transducer faces a polished reflector across a gap of air, and six small beads hang in rows between them, held up by sound. Drag up or down to move the reflector and the cavity goes in and out of tune: off resonance the field collapses and the heavy beads drop onto the transducer face, back on resonance they lift off it again. The frequency button steps through three tones, and the rows move closer together as the tone rises because the nodes of a standing wave sit half a wavelength apart.

The beads are not placed. Each one feels the Gor'kov radiation force from the standing pressure wave, its own weight and the drag of the air, and settles wherever those balance: a pressure node, a little below it by an amount set by how heavy it is. Steel needs a peak force of about three times its weight to hang, glass about nine, foam about seven hundred, so as the cavity detunes the steel row falls first, then the glass, and the foam keeps hanging while the others are already lying on the plate.

Built with React Native Skia and Gesture Handler. All motion lives in `levitationMath.ts`, a plain TypeScript module stepped at a fixed 12 kHz: the cavity carries a standing pressure wave `p = P0 sin(k(y - y0)) cos(wt)`, each bead's Gor'kov potential is `U = V[f1<p^2>/(2 rho0 c^2) - (3/2) f2 rho0 <v^2>]` with `f1 = 1 - rho0 c^2/(rho cp^2)` and `f2 = 2(rho - rho0)/(2 rho + rho0)`, and the force is minus its gradient, which reduces to a single sine term with the node spacing set by the wavelength. Beads integrate gravity, that force and Stokes drag (with a streaming multiplier) semi-implicitly, and bounce off the transducer face and the reflector.

The cavity has to be on a quarter-wave resonance to build up pressure, so the drive amplitude follows a Lorentzian in the cavity length with `Q = 8`; the plate snaps to the nearest resonance that fits its travel, and dragging it away by an eighth of a wavelength halves the field and drops the steel. Every run is deterministic for a given seed.

```tsx
<AcousticLevitation />
```

Everything is a prop:

```tsx
<AcousticLevitation size={280} paused showControls={false} />
```

Other props: `size` (scene width in points), `paused`, `showControls`, `reducedMotion`, `style`.
Reduced motion halves the clock rate.

Measured in the tests: the nodes are half a wavelength apart and doubling the frequency halves that spacing; at resonance every bead hangs on a node row with a peak force above its weight; the trap ratio falls as the square of the drive amplitude; steel drops out of the trap before glass and glass before foam as the cavity detunes; tuning back to resonance lifts the fallen beads off the plate within a second and a half; beads never pass the plate or the reflector; the same seed and steps give the same picture.

Honest limits: the beads are solved as independent vertical columns, so they do not collide with each other and cannot move sideways, which is why the lateral trapping that a real levitator shows is not modelled. In air every solid bead is trapped at a pressure node, so the material changes whether a bead can be held and how soon it falls, not where it sits; trapping at pressure antinodes needs a particle lighter than the gas, which this scene does not have. The node sits a small fraction of a wavelength below the metal face as a boundary-layer term, which is what lets a fallen bead lift off the plate again. Off resonance the model keeps the node pattern and scales the amplitude down instead of solving the full cavity field, so the phase shift of the real cavity is missing. The drag is Stokes drag with a constant streaming multiplier rather than a solved acoustic streaming field. The native renderer is not phone-tested.

Copy `AcousticLevitation.tsx` and `levitationMath.ts` together and keep the LICENSE.
