# Lockstitch Sewing Machine

A sewing machine in three dimensions: black enamel over a cast-iron body, a chrome handwheel with six spokes, a chrome needle plate and slide plate, gold decals along the arm, a spool of thread on its pin, and a piece of cloth under the presser foot with the seam running back from the needle.

Drag the handwheel and you are turning the shaft. Everything else follows from that one angle, so the machine cannot get out of step with itself.

## The mechanism

One turn of the shaft is one stitch, and one stitch is one stitch length of cloth:

- **The needle** is at the bottom of its stroke at zero and at the top at half a turn, so it is clear of the cloth while the feed moves.
- **The rotary hook** runs ahead of the needle and catches the loop just after the needle starts back up (`SM_CATCH_TURN = 0.14` of a turn), then carries it round the bobbin and lets it go.
- **The take-up lever** is highest at `0.82` of a turn, which is when it pulls the loop tight and draws the stitch up into the cloth.
- **The feed dogs** are down while the needle is in the cloth and step it on between `0.3` and `0.72` of a turn: `SM_PITCH`, 7.4 units of cloth per stitch.
- **The cloth** travels exactly one pitch per revolution, so the seam behind the needle grows by one stitch each time the handwheel comes round, and a stitch is placed where the needle actually put it rather than on a timer.

`sewingMath.ts` is all of that as plain arithmetic, with no three.js and no React in it. Twelve tests in `sewingMath.test.mjs` check the timings: the needle is clear when the feed steps, the hook catches the loop while the loop exists, the take-up is tight when the stitch closes, the cloth travels one pitch per turn, a slow turn and a fast turn reach the same place, and the describe text matches the state.

```
node --test packages/ui/src/components/sewing-machine/sewingMath.test.mjs
```

## The machine

`machineModel.ts` builds the object once and moves it from the mechanism. The body is the C of a cast-iron machine extruded with a bevel, the bed has a hole in it so you can watch the hook work, the hook and bobbin sit under the needle plate, the thread is a line from the spool over the guides, through the take-up eye and down to the needle, and the loop under the plate is drawn only while the hook is carrying it. The lights are one warm key from the front left, a cool fill, a rim from behind and a low ambient, over a small generated environment so the chrome and the enamel have something to reflect.

## Two renderers, one model

`sewingMath.ts` and `machineModel.ts` are the whole of it, and neither knows what draws it.

- **Native.** `SewingMachine.tsx` puts the same `buildMachine()` group and the same `buildLights()` into a `@react-three/fiber` canvas over `expo-gl`. `useFrame` steps the mechanism and calls `updateMachine`. PanResponder turns the drag into shaft angle and the release announces where the shaft ended up.
- **Web preview.** The preview on this site runs its own `THREE.WebGLRenderer` on a canvas and makes the same two calls. **It does not use the shared Canvas2D adapter.** Every other component here draws a flat list of marks that the Skia adapter and the web preview both consume; this one has no marks to share, because it is a scene, not a drawing. The preview would be a lie if it drew a flat copy of a three-dimensional object.

**This component needs three, expo-gl, @react-three/fiber and expo-asset.** The rest of the library needs only Skia and Gesture Handler, so this one is the heavier install:

```
npx expo install three expo-gl @react-three/fiber expo-asset
```

```tsx
<SewingMachine />
```

Props: `size` (width in points), `paused`, `reducedMotion`, `onSaid` (called with the mechanism's account of the shaft after a drag), `style`.

Controls, all of which turn the shaft rather than play an animation:

- **Drag the handwheel**, or anywhere on the machine: a horizontal drag turns it, and a vertical drag turns it a little too, the way a hand coming over the top of the wheel would.
- Keyboard on the web preview: the right arrow turns it on, the left arrow a little, space flicks the wheel.

## What was checked, and what was not

The web preview was built and looked at in a browser: the body, the wheel, the gold, the cloth and the seam all draw, and the mechanism runs from the drag. The twelve mechanism tests pass.

The native path is the same model, the same lights and the same step, drawn through `expo-gl` instead of a browser canvas, and it has **not** been run on a device or a simulator. There is no iOS or Android build in the environment this was written in. To check it, in an app with the dependencies above:

```
npx expo start
```

then open the example on the device and drag the handwheel: the wheel should turn with your finger, the needle should go down and come up once per turn, and the cloth should step one stitch per turn.
