/* Sewing machine: the mechanism, in one shaft angle. No React, no Skia.
 *
 * A lockstitch machine is a single shaft with everything hung off it, and the
 * stitch only forms because the parts are timed to each other:
 *
 *   - The handwheel turns the shaft. One revolution of the shaft is exactly one
 *     stitch: the needle goes down and comes up once, the rotary hook turns
 *     once, the take-up lever rocks once, and the feed dogs step the cloth on
 *     by one stitch length.
 *   - The needle is at the bottom of its stroke at phase 0 and at the top at
 *     phase pi, so its depth is (1 + cos) / 2.
 *   - The hook is geared one to one with the shaft. Its tip has to arrive at
 *     the needle just after the needle starts to rise, when the loop is
 *     standing off the eye: that phase offset is the timing, and if it is
 *     wrong the hook misses the loop and no stitch forms.
 *   - The take-up lever is at its lowest with the needle and rises at the end
 *     of the cycle, which is what draws the loop tight and pulls the knot into
 *     the cloth rather than leaving it on the surface.
 *   - The feed dogs only carry while the needle is out of the cloth, so the
 *     cloth moves in steps of exactly one stitch length, and not at all while
 *     the needle is through it.
 */

/** Scene size. */
export const SM_W = 320;
export const SM_H = 336;

/** One stitch length, in scene units. */
export const SM_PITCH = 7.4;

/** Where the needle is: its tip runs between these two heights. */
export const SM_NEEDLE_TOP = 148;
export const SM_NEEDLE_BOT = 212;
export const SM_NEEDLE_X = 84;

/** The hook under the needle plate. */
export const SM_HOOK = { x: 84, y: 226, r: 19 };

/** Where in the turn the hook's tip meets the needle and takes the loop. */
export const SM_CATCH_TURN = 0.14;
/** The same, in radians of shaft angle. */
export const SM_CATCH = SM_CATCH_TURN * Math.PI * 2;

/** The feed carries between these points in the turn, while the needle is clear. */
export const SM_FEED_FROM = 0.3;
export const SM_FEED_TO = 0.72;

/** Wheel and drive. */
const SM_WHEEL_K = 9.5;   // how fast a flick coasts down, rad/s per second
const SM_WHEEL_C = 0.55;  // viscous drag on the wheel
const SM_OMEGA_MAX = 13;  // rad/s: about two stitches a second, so it never blurs

export type SmSim = {
  /** Sim clock, seconds. */
  t: number;
  /** Total shaft angle, radians. It only ever increases: the machine sews forward. */
  theta: number;
  /** Shaft speed, radians per second. */
  omega: number;
  /** The hand is on the wheel. */
  held: boolean;
  /** Stitches completed. */
  stitches: number;
  /** Last thing the user did, for the spoken description. */
  touched: string;
};

export function smCreate(): SmSim {
  return { t: 0, theta: 0, omega: 0, held: false, stitches: 0, touched: '' };
}

const TAU = Math.PI * 2;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

/** Phase of the shaft, 0 to 2 pi. Needle at the bottom at 0. */
export const smPhase = (s: SmSim) => ((s.theta % TAU) + TAU) % TAU;

/** How far down the needle is: 1 at the bottom of the stroke, 0 at the top. */
export const smNeedleDepth = (s: SmSim) => (1 + Math.cos(smPhase(s))) / 2;

/** Needle tip, in scene units. */
export const smNeedleTip = (s: SmSim) => SM_NEEDLE_TOP + smNeedleDepth(s) * (SM_NEEDLE_BOT - SM_NEEDLE_TOP);

/** Take-up lever lift: 0 down with the needle, 1 up as the stitch is drawn tight. */
export const smTakeUp = (s: SmSim) => {
  const p = smPhase(s);
  return (1 + Math.cos(p - SM_TAKEUP_AT)) / 2;
};

/** The phase at which the take-up lever is at the top of its travel. */
export const SM_TAKEUP_AT = TAU * 0.82;

/** Hook angle: geared one to one, with the offset that puts its tip at the needle when it catches. */
export const smHookAngle = (s: SmSim) => smPhase(s) + smHookOffset();

/** Where the hook's tip points at the catch phase, measured from the hook centre. */
function smHookOffset() {
  // The tip has to be pointing up at the needle at the catch phase.
  return -Math.PI / 2 - SM_CATCH;
}

/** The hook tip's direction at the catch phase, and the direction to the needle. */
export const smHookTipAngle = (s: SmSim) => smHookAngle(s);
export const smNeedleBearing = Math.atan2(-1, 0); // straight up from the hook

