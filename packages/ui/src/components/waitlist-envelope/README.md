# Waitlist Envelope

An email field with an envelope tucked behind it. Tap the field and the envelope peeks out over the top edge; type a real address and its rim turns green; type a wrong one and it shakes and ducks away; press the button and the address slides down into the envelope, the flap swings shut, and a card addressed to that person slides out.

It is a field you can actually type into, not a picture of one: the text, the caret, the selection and the keyboard belong to a real `TextInput` sitting exactly over the rectangle the canvas draws. Everything else - the envelope, the flap, the card, the button, the note - is drawn from one scene of marks, so the Skia component and the web preview are the same drawing.

## The states

```
idle -> focused -> submitting -> opened
         ^  |
         |  v
      (invalid: shake, stay focused)
```

- **Peek.** The envelope rises out of the field when the field takes focus and ducks back when it loses it. The rise is a spring: `peek += (want - peek) * min(1, dt * 12)`.
- **Green rim.** The rim turns green the moment the address is real, and fades back if it stops being real. It is a real check, not a length count: one `@`, something on both sides of it, a dot in the domain, a last label of two characters or more, no spaces, no leading or trailing or doubled dots, and the length limits an address actually has (254 overall, 64 for the local part).
- **Shake.** A wrong address does not just print a message: the envelope takes a damped wobble (`sin(t * 46) * amplitude`, the amplitude falling to zero in about a third of a second) and the field rim turns red.
- **The send.** Submitting runs on one clock, in three parts: the address slides down into the envelope over 0.42 s, the flap swings shut over 0.34 s, and the card rises out over 0.62 s. One second after the press the component is `opened`, and the card reads `To <name>` with the address under it.
- **The name on the card** comes from the address itself: the part before the `@`, with dots, underscores and dashes turned into spaces and each word capitalised, so `ada.lovelace@example.dev` gets a card addressed to Ada Lovelace.

## Two renderers, one drawing

`waitlistMath.ts` holds the state machine, the timings and the scene, and it has no Skia, no React and no three.js in it. `wlScene(sim)` returns a flat list of marks - rounded rectangles, paths, text, circles - and both renderers draw that list: the Skia component with `drawRRect`, `drawPath` and `drawText`, and the web preview with the Canvas2D calls of the same names. Neither can drift from the other, and the same list is what the tests walk through.

Thirteen tests cover the address check, the name on the card, each transition, the shake dying away, the peek and the duck, the rim, the order of the three parts of the send, and the scene only carrying the card once it is open.

```
node --test packages/ui/src/components/waitlist-envelope/waitlistMath.test.mjs
```

```tsx
<WaitlistEnvelope
  onSubmit={(email) => signUp(email)}
  placeholder="you@example.com"
  buttonLabel="Join the waitlist"
/>
```

Props: `size`, `placeholder`, `buttonLabel`, `onSubmit(email)`, `onValidChange(valid)`, `fontFamily`, `autoFocus`, `reducedMotion`, `style`.

The button and the "Start again" link are taps through Gesture Handler, and both carry `accessibilityRole="button"` with a label, so a screen reader sees them. Every state change is announced, and the readout is the same sentence the web preview shows.

## What was checked, and what was not

The web preview was built and looked at in a browser in every state: idle, typing, valid with the green rim, invalid with the red rim and the shake, submitting, and opened with the card out. The thirteen tests pass.

The native component is the same scene through Skia, with a real `TextInput` and Gesture Handler taps, and it has **not** been run on a device or a simulator; there is no iOS or Android build in the environment this was written in. To check it, in an app with `@shopify/react-native-skia` and `react-native-gesture-handler`:

```
npx expo start
```

then open the example: the envelope should peek when the field takes focus, the rim should go green for a real address, a wrong address should shake, and submitting should end with the card out and `onSubmit` called once.
