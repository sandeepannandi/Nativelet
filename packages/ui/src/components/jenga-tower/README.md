# Jenga Tower

A 3D Jenga tower with real rigid-body physics.

- Press a block and drag. The block follows your finger on a spring with a force limit, so one jammed under the layers above resists, and a hard yank can drag the tower along or topple it.
- Press empty space and drag to turn the view. It keeps turning and slows down on its own. Pinch (or scroll on the web) to zoom.
- Pull blocks out, lift them and stack them back on top. Release one and it falls, lands and rests under real gravity and friction (wood on wood).
- New tower, Bump table, Slow motion and Reduce Motion are built in.
- Fifty-four blocks, eighteen layers, each block a real 7.5 x 1.5 x 2.5 cm box. Blocks that have rested for a third of a second go to sleep, so the standing tower is perfectly still.

## Use

Copy `JengaTower.tsx`, `jengaMath.ts` and `jengaDesign.ts` together and keep `LICENSE`. Needs `@shopify/react-native-skia` and `react-native-gesture-handler` (the component wraps itself in `GestureHandlerRootView`).

```tsx
<JengaTower resetTick={n} shakeTick={s} onStatus={(removed, height, fell) => {}} onFeedback={(event) => {}} />
```

`onFeedback` events: `grab`, `release`, `knock` (a block hits something), `fall` (the tower collapses). Hook haptics there.

Honest limits: contacts come from sample points on each block (no edge-to-edge contacts), so a block resting only on an edge can behave a little stiffly. The picture is built on the JS thread with a painter's sort, so frame rate depends on the device. Physical-device feel is unverified.