/** How far the feed dogs are up, 0 to 1: they only lift inside the carry window. */
export function smFeedHeight(s: SmSim): number {
  const p = smPhase(s) / TAU;
  if (p < SM_FEED_FROM || p > SM_FEED_TO) return 0;
  const u = (p - SM_FEED_FROM) / (SM_FEED_TO - SM_FEED_FROM);
  return Math.sin(u * Math.PI);
}

/** How much of this stitch's step the cloth has taken, 0 to 1. */
export function smFeedCarry(s: SmSim): number {
  const p = smPhase(s) / TAU;
  if (p <= SM_FEED_FROM) return 0;
  if (p >= SM_FEED_TO) return 1;
  const u = (p - SM_FEED_FROM) / (SM_FEED_TO - SM_FEED_FROM);
  return u * u * (3 - 2 * u);
}

/** How far the cloth has travelled, scene units. One stitch length per revolution. */
export const smClothTravel = (s: SmSim) => SM_PITCH * (Math.floor(s.theta / TAU) + smFeedCarry(s));

/** The loop under the plate: what it is doing, how big, and where round the hook. */
export type SmLoop = { stage: 'none' | 'forming' | 'carried' | 'drawing'; size: number; angle: number };
export function smLoop(s: SmSim): SmLoop {
  const p = smPhase(s) / TAU;
  const catchAt = SM_CATCH / TAU;
  if (p < 0.03) return { stage: 'none', size: 0, angle: 0 };
  if (p < catchAt) {
    const u = (p - 0.03) / (catchAt - 0.03);
    return { stage: 'forming', size: u, angle: 0 };
  }
  if (p < SM_FEED_TO - 0.02) {
    const u = (p - catchAt) / (SM_FEED_TO - 0.02 - catchAt);
    return { stage: 'carried', size: 1, angle: u * TAU };
  }
  const u = clamp((p - (SM_FEED_TO - 0.02)) / (1 - (SM_FEED_TO - 0.02)), 0, 1);
  return { stage: 'drawing', size: 1 - u, angle: TAU };
}

/** Turn the wheel by hand: only forward, the way a handwheel goes. */
export function smGrab(s: SmSim) {
  s.held = true;
  s.touched = 'turned the handwheel';
}

export function smDrag(s: SmSim, dTheta: number, dt = 1 / 60) {
  if (dTheta <= 0) return;
  s.theta += Math.min(dTheta, 1.2);
  // The wheel keeps the speed of the hand that turned it, up to its cap.
  const rate = dTheta / Math.max(1 / 240, dt);
  s.omega = Math.min(SM_OMEGA_MAX, 0.55 * s.omega + 0.45 * rate);
  s.stitches = Math.floor(s.theta / TAU);
}

/** Let go: the wheel carries on under its own weight and coasts down. */
export function smRelease(s: SmSim) {
  s.held = false;
}

/** One physics step. */
export function smStep(s: SmSim, dt: number) {
  const step = Math.min(0.1, Math.max(0, dt));
  if (!s.held) {
    if (Math.abs(s.omega) > 1e-4) {
      const dec = SM_WHEEL_K * Math.sign(s.omega) + SM_WHEEL_C * s.omega;
      s.omega -= dec * step;
      if (Math.sign(s.omega) !== Math.sign(dec) || Math.abs(s.omega) < 1e-3) s.omega = 0;
      s.omega = clamp(s.omega, 0, SM_OMEGA_MAX);
      s.theta += s.omega * step;
    }
  }
  s.stitches = Math.floor(s.theta / TAU);
  s.t += step;
}

/** The last few stitches, newest nearest the needle, for drawing the seam. */
export function smSeam(s: SmSim, count = 14): number[] {
  const out: number[] = [];
  const travel = smClothTravel(s);
  for (let i = 0; i < count; i++) out.push(travel - i * SM_PITCH);
  return out;
}

/** What the machine is doing, for a screen reader or a caption. */
export function smDescribe(s: SmSim): string {
  const loop = smLoop(s);
  const p = smPhase(s) / TAU;
  const part =
    p < 0.03
      ? 'Needle down, taking the thread through the cloth.'
      : loop.stage === 'forming'
        ? 'The needle is rising and the loop is standing off the eye.'
        : loop.stage === 'carried'
          ? 'The hook has the loop and is carrying it round the bobbin.'
          : 'The take-up lever is drawing the stitch tight.';
  return `${s.stitches} stitch${s.stitches === 1 ? '' : 'es'} sewn. ${part}`;
}
