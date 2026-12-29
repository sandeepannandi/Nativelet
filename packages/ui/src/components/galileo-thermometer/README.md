# Galileo Thermometer

A sealed glass cylinder of clear spirit with six tagged bulbs of graded density in it. Set the room with the brass knob and the bulbs move: warm it and they go down one at a time, cool it and they come back up one at a time. The coldest bulb still afloat is the reading, which is how the instrument has been read since Galileo's time.

Every bulb is a body, not a keyframe. Nothing here is a tween between two states.

```
a_y = g_eff (rho_bulb - rho_liquid(T)) / rho_bulb - k v_y
a_x = -k_lane (x - lane) - k_lane_damp v_x
```

- **The liquid's density is the mechanism.** Ethanol at 20 °C is 789.3 kg/m³ and expands by 1.09e-3 per kelvin, so warming it from 15 to 25 °C drops its density by about one percent. That is the whole instrument: a bulb whose own density is above the liquid's sinks, and one below it floats.
- **Each bulb crosses at its tag.** A bulb is sealed to have exactly the density of the spirit at its tag temperature, so it floats below that temperature and sinks above it. Six bulbs at 16, 18, 20, 22, 24 and 26 °C cross at those temperatures and nowhere else.
- **The reading is the coldest bulb afloat.** Warm the room past 20 and the 20 bulb goes down; the coldest one still up is 22, and that is what the instrument says. At the bottom of its scale every bulb is up, so it reads 16; at the top only 26 is up.
- **The contrast is gained, the order is not.** A bulb and the liquid differ by under a tenth of a percent, so in reality a bulb takes about ten seconds to cross the tube. `GT_GAIN` scales the net force so the same crossing takes about a second and a half on screen. It changes how fast a bulb moves, never which bulb floats at which temperature.
- **Bulbs pass each other, and they touch.** Six bodies of radius 15 mm in a tube 78 mm across cannot swap places without contact. They collide as circles, with restitution 0.12 and positional correction run four times per substep, so a bulb rising past another nudges it aside and slides by instead of tunnelling through it.
- **They settle, and then they stop.** A bulb that is within 1.4 mm/s, has almost no net force on it and is back in its lane for 24 frames goes to sleep with zero velocity, so nothing shivers at rest. A temperature change wakes every bulb.
- **Drag is viscous, not linear in time.** The bulbs slow as they approach their level instead of arriving at speed, which is what a bulb in spirit does.

Controls: drag the brass knob on the right-hand scale, or use the arrow keys for half a degree at a time. The scale runs 15 to 25 °C, and the readout under the instrument says what it reads and what the room is set to.

Accessibility: the instrument is one adjustable element with increment and decrement actions, a value text that names the reading and the room temperature, and a live region that speaks when the reading changes.

What is not verified: the Skia render has not been run on a physical device, and the readout updates on a 12-frame tick rather than every frame. The web preview shares this same maths and draws it with Canvas 2D.
