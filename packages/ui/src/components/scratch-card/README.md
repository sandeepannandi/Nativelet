# Scratch Card

A promo card with a strip of grained foil over the code. Rub the foil and it comes away under your finger a coin-edge at a time, shedding flakes that fall and settle on the card. Past sixty per cent cleared the rest of the strip lifts off in one sweep from the left, and the copy pill comes in under the code.

## The look

The card and its stage are rare ui's light-theme tokens, the same set the Waitlist Envelope now uses: stage `#f6f6f7`, the card a neutral metal `#f4f4f5` to `#bfbfc4` with `#ffffff` brushed highlights and a `rgba(24,24,27,0.16)` rim, the code recess `#e4e4e7`, text `#18181b` with `#71717a` and `#a1a1aa` for the small caps, the copy pill `#18181b` and `#3f7f57` when it says Copied. The foil texture, the crumbs and the reveal are untouched by the restyle.

## The strip is a mask, not a shape

The foil is 248 by 70 cells, one per layout point, each holding how much foil is left there. A rub is a brush stamp: a centre disc with twelve smaller discs around it, which is what a coin's edge looks like. A cell comes away when the brush covers it and the grain at that cell is low enough, so the torn edge breaks up over a few cells the way torn foil does rather than following a circle.

```ts
const reach = cover * (0.86 + 0.3 * grain);   // the grain sets how far it gives
const t = smoothstep(clamp((reach - 0.34) / 0.52));
mask[cell] = Math.min(mask[cell], 255 * (1 - t));
```

A drag is stamped every 4 points, so it is a continuous streak rather than a row of dots. On the phone the mask is drawn into a layer and taken out of the foil texture with `BlendMode.DstOut`, so it erases pixels; the web preview does the same with `destination-out` on an offscreen canvas. Neither shrinks a rounded rectangle.

## The parts that move

- **Crumbs.** Every stamp that takes foil off can shed a flake from the torn edge, thrown the way the finger is going. They fall under gravity, bounce on the card, lose their speed to friction and come to rest on it. The cap is 110; past that the oldest is dropped. They are the mess, so they stay.
- **The lift.** At `SC_LIFT_AT` (0.6) the rest of the strip lets go. The front travels across the strip in `SC_LIFT_TIME` (0.52 s) on an ease-in-out, clearing the mask column by column as it passes, with a bright peeling edge and a shadow under it and flakes shed along the way. Slow motion runs it, and the crumbs, at 0.35 speed.
- **The code.** Drawn twice, a light line one point down and the dark one on top, which is what makes it look pressed into the metal. It is under the foil from the start: the scratch is what uncovers it.
- **The sheen.** Once the code is out, one band of light crosses the card. It is skipped under Reduce Motion, as is the sweep.

## Props

```tsx
<ScratchCard
  size={320}
  code="8F3K 9TQ2 71XD"
  onCopy={(code) => Clipboard.setStringAsync(code)}
  onReveal={(code) => track('revealed', code)}
  onFeedback={(event) => {
    if (event === 'rub') Haptics.selectionAsync();
    if (event === 'reveal') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  }}
/>
```

`code` defaults to one generated from the card's seed, in four-four-four from an alphabet with no O, 0, I or 1 in it. `onFeedback` fires `'rub'` (at most every 60 ms while foil is coming off), `'lift'`, `'reveal'` and `'copy'`; the component itself has no haptics dependency.

The card is a screen reader's too: it carries a label that follows the state ("forty per cent of the foil is rubbed off"), a Reveal action that lifts the rest of the foil without scratching, and a New card action. Every change is announced.

## Tests

Twenty tests walk the state machine with no Skia and no React in the way:

```
node --test packages/ui/src/components/scratch-card/scratchMath.test.mjs
```

They cover the coin-edge brush, one stamp's footprint, the ragged shoulder the grain leaves, a drag being continuous, progress never going backwards, the lift starting at sixty per cent and finishing in about its stated time, slow motion holding it back, crumbs staying on the card and coming to rest, the crumb cap, copy being impossible before the code is out, the instant reveal, a new card putting the foil back with a new code, Reduce Motion skipping the sweep, and the mask only ever losing foil.

## What was checked, and what was not

The web preview was rendered and looked at in four states - covered, half scratched with crumbs on the card, mid-lift with the peeling edge, and revealed with the copy pill - and the twenty tests pass.

The native component is the same marks and the same mask through Skia, and it has **not** been run on a device or a simulator here: there is no Android or iOS build in this environment. To check it, in an app with `@shopify/react-native-skia` and `react-native-gesture-handler`, open the example and rub the strip: the foil should come away under the finger, flakes should fall and settle, the rest should lift at about sixty per cent, and the pill should copy the code.
