# Clockwork Gears

A brass watch movement you can wind, stop and turn by hand.

- A mainspring drives a barrel, three meshed gear pairs and an escape wheel. The train ratio is about 27 to 1, and the teeth really mesh, with backlash (a little play), so a reversed gear clicks across its gap.
- A lever escapement and a sprung balance wheel (2.5 Hz) release the escape wheel five times a second. You see the fork rock, the pallets catch teeth and the hairspring breathe.
- Drag the small crown to wind the spring. It clicks one way only, and the spring window on the barrel fills.
- Drag any gear to turn it. The escapement lets go while you hold it, then catches again when you release. Drag the balance wheel to hold it still.
- Kick balance restarts a stopped clock. Free run removes the escapement so the train spins until the spring is spent. Slow motion and Reduce Motion are built in.
- The spring runs down by the barrel's real rotation, so a full wind (4 turns) lasts about ten minutes.

## Use

Copy `ClockworkGears.tsx`, `gearMath.ts` and `gearDesign.ts` together and keep `LICENSE`. Needs `@shopify/react-native-skia` and `react-native-gesture-handler` (the component wraps itself in `GestureHandlerRootView`).

```tsx
<ClockworkGears freeRun={false} kickTick={k} onStatus={(wind, ticking, freeRun) => {}} onFeedback={(event) => {}} />
```

`onFeedback` events: `tick` (each beat), `click` (winding ratchet), `grab`, `release`. Hook haptics there.

Honest limits: gears are circles with drawn teeth, and the meshing is a constraint model with backlash, not tooth-by-tooth contact. The escapement is a simplified lever model. The picture is built on the JS thread, so frame rate depends on the device. Physical-device feel is unverified.
