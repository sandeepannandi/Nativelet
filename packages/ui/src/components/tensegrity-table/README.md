Two platforms held apart by three rigid struts in compression and nine elastic cords in tension, with nothing touching. Drag the top platform and it leans, swings and settles; let go and it finds its way back.

The solve is XPBD on six nodes. Struts are two-sided distance constraints that cannot compress, cords are one-sided and slightly compliant so they pull but never push, the three base nodes are pinned to the table, and gravity does the rest. The floating platform stands because the cords are cut short: every one of the nine is already pulling at rest, and that prestress is what keeps the assembly stiff. Give the cords their full length instead and the uprights go slack, which is the honest demonstration that the tension is doing the work.

Dragging is a critically damped spring on the grabbed node, so the platform follows the finger without overshoot, and the reachable box is a smooth ceiling rather than a wall, so a hard drag never snaps.

```tsx
<TensegrityTable />
```

Everything is a prop:

```tsx
<TensegrityTable size={280} options={{ prestress: 0.94 }} />
```

`options` takes any subset of: `prestress` (cord rest length as a fraction of the assembled length; lower is tighter), `compliance` (how much a cord stretches under load), `showFloor`.

Other props: `size` (scene width in points), `paused`, `showControls`, `reducedMotion`, `style`. Reduced motion runs the clock at half speed.

The picture is a perspective projection of the real node positions into a draw list that Skia paints: brushed steel plates with a visible edge and grain, tubular struts with a specular band, elastic cords with their own highlight, a studio floor with contact shadows under the base and under the floating platform, and a soft pool of light behind the table. Nothing is drawn where the physics is not: every strut, cord and plate edge comes from a solved node position.

Honest limits: the cords are compliant constraints rather than a material model, so they stretch a little under load and there is no creep, sag or fatigue; the plates are rigid and the struts are ideal two-force members; the floor and its shadows are drawn, not ray-traced; and physical-device frame rate and feel are unverified.

Copy `TensegrityTable.tsx` and `tensegrityMath.ts` together and keep the LICENSE.
