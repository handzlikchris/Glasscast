// The cursor driven by the Neural Band's own orientation instead of the glasses' pinch-drag.
//
// Meta's API (docs: develop/webapps/build/wrist, read 2026-12-02): the band is a W3C
// RelativeOrientationSensor with `sensorId: 'emg-wrist'`. DeviceMotion/DeviceOrientation are the
// head. It's a gravity-referenced quaternion whose heading drifts, so every pinch takes its own
// reference and only the change since then moves the cursor: any starting pose works.
//
// The band sits on the forearm, so it sees where the forearm points and how it twists, not the
// hand bending at the wrist joint. Hence two styles to choose from:
//   aim    the forearm as a laser pointer: left/right and up/down
//   twist  turning the forearm moves left/right, tilting it up/down
//   arm    the glasses' own pinch-drag, as before (and whenever the band says nothing)
//
// This file is the pure part (tested); useWristPointer.ts connects it to the sensor and a screen.

export type Vec3 = [number, number, number];
/** A unit quaternion in the W3C order, [x, y, z, w]. */
export type Quat = [number, number, number, number];

export const POINT_STYLES = ['arm', 'aim', 'twist'] as const;
export type PointStyle = (typeof POINT_STYLES)[number];
export const POINT_LABEL: Record<PointStyle, string> = { arm: 'Arm', aim: 'Aim', twist: 'Twist' };
export const POINT_SAYS: Record<PointStyle, string> = {
  arm: 'pinch and move your hand',
  aim: 'pinch and point your forearm',
  twist: 'pinch, turn your forearm left/right, tilt it up/down',
};

const STORAGE_KEY = 'glasses.pointBy';

export function nextPointStyle(style: PointStyle): PointStyle {
  return POINT_STYLES[(POINT_STYLES.indexOf(style) + 1) % POINT_STYLES.length];
}

export function parsePointStyle(stored: string | null): PointStyle {
  return POINT_STYLES.find((s) => s === stored) ?? 'arm';
}

export function loadPointStyle(): PointStyle {
  try {
    return parsePointStyle(localStorage.getItem(STORAGE_KEY));
  } catch {
    return 'arm';
  }
}

export function savePointStyle(style: PointStyle): void {
  try {
    localStorage.setItem(STORAGE_KEY, style);
  } catch {
    // No storage: it just won't be remembered.
  }
}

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

  return { right: Math.atan2(r, f) * DEG, down: -Math.atan2(dot(direction, up), Math.hypot(r, f)) * DEG, twist };
}

// ---- one pinch ----

/** View pixels per degree. The view is 600 px: about ±19° of aim, ±33° of twist, from edge to edge. */
export const AIM_PX_PER_DEG = 16;
export const TWIST_PX_PER_DEG = 9;
/** Degrees the wrist may wander in a pinch before it counts as moving: holding still must stay possible. */
export const STILL_DEG = 1;
/** More than this between two readings is the band's frame settling (it mirrors for the wrist), not you. */
const JUMP_DEG = 45;

/** One Euro filter settings: steady when slow (no jitter on a target), little lag when quick. */
const MIN_CUTOFF_HZ = 2;
const CUTOFF_PER_DEG_S = 0.2;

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
  private turned: Offset = { x: 0, y: 0 };
  private speed: Offset = { x: 0, y: 0 };
  private raw: Offset = { x: 0, y: 0 };
  /** Pixels from earlier references (a jump takes a new one). */
  private base: Offset = { x: 0, y: 0 };
  offset: Offset = { x: 0, y: 0 };

  constructor(
    private readonly style: Exclude<PointStyle, 'arm'>,
    private readonly startedAt: number,
    private readonly graceMs: number,
  ) {}

  /** The band has spoken during this pinch. */
  get heard(): boolean {
    return this.last !== null;
  }

  reading(q: Quat, time: number): Offset {
    const previous = this.last;
    this.last = q;
    if (!this.reference || time - this.startedAt < this.graceMs) return this.restart(q, time);
    if (previous) {
      const step = wristTurn(previous, q);
      if (Math.max(Math.abs(step.right), Math.abs(step.down), Math.abs(step.twist)) > JUMP_DEG) return this.restart(q, time);
    }

    const turn = wristTurn(this.reference, q);
    const now: Offset = { x: this.style === 'aim' ? turn.right : turn.twist, y: turn.down };
    if (!this.moving) {
      if (Math.hypot(now.x, now.y) > STILL_DEG) {
        // Moving: count from here, so the cursor doesn't jump by the dead zone.
        this.moving = true;
        return this.restart(q, time);
      }
      this.lastTime = time;
      return this.offset;
    }

    const dt = Math.max(0.001, (time - this.lastTime) / 1000);
    this.lastTime = time;
    for (const axis of ['x', 'y'] as const) {
      const speed = (now[axis] - this.raw[axis]) / dt;
      this.speed[axis] += blend(1, dt) * (speed - this.speed[axis]);
      const cutoff = MIN_CUTOFF_HZ + CUTOFF_PER_DEG_S * Math.abs(this.speed[axis]);
      this.turned[axis] += blend(cutoff, dt) * (now[axis] - this.turned[axis]);
    }
    this.raw = now;
    this.offset = {
      x: this.base.x + this.turned.x * (this.style === 'aim' ? AIM_PX_PER_DEG : TWIST_PX_PER_DEG),
      y: this.base.y + this.turned.y * AIM_PX_PER_DEG,
    };
    return this.offset;
  }

  private restart(q: Quat, time: number): Offset {
    this.reference = q;
    this.lastTime = time;
    this.turned = { x: 0, y: 0 };
    this.raw = { x: 0, y: 0 };
    this.speed = { x: 0, y: 0 };
    this.base = this.offset;
    return this.offset;
  }
}

/** A low-pass filter's share of the new value, for a cutoff frequency and time step. */
function blend(cutoffHz: number, dt: number): number {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return dt / (dt + tau);
}
