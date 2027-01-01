# Fitting Room

A dress form on a walnut stand, a brass rail with two garments hanging on it, and a sage slip already on the form. Drag a garment off the rail and let go over the form and it settles onto the body, folds and all. Drag the fabric once it is on and you are pulling cloth, not a picture. Drag the empty space and you walk around the room.

## The cloth

The garment is a tube of 648 particles cut to the form's own profile: 36 around, 18 down, with the top edge following a neckline that scoops deeper at the front than the back. It is solved with position-based dynamics.

- **Structural, shear and bend constraints**, solved Gauss-Seidel, four iterations a frame. Structural and shear run at full stiffness, bend at 0.32, so the fabric resists stretching but folds along the diagonal.
- **The body is the collider.** `bodyRadiusAt(y)` gives the form's half-widths at any height, so collision is a radial push-out against an ellipse at the particle's own height: cheap, and it cannot tunnel.
- **The shoulders hold it.** Pinning the top edge at both sides is what makes a garment stay on a form. Hanging on the rail pins the whole top edge instead, and the fabric drapes from the bar in a one-off settle at load.
- **Self-collision** is a 3 cm spatial hash with a 19 mm minimum gap, run every other frame.

`fittingMath.ts` holds all of it as plain arithmetic with no three.js and no React in it, and fourteen tests check it:

```
node --test packages/ui/src/components/fitting-room/fittingMath.test.mjs
```

The tests pin the things that matter: the rest shape starts outside the body, the neckline is lower at the front, gravity pulls the hem down, shoulder pins hold, a point dragged into the body is pushed back out, carrying moves every particle and leaves no velocity, a violent pull stays finite, the fabric comes to rest instead of ringing, and the orbit stays clamped.

## The room

`fittingModel.ts` builds the scene once: the form as a surface of revolution from the same profile the cloth collides with, a neck and a waist tape, a turned walnut stand, a brass rail with one hook per slot, a paper floor with a soft contact shadow, one warm key light with shadows, a cool fill and a rim, and a small generated environment so linen and brass have something to catch. The fabric texture is a woven pattern generated as a 64 by 64 texture rather than a photograph, so the component ships without assets.

`fittingDirector.ts` is the interaction: it owns the room, the camera orbit, the pick, and the four states a garment can be in - on the rail, carried, worn, going back. It has no React in it, so the React Native component and the web preview drive the same code.

## What is not real

The form is a surface of revolution, not a scanned body, so there is no bust shaping beyond the profile and no arms. The fabric does not slide against the body with a friction model; it is held by the shoulder pins and by the collision push-out, which is enough for a garment that is meant to fit. Cloth on a moving body, layered garments and real seam construction are out of scope. The React Native version renders the same scene through `@react-three/fiber/native` and has not been run on a physical device.

## Files

Copy `FittingRoom.tsx`, `fittingDirector.ts`, `fittingModel.ts`, `fittingMath.ts` and `Example.tsx` together with `LICENSE`. Needs `three`, `@react-three/fiber` and `react-native-gesture-handler` for the native build; the component itself uses PanResponder and no other native dependency.
