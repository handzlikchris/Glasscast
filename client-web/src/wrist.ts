// The cursor driven by the Neural Band's own orientation instead of the glasses' pinch-drag.
//
// Meta's API (docs: develop/webapps/build/wrist, read 2026-12-02): the band is a W3C
// RelativeOrientationSensor with `sensorId: 'emg-wrist'`. DeviceMotion/DeviceOrientation are the
// head. It's a gravity-referenced quaternion whose heading drifts, so every pinch takes its own
// reference and only the change since then moves the cursor: any starting pose works.
//
// The band sits on the forearm, so it sees where the forearm points and how it twists, not the
// hand bending at the wrist joint. The forearm is a laser pointer (Aim): left/right and up/down,
// and turning it over moves nothing. (Turning it for left/right was tried on the device and dropped.)
// When the band says nothing, the glasses' own pinch-drag moves the cursor, as it used to.
//
// This file is the pure part (tested); useWristPointer.ts connects it to the sensor and a screen.

export type Vec3 = [number, number, number];
/** A unit quaternion in the W3C order, [x, y, z, w]. */
export type Quat = [number, number, number, number];

/**
 * View pixels per degree of forearm: 12 degrees from the middle of the view to an edge. Picked by the
 * user on the device (2026-12-02) from 16, 20, 25, 31 and 39.
 */
export const AIM_PX_PER_DEG = 25;

// ---- quaternions ----

