# Context Menu

An iOS-style long-press context menu for React Native, drawn with Skia. Press
and hold the photo card: it squeezes under your finger, then pops free with a
spring, lifts and grows while the screen behind it blurs and dims, and a menu
of actions cascades in row by row with staggered spring bounces. Tap an action
to flash it and close, or tap the backdrop to dismiss.

## Files

- `ContextMenu.tsx` - the component (React Native + `@shopify/react-native-skia`).
- `ctxMath.ts` - all animation math: a spring engine (sub-stepped
  semi-implicit Euler), the long-press hold clock, the open/close state
  machine, the stagger schedule and the frame layout. Pure TypeScript, shared
  verbatim by the web preview and the tests.
- `ctxMath.test.mjs` - `node --test` coverage: hold cancellation, stagger
  order, pick/dismiss returning to rest, hit tests, reduced motion, and a
  300-event random session with no NaN.

## Usage

```tsx
import { ContextMenu } from './ContextMenu';

export default function Screen() {
  return <ContextMenu />;
}
```

## Props

| Prop | Type | Default | Notes |
| --- | --- | --- | --- |
| `size` | `number` | `min(320, width - 32)` | Scene width in points; proportions are kept. |
| `showControls` | `boolean` | `true` | Shows the Slow motion button. |
| `slowMotion` | `boolean` | `false` | Initial slow-motion state; runs the animation four times slower. |
| `reducedMotion` | `boolean` | system | Forces reduced motion; springs snap to their targets with no overshoot. |
| `style` | `ViewStyle` | - | Wrapper style. |

## How it works

Every moving part is a damped harmonic oscillator integrated at 240 Hz
sub-steps: the backdrop dim/blur, the card lift and scale, the menu panel, and
one spring per menu row. Long-press is a linear 0.45 s hold clock that
squeezes the card; when the clock completes, the scale spring's target jumps
to 1.035 and the release overshoot is the "pop". Rows stagger 45 ms apart on
the way in and 24 ms apart (reverse order) on the way out. Reduced motion
snaps every spring to its target instead of oscillating.

## Honest limits

- The scene is a fixed demo composition (one photo card, four actions), not a
  drop-in menu wired to your data; fork `ctxMath.ts` and the Skia tree to
  adapt it.
- The backdrop is blurred as one Skia layer, not a real
  `UIVisualEffectView`; on very low-end devices the blur pass costs a fill.
- All animation runs on the JS thread; physical-device frame rate and feel
  are unverified.

## License

MIT - see `LICENSE`.
