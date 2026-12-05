# Smoke Flow

Colouful smoke you stir with your finger. A thin incense stream rises on its own; drag through it and the smoke curls into vortices along your path, the dye mixing where strokes cross, then slowly rising, thinning and fading away. Hue drifts as you stir, so each stroke picks up a new colour that blends with the old ones in the air.

Built with React Native Skia and Gesture Handler. All physics is in `smokeMath.ts`, a plain TypeScript stable-fluids solver (Jos Stam) for the incompressible Navier-Stokes equations on a 112 x 112 grid, stepped at a fixed 60 Hz: semi-Lagrangian advection of velocity and dye, a Jacobi pressure projection that keeps the velocity divergence-free, vorticity confinement so the swirls stay tight instead of dissolving, buoyancy so smoke-laden air rises, exponential dissipation and a small implicit diffusion solve. Nothing is a sprite or a particle: what you see is the dye field itself, rendered with Beer-Lambert opacity falloff (alpha = 1 - e^-density) and lit by the smoke's own density gradient, so billows shade themselves.

```tsx
<SmokeFlow />
```

Everything is a prop:

```tsx
<SmokeFlow options={{ ambient: false, buoyancy: 6, fade: 0.5, vorticity: 3 }} />
```

`options` takes any subset of: `ambient` (the self-playing incense stream), `buoyancy` (upward force per unit dye), `fade` (dissipation per second), `vorticity` (confinement strength). Changes apply live.

Other props: `size`, `paused`, `showControls`, `reducedMotion`, `slowMotion`, `style`. Reduced motion slows the sim; a Clear button and an accessibility action puff smoke without a gesture. Copy `SmokeFlow.tsx` and `smokeMath.ts` together and keep the LICENSE.
