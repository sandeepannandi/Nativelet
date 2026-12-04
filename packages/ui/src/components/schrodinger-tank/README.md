# Schrodinger Tank

A 2D quantum wavepacket you fire at barriers. Press to place a packet, drag to set its momentum and release: it flies at a wall, splits at the slits and interferes with itself, or tunnels through a wall it classically cannot cross. Colour is the phase of the wavefunction, brightness is the probability density.

All physics is in `schrodingerMath.ts`: the time-dependent Schrodinger equation i dpsi/dt = -(1/2) laplacian psi + V psi (hbar = m = 1) on a 128 x 128 grid, solved by the split-operator FFT method. Each Strang step is a half potential phase, a 2D FFT, the exact kinetic phase exp(-i k^2 dt/2) in Fourier space, an inverse FFT and a second half potential phase. Every factor is a pure phase, so the step is exactly unitary and the norm is conserved to round-off. A soft absorbing frame lets the packet leave instead of wrapping around the periodic grid. The unit tests check the norm over 400 steps, the free packet's drift p t and its analytic spreading sigma(t) = sigma0 sqrt(1 + (t / 2 sigma0^2)^2), tunnelling through a thin wall, double-slit fringes and the absorber.

```tsx
<SchrodingerTank layout="double" />
```

Props: `layout` (`double`, `single`, `tunnel`, `free`), `size`, `paused`, `showControls`, `reducedMotion`, `slowMotion`, `style`. Copy `SchrodingerTank.tsx` and `schrodingerMath.ts` together and keep the LICENSE.
