# Waitlist Envelope

An email field on a slip of paper, under an envelope closed with a wax seal. Press the key and a brass stamp comes down on the seal, the wax takes the impression, the seal cracks into pieces that fall and settle, the flap swings open on its crease, and the card inside slides out, tips over the lip and lands face up on the envelope with the address on it.

Nothing here moves from pose to pose. The flap is a body on a bistable crease with inertia and damping, the wax is a soft disc that squashes under the stamp and then breaks, the card is pushed out by its own bend and slowed by friction, and the envelope rocks on its bottom edge when the flap hits its stop.

## The look

The surfaces are rare ui's own light-theme tokens, so this sits in the same family as its other components: stage `#f6f6f7`, envelope paper `#e4e2dd` to `#eceae5` with a `#e2e0da` back and a `#d6d3cc` lining, field `#ffffff` with a `rgba(24,24,27,0.18)` rim, key `#4b4b51` to `#1c1c1f` in white, address in `#18181b`, secondary text `#71717a`. The seal is ours and stays as it was built: red wax `#a3352a` with its dark and lit edges, the brass stamp `#c9a94e` to `#8e7128`, the wax dot on the card. The motion below is untouched by the restyle.

## The physics

- **The flap is a body on a crease, not a tween.** The crease has a double-well potential, so folded down (0) and open (pi) are both rests and the middle is a barrier:

  `tau = -A sin(2 theta) - B sin(theta) - C omega`, with `A = 96`, `B = 12` (the flap's weight, pulling it back down) and `C = 3.1` (damping).

  The crack gives it an impulse of 26 rad/s, enough to carry it over the barrier. It arrives at the stop with real speed, bounces off it with a restitution of 0.3, swings back a little and settles. Its face is shaded by the angle it is at, so the flap darkens as it stands up and the light catches the crease.
- **The wax is pressed, not faded in.** The stamp comes down over 0.16 s, the disc spreads 14% wider and 20% flatter under it, the ring and the crest deepen with the press, the shine of hot wax cools over the next 0.16 s, and then the seal breaks into three wedges that fly apart, fall, bounce once and come to rest with friction.
- **The card is pushed by its own bend.** A card in a pocket is bowed; when the flap releases it, the bow pushes it out while friction holds it back. The push decays as the card straightens, the pocket grips hardest while most of the card is still inside, and the friction is modulated by the card's own flutter, so it comes out in fits and stops dead when it clears the lip. It tips over the lip, falls, bounces once and lands flat.
- **The envelope answers the flap.** The flap hitting its stop knocks the envelope, which rocks forward on its bottom edge and settles: a damped spring, `132` stiffness, `10.5` damping. The card and the wax ride that rock.
- **One fixed clock.** The simulation steps at 1/240 s no matter the frame rate, so a slow phone and a fast one follow the same path, and the tests step it exactly.

## The beats

| from the press | what happens |
| --- | --- |
| 0.00 s | the brass stamp starts down toward the seal |
| 0.16 s | it lands, the wax spreads and takes the impression |
| 0.27 s | the stamp lifts; the wax cools and loses its shine |
| 0.62 s | the seal cracks, three pieces fall, the flap is kicked open |
| 0.76 s | the flap is past standing, the card starts to slide |
| ~1.4 s | the card clears the lip and tips |
| ~2.2 s | it lands face up, the state is `open` and `onSubmit` has been called |

## The states

```
idle -> typing -> sealing -> open
         ^  |
         |  v
      (refused: the request failed, the envelope stays shut)
```

An address that is not one shakes the slip and seals nothing. The address check is a real one: one `@`, something on both sides, a dot in the domain, a last label of two characters or more, no spaces, no leading, trailing or doubled dots, and the length limits an address actually has (254 overall, 64 for the local part).

`onSubmit` may return a promise. The envelope seals and opens on its own clock while the request runs; a rejection puts the component in `refused`, shuts the envelope and says so, and `wlReset` starts again.

## Two renderers, one drawing

`waitlistMath.ts` holds the state, the physics and the scene, and it has no Skia and no React in it. `wlScene(sim)` returns one flat list of marks - rounded rectangles with linear and radial fills, paths, circles, soft glows and text, each carrying its own transform - and both renderers draw that list: the Skia component with `drawRRect`, `drawPath` and `drawText`, the web preview with the Canvas2D calls of the same names. The paper fibre is a seeded list of strands, so the grain is the same in both and the same on every run.

```tsx
<WaitlistEnvelope
  onSubmit={(email) => join(email)}
  placeholder="you@example.com"
  buttonLabel="Seal it"
  onFeedback={(kind) => {
    if (kind === 'seal') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (kind === 'crack') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (kind === 'land') Haptics.selectionAsync();
  }}
/>
```

Props: `size`, `placeholder`, `buttonLabel`, `onSubmit(email)`, `onFeedback(kind)`, `fontFamily`, `autoFocus`, `reducedMotion`, `style`.

`onFeedback` fires on the press, on the crack and on the landing, so the app runs its own haptics; the core has no haptics dependency. The key is a Gesture Handler tap with a button role and a label, the field is a real `TextInput` sitting exactly over the slip, and every state change is announced. Two controls: slow motion (0.35x) and again.

```
node --test packages/ui/src/components/waitlist-envelope/waitlistMath.test.mjs
```

## What was checked, and what was not

The web preview was built and looked at in a browser through the whole seal: closed, typed, ready, sealing, the cracked seal with the flap swinging, the card coming out, and the card landed. The unit tests cover the address rule, the name on the card, the refusal, the promise path, the flap settling open, the crease holding it shut at rest, the card clearing the lip, the wax pieces coming to rest, the scene carrying the card only once it is out, reduced motion, starting again and a long run staying finite.

The native component is the same scene through Skia, with a real `TextInput` and a Gesture Handler tap, and it has **not** been run on a device or a simulator in the environment it was written in.
