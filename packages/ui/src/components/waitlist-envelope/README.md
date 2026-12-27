# Waitlist Envelope

A waitlist email field with a paper envelope tucked into a slot behind it. Focus the field and the envelope peeks out; once the address looks real the moving metal rim turns green and the envelope lifts further; press join and the field fades, the envelope drops into its slot, the flap swings open and a letter rises out with the address on it.

It is a real field, not a picture of one: the text, the caret and the selection belong to a native `TextInput` sitting over the field's rectangle. The envelope, the flap, the letter, the button and the glow are drawn from one list of marks, so the Skia component and the web preview are the same drawing.

## Geometry

The reference's own, in a 420 x 320 field of view:

| part | size |
| --- | --- |
| envelope | 240 x 150, tilted -4 degrees, top at 64 |
| field | 48 tall, full width, top at 190, radius 10 |
| button | 120 x 32, inside the field on the right, radius 6 |
| letter | 228 x 142, inset 6, rises 72 |

## The states

```
idle -> focus -> valid -> pending -> success
          |        |
          v        v
       (blur)   (error: red rim, shake)
```

- **Lift.** The envelope sits at rest tilted -4 degrees. Focus lifts it 6, a valid address lifts it 14 and straightens it a little, a pending request lifts it 20. An error ducks it down 6 and tilts it the other way, the way paper would fall back.
- **The rim.** The field's rim is a conic sheen that turns once every 7 seconds. A valid address tints it green (`#34c759`) with a glow, a refused one tints it red (`#ff3b30`). The address check is a real one: one `@` with something on both sides, a dot in the domain, a last label of two characters or more, no spaces.
- **The send.** One chain of cause and effect, in seconds: the field fades out at 0.06 over 0.3, the envelope drops into its slot from 0.1 over 0.85 (a dip, a lift, then a settle), the flap swings open from 0.78 over 0.6 (a few degrees past open, then back, the way paper flexes on its crease), and the letter rises 72 from 1.38 with a spring. The address prints on the card 0.18 later and the line under the envelope 0.32 after that.
- **Pending.** `onSubmit` may return a promise. While it runs the button holds its width and reads "Joining…" with a spinner; a rejection turns the rim red and shakes the field instead of opening the envelope.

## Props

```tsx
<WaitlistEnvelope
  onSubmit={(email) => join(email)}
  placeholder="Enter your email"
  buttonLabel="Join waitlist"
  successTitle="You joined the waitlist."
  successDescription="We will let you know when it is your turn."
/>
```

`onSubmit(email)`, `placeholder`, `buttonLabel`, `successTitle`, `successDescription`, `fontFamily`, `autoFocus`, `style`.

The button is a Gesture Handler tap with a button role and a label, and every state change is announced.

## Two renderers, one drawing

`waitlistMath.ts` holds the state, the timings and the scene, and has no Skia, no Canvas2D and no React in it. `wlScene(sim)` returns a flat list of marks - rounded rectangles with linear or conic fills and shadows, paths, text, radial glows - and both renderers draw that list. Neither can drift from the other, and the same list is what the tests walk.

```
node --test packages/ui/src/components/waitlist-envelope/waitlistMath.test.mjs
```

Twelve tests cover the address rule, the refusal and its shake, the pending state, the order of the flap and the letter, the field leaving the scene, the rim's colours, the lift steps, starting again and a long run staying finite.

## What was checked, and what was not

The web preview was built and looked at in a browser in each state: idle, focused, valid with the green rim, refused with the red rim, joining, and the open letter. The twelve tests pass.

The native component is the same scene through Skia, with a real `TextInput` and a Gesture Handler tap, and it has **not** been run on a device or a simulator; there is no iOS or Android build in the environment this was written in. To check it, in an app with `@shopify/react-native-skia` and `react-native-gesture-handler`:

```
npx expo start
```

The envelope should lift as the field takes focus, the rim should go green for a real address, a refusal should shake the field, and joining should end with the letter out and `onSubmit` called once.
