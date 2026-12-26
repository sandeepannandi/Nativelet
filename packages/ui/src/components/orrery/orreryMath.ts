/* Orrery: the mechanism, with no three.js and no React in it.
 *
 * One crank angle drives the whole instrument. The crank turns the sun wheel;
 * one turn of the crank is one Earth year; every other planet turns at its own
 * rate, taken from its real orbital period, so the ratios between the planets
 * are the ratios in the sky rather than numbers chosen to look good.
 *
 * A real orrery is geared this way: the wheel under each planet has as many
 * teeth as the period needs, so the arm carries the planet round at
 * (Earth year / planet period) turns per crank turn. That is the number this
 * module returns, and it is the number the gear wheels in the model are drawn
 * turning at, so the picture cannot disagree with the arithmetic.
 */

export const TAU = Math.PI * 2;

/** Orbital periods in Earth years, from the standard values. */
export const OR_PERIODS = {
  mercury: 0.2408467,
  venus: 0.61519726,
  earth: 1,
  mars: 1.8808158,
  jupiter: 11.862615,
  saturn: 29.447498,
} as const;

export type OrPlanet = keyof typeof OR_PERIODS;

/** Inside out, which is the order the arms stack in. */
export const OR_ORDER: OrPlanet[] = ['mercury', 'venus', 'earth', 'mars', 'jupiter', 'saturn'];

/** Where each planet stands at the moment the instrument is set going, in
 *  radians: their mean longitudes on 9 September 2017, a date picked because
 *  the six are spread right round the dial then rather than bunched on one
 *  spoke. The arms start where the sky put them, not where a designer would. */
export const OR_EPOCH: Record<OrPlanet, number> = {
  mercury: (37.0 * Math.PI) / 180,
  venus: (87.2 * Math.PI) / 180,
  earth: (344.8 * Math.PI) / 180,
  mars: (139.3 * Math.PI) / 180,
  jupiter: (210.9 * Math.PI) / 180,
  saturn: (266.1 * Math.PI) / 180,
};

/** Seconds of real time for one Earth year at the resting rate. */
export const OR_YEAR_SECONDS = 24;

/** Years per second when the crank is spun as fast as a hand can. */
export const OR_MAX_RATE = 6;

/** The Moon, in years: 27.32 days. */
export const OR_MOON_PERIOD = 0.0748;

export type OrSim = {
  /** Years since the instrument was set going. */
  years: number;
  /** Crank angle in radians. One turn of the crank is one year. */
  crank: number;
  /** Years per second the clock is running at. */
  rate: number;
  /** How fast the crank was last dragged, in turns per second. */
  spin: number;
  dragging: boolean;
};

export function orCreate(): OrSim {
  return { years: 0, crank: 0, rate: 1, spin: 0, dragging: false };
}

/** Turns of a planet's wheel per turn of the crank: the gear ratio. */
export const orRatio = (p: OrPlanet) => 1 / OR_PERIODS[p];

/** Turns of the Moon round the Earth per turn of the crank. */
export const orMoonRatio = () => 1 / OR_MOON_PERIOD;

/** Advance the clock. The crank angle follows the years, so the two cannot drift. */
export function orStep(s: OrSim, dt: number) {
  const step = Math.max(0, dt);
  if (s.dragging) {
    // while a hand is on the crank the hand sets the rate, not the clock
    s.rate = Math.min(OR_MAX_RATE, Math.max(0.2, Math.abs(s.spin) * TAU * 0.6));
  } else {
    s.spin = s.spin * Math.max(0, 1 - step * 2.2);
    s.rate = 1 + Math.abs(s.spin) * 2;
  }
  s.years += (step / OR_YEAR_SECONDS) * s.rate;
  s.crank = s.years * TAU;
}

export function orGrab(s: OrSim) {
  s.dragging = true;
  s.spin = 0;
}

/** Turn the crank by dTheta radians, as a hand would. */
export function orDrag(s: OrSim, dTheta: number, dt: number) {
  const d = Number.isFinite(dTheta) ? dTheta : 0;
  s.years += d / TAU;
  s.crank = s.years * TAU;
  if (dt > 0) {
    const turns = d / TAU;
    s.spin = turns / dt;
  }
}

export function orRelease(s: OrSim) {
  s.dragging = false;
}

/** Where a planet is on its arm, in radians, wrapped to one turn. */
export function orAngle(s: OrSim, p: OrPlanet) {
  const a = OR_EPOCH[p] + s.years * orRatio(p) * TAU;
  const w = a % TAU;
  return w < 0 ? w + TAU : w;
}

/** How far a planet's gear wheel has turned in total, for drawing a tooth mark. */
export const orTurns = (s: OrSim, p: OrPlanet) => s.years * orRatio(p);

/** The crank angle for the calendar hand: one turn of the crank is one year. */
export const orYearTurn = (s: OrSim) => s.years;

export function orMoonAngle(s: OrSim) {
  const a = s.years * orMoonRatio() * TAU;
  const w = a % TAU;
  return w < 0 ? w + TAU : w;
}

/** Days since the instrument was set going. */
export const orDays = (s: OrSim) => s.years * 365.2422;

/** The calendar on the base: which year of the instrument, and which day of it. */
export function orCalendar(s: OrSim) {
  const days = orDays(s);
  const year = Math.floor(days / 365.2422);
  const day = days - year * 365.2422;
  return { year, day, month: Math.floor(day / 30.4368) };
}

/** The planets' positions as plain numbers, for a test or a readout. */
export const orPositions = (s: OrSim) => OR_ORDER.map((p) => ({ planet: p, angle: orAngle(s, p), turns: orTurns(s, p) }));

export function orDescribe(s: OrSim) {
  const { year, month } = orCalendar(s);
  const fastest = orAngle(s, 'mercury');
  const slowest = orAngle(s, 'saturn');
  const deg = (a: number) => Math.round((a * 180) / Math.PI);
  return `Orrery: ${year} ${year === 1 ? 'year' : 'years'} and ${month} ${month === 1 ? 'month' : 'months'} since it was set going. Mercury is at ${deg(fastest)} degrees and has gone round ${orTurns(s, 'mercury').toFixed(1)} times; Saturn is at ${deg(slowest)} degrees and has gone round ${orTurns(s, 'saturn').toFixed(2)} times. One turn of the crank is one Earth year.`;
}
