# Waitlist Envelope

A waitlist email field with a paper envelope tucked into a slot behind it. Focus the field and the envelope lifts out; once the address looks real the field's metal rim turns green and the paper lifts further; press join and the field dissolves, the paper settles into its slot, the flap turns over and a letter rises out with the address on it.

It is a real field, not a picture of one: the text, the caret and the selection belong to a native `TextInput` sitting over the field's rectangle. Everything else is drawn from one list of marks, so the Skia component and the web preview are the same drawing.

## Where the numbers come from

The geometry was measured off the reference component's rendered output, frame by frame, rather than read out of its source; `MEASUREMENTS.md` records each measurement and the frame it came from. The motion is ours: the lift, the tilt, the flap's fold angle, the letter's rise and the key's press are springs integrated in `waitlistMath.ts`, so a change of state curves out of the current velocity instead of jumping between fixed poses.

| part | size |
| --- | --- |
| envelope | 240 x 150, top 64, tilted 4 degrees at rest |
| field | 420 x 48 at top 190, radius 10 |
| key inside the field | 112 x 32, radius 6 |
| letter | 228 x 142, inset 6, rising 74 |

## The states

```
idle -> focus -> valid -> pending -> success
          |        |
          v        v
       (blur)   (error: red rim, shake)
```

- **The lift.** Rest sits at -4 degrees. Focus lifts it 6, a valid address 14, a pending request 20, and a refusal drops it 7 and tilts it the other way. Each is a spring target, so moving between them is a curve, not a step.
- **The rim.** A metal sweep that drifts slowly on its own and kicks a little whenever the address's validity changes. It tints green (`#34c759`) or red (`#ff3b30`) by blending the sweep's stops, so the colour arrives rather than switching.
- **The send.** The field dissolves in a quarter second; the paper dips, lifts and settles into its slot over about 0.9 s; the flap turns over on its own spring, and the letter springs out once the fold passes two thirds, with a little overshoot and sway, its shadow tightening as it clears the pocket. The address and the line follow the letter, and the caption fades in under the paper.
- **Pending.** `onSubmit` may return a promise: the key holds its width and reads "Joining..." with a ring turning beside it, and a rejection turns the rim red and shakes the field instead of opening it.
- **Reduced motion.** Pass `reducedMotion` and every spring is critically stiff: the same states, reached at once.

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

`onSubmit(email)`, `placeholder`, `buttonLabel`, `successTitle`, `successDescription`, `fontFamily`, `autoFocus`, `reducedMotion`, `style`.

The key is a Gesture Handler tap with a button role and a label, and every state change is announced.

## What was checked, and what was not

The web preview was built and looked at in a browser in each state: idle, focused, valid with the green rim, refused with the red rim, joining, and the open letter. Thirteen unit tests cover the address rule, the refusal, the pending state, the order of the flap and the letter, the field leaving, the rim's colour, the spring lift, reduced motion, starting again and a long run staying finite.

The native component is the same scene through Skia, with a real `TextInput` and a Gesture Handler tap, and it has **not** been run on a device or a simulator; there is no iOS or Android build in the environment this was written in. In an app with `@shopify/react-native-skia` and `react-native-gesture-handler`, `npx expo start` and open the example.
