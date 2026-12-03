# Detent Bottom Sheet

A bottom sheet with three stops: collapsed, half and full. Drag it and it follows your finger one to one, with rubber banding past the ends. Let go gently and it springs into the nearest stop; fling it hard and it sails straight to the far stop, skipping the one in between. Stop dots down the right edge show where it can land, and the sheet's content fades in as it rises.

Built with React Native Skia and Gesture Handler. All motion lives in `sheetMath.ts`, a plain TypeScript solver stepped at a fixed 120 Hz: a spring to the target stop, velocity tracking on the finger, a fling threshold that turns a fast release into a skip, and a settle that announces the landing through `onSnap`.

```tsx
<DetentSheet onSnap={detent => Haptics.selectionAsync()} />
```

Everything is a prop:

```tsx
<DetentSheet size={260} options={{ springiness: 1.3, sheet: '#1d2733', ink: '#e8eef4' }} />
```

`options` takes any subset of: `sheet`, `ink`, `accent`, `backdrop` (hex colours), `springiness` (0.6 to 1.8), `dim`, `rows`. Out-of-range values are clamped, and changes apply live. `SHEET_PRESETS` has light, dark, mint and rose.

Other props: `size` (scene width in points), `paused`, `showControls`, `onSnap`, `reducedMotion`, `slowMotion`, `style`.
Reduced motion is honoured and slows the snap down. Collapse, Half and Full buttons and an accessibility action move the sheet without a gesture.

Copy `DetentSheet.tsx` and `sheetMath.ts` together and keep the LICENSE.
