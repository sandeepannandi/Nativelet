# Vernier Caliper

A stainless vernier caliper on a bench: a millimetre scale along the beam, a slider carrying a fifty-division vernier, a knurled thumb roller on a screw, a lock screw and a mechanical counter.

Open the jaws and the counter follows. The vernier reads to 0.02 mm, which is what fifty divisions over 49 mm give you: each division is 0.98 mm, so the one that lines up with a main-scale line tells you the hundredth.

## The mechanism is a mechanism

- **The thumb roller is a screw.** One turn of the roller moves the slide 12 mm, so the slide travels about a quarter of your finger and the knurling turns under your thumb. That ratio is the point of a thumb roller: it is how you land the last hundredth instead of overshooting it.
- **The slider is a mass on a beam.** Gripped directly it follows your hand one to one. Let go and Coulomb friction stops it dead in a few millimetres, the way a slide stops, rather than gliding to a halt.
- **The jaws are steel.** Drive them shut and they meet and stay met, with a jolt through the instrument, not a soft clamp.
- **The lock screw clamps the slide to the beam.** Locked, nothing moves the slide and the counter keeps its reading.
- **A vernier caliper carries a zero error.** Wear puts the vernier's zero a few hundredths off the jaw face, so a shut instrument reads a little over zero. The slotted screw on the slider's plate zeros it at any opening: whatever the jaws are open to becomes 0.00, and the correction holds for every later reading.

## The reading

    reading = opening + zero error
    vernier division i sits at reading + 0.98 i mm
    the division nearest a whole millimetre is the one you read

The counter shows the same number the scale does, to two decimals. The vernier's zero is drawn at the reading and the moving jaw at the opening, so with a zero error the two differ by a few hundredths of a millimetre of beam, which is exactly the error you are correcting.

## Use it

```tsx
import { Caliper } from './Caliper';

<Caliper />                       // free-standing: drag it and read it
<Caliper value={12.34} />         // controlled: the app owns the opening
<Caliper zeroError={0} onChange={(mm) => setGap(mm)} onLockChange={setLocked} />
```

| Prop | What it does |
| --- | --- |
| `size` | Width in points. It keeps its proportions, up to 400. |
| `paused` | Stops the clock; the slide holds where it is. |
| `value` | Opening in millimetres when the app owns it. |
| `zeroError` | What the instrument reads with the jaws shut. Default 0.04 mm. |
| `onChange` | Called with the opening in millimetres as the slide moves. |
| `onLockChange` | Called when the lock screw is tapped. |
| `reducedMotion` | Accepted for parity with the rest of the library; this component has no decorative animation to remove. |

Export it with `Caliper.tsx`, `caliperMath.ts` and `LICENSE`. `caliperMath.ts` is plain arithmetic: no React, no Skia, so the same state drives the Skia renderer and the web preview frame for frame.

## Honest limits

- The instrument is drawn, not rendered in 3D: a flat elevation with gradients, chamfers and cast shadows rather than a lit mesh. There is no perspective, and the bench is not reflected in the steel.
- The scale is 0 to 75 mm on a 400-unit stage, so the fifty vernier divisions sit 2.5 units apart. At phone width they read as a fine comb, which is what a real vernier looks like from a foot away; the counter is there to be read.
- The depth rod's travel is capped at the few millimetres that fit past the end of the beam, because a rod that ran the full 75 mm would leave the frame.
- The slide is one degree of freedom with Coulomb friction and a screw-coupled roller. There is no stiction, no beam flex and no thermal expansion.
- The counter's wheels roll on the value; a real counter's higher wheels only turn as the lower one passes nine.
- `cpCoincide` reports the division nearest a main-scale line, so a reading between divisions is reported as the nearest hundredth rather than as an interpolation.
- The React Native render is covered by unit tests on the mechanism and by the web preview; it has not been run on a physical phone.