/** A reading in the W3C order. Current glasses builds send w first; newer ones say which they use. */
export function toW3C(q: ArrayLike<number> | null | undefined, order: string | undefined): Quat | null {
  if (!q || q.length < 4) return null;
  const out: Quat = order === 'xyzw' ? [q[0], q[1], q[2], q[3]] : [q[1], q[2], q[3], q[0]];
  const length = Math.hypot(...out);
  return Number.isFinite(length) && length > 0.5 ? out : null;
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

export function rotate(q: Quat, v: Vec3): Vec3 {
  const u: Vec3 = [q[0], q[1], q[2]];
  const t = cross(u, v).map((c) => 2 * c) as Vec3;
  const c = cross(u, t);
  return [v[0] + q[3] * t[0] + c[0], v[1] + q[3] * t[1] + c[1], v[2] + q[3] * t[2] + c[2]];
}

export function multiply(a: Quat, b: Quat): Quat {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}

const inverse = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

// The band's frame: +Y runs along the forearm. World: +Z is up.
const FOREARM: Vec3 = [0, 1, 0];
const ACROSS: Vec3 = [1, 0, 0];
const UP: Vec3 = [0, 0, 1];
/** Below this (forearm within ~17° of vertical) "level and to the right of the forearm" means nothing. */
const MIN_LEVEL = 0.3;

const DEG = 180 / Math.PI;

/** How far the wrist turned since a reference, in degrees: right, down (as on a screen) and twisted clockwise. */
export interface WristTurn {
  right: number;
  down: number;
  twist: number;
}

export function wristTurn(reference: Quat, now: Quat): WristTurn {
  const forward = rotate(reference, FOREARM);
  let right = cross(forward, UP);
  const level = Math.hypot(...right);
  // Forearm hanging down or straight up: use the band's own across-axis instead.
  right = level < MIN_LEVEL ? rotate(reference, ACROSS) : (right.map((c) => c / level) as Vec3);
  const up = cross(right, forward);

  const direction = rotate(now, FOREARM);
  const r = dot(direction, right);
  const f = dot(direction, forward);

  const relative = multiply(inverse(reference), now);
  let twist = 2 * Math.atan2(relative[1], relative[3]) * DEG;
  if (twist > 180) twist -= 360;
  if (twist <= -180) twist += 360;

  // Sideways comes mirrored from the band: pointing left read as right on the device (2026-12-02).
  // The runtime mirrors its frame for one of the wrists, so the other wrist may need the opposite.
  return { right: -Math.atan2(r, f) * DEG, down: -Math.atan2(dot(direction, up), Math.hypot(r, f)) * DEG, twist };
}

// ---- one pinch ----

/** Degrees the wrist may wander in a pinch before it counts as moving: holding still must stay possible. */
export const STILL_DEG = 1.2;
/** More than this between two readings is the band's frame settling (it mirrors for the wrist), not you. */
const JUMP_DEG = 45;

/**
 * Smoothing: steady when slow, next to none when quick. A hand at rest trembles about 9 times a
 * second, which shows as jitter at these sensitivities, so "quick" is judged over a whole tremble
 * (TREMOR_MS), where it cancels out: only meant movement loosens the smoothing and is predicted.
 * A filter's lag is 1/(2π·cutoff), and the prediction makes up for it while moving.
 */
const MIN_CUTOFF_HZ = 1.2;
const CUTOFF_PER_DEG_S = 0.5;
const TREMOR_MS = 110;
/** The speed used to predict is the slope over this long: readings come over Bluetooth, unevenly. */
const SPEED_OVER_MS = 60;
/**
 * The cursor is drawn where the wrist is about to be: this makes up for the band's radio and the
 * display. More would overshoot visibly when the hand stops.
 */
const LEAD_MS = 25;
/** Around this speed (degrees/s) prediction fades in: on a small movement it would only add jitter. */
const PREDICT_FROM_DEG_S = 10;
/** Without a new reading, the cursor runs on for at most this long. */
const COAST_MS = 50;

interface Offset {
  x: number;
  y: number;
}

/**
 * Where the pinch has moved to, in view pixels from where it started, from the band's readings.
 * Nothing moves during the pinch's grace (a tap's jerk) or within STILL_DEG of there; from then on
 * it's the angle times a fixed factor, so turning back brings the cursor back.
 */
export class WristDrag {
  private reference: Quat | null = null;
  private last: Quat | null = null;
  private lastTime = 0;
  private moving = false;
  /** Degrees since the reference: smoothed, and the speed to predict with (per second; 0 when nearly still). */
  private turned: Offset = { x: 0, y: 0 };
  private speed: Offset = { x: 0, y: 0 };
  /** The filter's current lag (ms), which the prediction makes up for. */
  private lag: Offset = { x: 0, y: 0 };
  private recent: { time: number; x: number; y: number }[] = [];
  /** Pixels from earlier references (a jump takes a new one). */
  private base: Offset = { x: 0, y: 0 };

  constructor(
    private readonly startedAt: number,
    private readonly graceMs: number,
  ) {}

  /** The band has spoken during this pinch. */
  get heard(): boolean {
    return this.last !== null;
  }

  /** It's a movement, not a tap or a hold: past the dead zone. */
  get moved(): boolean {
    return this.moving;
  }

  reading(q: Quat, time: number): void {
    const previous = this.last;
    this.last = q;
    if (!this.reference || time - this.startedAt < this.graceMs) return this.restart(q, time);
    if (previous) {
      const step = wristTurn(previous, q);
      if (Math.max(Math.abs(step.right), Math.abs(step.down), Math.abs(step.twist)) > JUMP_DEG) return this.restart(q, time);
    }

    const turn = wristTurn(this.reference, q);
    const now: Offset = { x: turn.right, y: turn.down };
    if (!this.moving) {
      if (Math.hypot(now.x, now.y) > STILL_DEG) {
        // Moving: count from here, so the cursor doesn't jump by the dead zone.
        this.restart(q, time);
        this.moving = true;
      }
      return;
    }

    const dt = Math.max(0, time - this.lastTime) / 1000;
    this.lastTime = time;
    this.recent.push({ time, ...now });
    while (this.recent.length > 2 && time - this.recent[0].time > TREMOR_MS) this.recent.shift();
    const latest = this.recent.filter((r) => time - r.time <= SPEED_OVER_MS);
    for (const axis of ['x', 'y'] as const) {
      // Each axis on its own: going sideways leaves up and down steady.
      const meant = Math.abs(slope(this.recent, axis));
      this.speed[axis] = slope(latest, axis) * (meant ** 2 / (meant ** 2 + PREDICT_FROM_DEG_S ** 2));
      const tau = 1 / (2 * Math.PI * (MIN_CUTOFF_HZ + CUTOFF_PER_DEG_S * meant));
      this.lag[axis] = tau * 1000;
      this.turned[axis] += (dt / (dt + tau)) * (now[axis] - this.turned[axis]);
    }
  }

  /** The pinch's movement as it should be shown at [time]: on every display frame, not per reading. */
  offsetAt(time: number): Offset {
    const since = Math.min(COAST_MS, Math.max(0, time - this.lastTime));
    const on = (axis: 'x' | 'y') =>
      this.base[axis] + (this.turned[axis] + (this.speed[axis] * (since + LEAD_MS + this.lag[axis])) / 1000) * AIM_PX_PER_DEG;
    return { x: on('x'), y: on('y') };
  }

  private restart(q: Quat, time: number): void {
    // Whatever was turned so far stays; the next degrees count from here.
    this.base = { x: this.base.x + this.turned.x * AIM_PX_PER_DEG, y: this.base.y + this.turned.y * AIM_PX_PER_DEG };
    this.reference = q;
    this.lastTime = time;
    this.turned = { x: 0, y: 0 };
    this.speed = { x: 0, y: 0 };
    this.lag = { x: 0, y: 0 };
    this.recent = [{ time, x: 0, y: 0 }];
  }
}

/** Degrees per second: the straight line through the recent readings. */
function slope(points: { time: number; x: number; y: number }[], axis: 'x' | 'y'): number {
  const n = points.length;
  const t = points.reduce((sum, p) => sum + p.time, 0) / n;
  const v = points.reduce((sum, p) => sum + p[axis], 0) / n;
  let up = 0;
  let across = 0;
  for (const p of points) {
    up += (p.time - t) * (p[axis] - v);
    across += (p.time - t) ** 2;
  }
  // Readings that came all at once say nothing about speed.
  return across < 25 ? 0 : (up / across) * 1000;
}
