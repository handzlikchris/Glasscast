import { describe, expect, it } from 'vitest';
import {
  AIM_PX_PER_DEG,
  WristDrag,
  multiply,
  nextAimLevel,
  parseAimLevel,
  toW3C,
  wristTurn,
  type Quat,
  type Vec3,
} from './wrist';

const about = (axis: Vec3, deg: number): Quat => {
  const half = (deg * Math.PI) / 360;
  const s = Math.sin(half);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(half)];
};
const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const Z: Vec3 = [0, 0, 1];
/** Forearm level, pointing along world +Y. */
const LEVEL: Quat = [0, 0, 0, 1];
// As the band reports it, mirrored: pointing right is counter-clockwise from above (+Z).
const right = (deg: number) => about(Z, deg);
const up = (deg: number) => about(X, deg);

describe('toW3C', () => {
  it('reorders w-first readings, which is also the order when the glasses do not say', () => {
    expect(toW3C([1, 2, 3, 4], 'wxyz')).toEqual([2, 3, 4, 1]);
    expect(toW3C([1, 2, 3, 4], undefined)).toEqual([2, 3, 4, 1]);
    expect(toW3C([1, 2, 3, 4], 'xyzw')).toEqual([1, 2, 3, 4]);
  });

  it('refuses missing, empty and broken readings', () => {
    expect(toW3C(null, 'xyzw')).toBeNull();
    expect(toW3C([0, 0, 0], 'xyzw')).toBeNull();
    expect(toW3C([0, 0, 0, 0], 'xyzw')).toBeNull();
    expect(toW3C([NaN, 0, 0, 1], 'xyzw')).toBeNull();
  });
});

describe('wristTurn', () => {
  it('reads pointing right, up and twisting clockwise', () => {
    expect(wristTurn(LEVEL, right(10)).right).toBeCloseTo(10);
    expect(wristTurn(LEVEL, up(10)).down).toBeCloseTo(-10);
    expect(wristTurn(LEVEL, about(Y, 10)).twist).toBeCloseTo(10);
    expect(wristTurn(LEVEL, about(Y, -10)).twist).toBeCloseTo(-10);
  });

  it('is the same from any starting pose: heading, tilt and turned-over wrist', () => {
    const pose = (tilt: number) => multiply(multiply(right(120), up(tilt)), about(Y, 70));
    const raised = wristTurn(pose(35), pose(45));
    expect(raised.down).toBeCloseTo(-10);
    expect(raised.right).toBeCloseTo(0);
    const turned = wristTurn(pose(0), multiply(right(8), pose(0)));
    expect(turned.right).toBeCloseTo(8);
    expect(turned.down).toBeCloseTo(0);
  });

  it('aiming does not move when the wrist only twists', () => {
    const t = wristTurn(up(20), multiply(up(20), about(Y, 60)));
    expect(t.right).toBeCloseTo(0);
    expect(t.down).toBeCloseTo(0);
    expect(t.twist).toBeCloseTo(60);
  });

  it('is the same for a quaternion and its negative', () => {
    const q = about(Y, 10).map((c) => -c) as Quat;
    expect(wristTurn(LEVEL, q).twist).toBeCloseTo(10);
  });

  it('still measures the movement with the forearm hanging straight down', () => {
    const down = up(-90);
    const t = wristTurn(down, multiply(up(10), down));
    expect(Math.hypot(t.right, t.down)).toBeCloseTo(10);
  });
});

describe('WristDrag', () => {
  const PX = 16;
  /** Readings every 16 ms after the grace, turning evenly to `deg`, then held there for a second. */
  const play = (drag: WristDrag, pose: (deg: number) => Quat, deg: number) => {
    let t = 300;
    for (let i = 0; i <= 30; i++) drag.reading(pose((deg * i) / 30), (t += 16));
    for (let i = 0; i < 60; i++) drag.reading(pose(deg), (t += 16));
    return drag.offsetAt(t);
  };
  const started = () => {
    const drag = new WristDrag(0, 200, PX);
    drag.reading(LEVEL, 10);
    return drag;
  };

  it('moves by the angle turned since the pinch, less the dead zone', () => {
    const { x, y } = play(started(), right, 10);
    expect(x).toBeGreaterThan(8 * PX);
    expect(x).toBeLessThan(9.1 * PX);
    expect(y).toBeCloseTo(0);
  });

  it('turning the forearm over moves nothing', () => {
    const { x, y } = play(started(), (d) => about(Y, d), 40);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(0);
  });

  it('turning back brings the cursor back', () => {
    const drag = started();
    play(drag, right, 10);
    expect(Math.abs(play(drag, (d) => right(10 - d), 9).x)).toBeLessThan(0.5 * PX);
  });

  it('ignores the jerk of the pinch itself and small wobbles', () => {
    const drag = started();
    drag.reading(right(5), 100); // within the grace: the new starting point
    for (let t = 210; t < 1500; t += 16) drag.reading(right(5 + Math.sin(t) * 0.9), t);
    expect(drag.offsetAt(1500)).toEqual({ x: 0, y: 0 });
  });

  it('a sudden flip of the frame is not movement, and it carries on from there', () => {
    const drag = started();
    const before = play(drag, right, 10).x;
    drag.reading(right(-170), 3000);
    expect(drag.offsetAt(3000).x).toBeCloseTo(before);
    drag.reading(right(-170), 3016);
    expect(drag.offsetAt(3016).x).toBeCloseTo(before);
  });

  it('while moving, shows where the wrist is about to be, and runs on only briefly without readings', () => {
    const drag = started();
    const DEG_PER_MS = 0.03;
    let t = 300;
    for (; t < 700; t += 16) drag.reading(right((t - 300) * DEG_PER_MS), t);
    const last = t - 16;
    // Moving began once past the dead zone (the first reading beyond 1 degree).
    const began = 300 + 16 * Math.ceil(1 / DEG_PER_MS / 16);
    const real = (at: number) => (at - began) * DEG_PER_MS * PX;
    const ahead = drag.offsetAt(last).x - real(last);
    expect(ahead).toBeGreaterThan(0);
    expect(ahead).toBeLessThan(30 * DEG_PER_MS * PX);
    expect(drag.offsetAt(last + 16).x).toBeGreaterThan(drag.offsetAt(last).x);
    expect(drag.offsetAt(last + 1000).x).toBe(drag.offsetAt(last + 50).x);
  });

  it('readings that arrive all at once do not throw the cursor', () => {
    const drag = started();
    play(drag, right, 10);
    const before = drag.offsetAt(2000).x;
    for (const d of [10.1, 10.2, 10.3]) drag.reading(right(d), 2000);
    expect(Math.abs(drag.offsetAt(2000).x - before)).toBeLessThan(PX);
  });

  it('says whether the band has spoken', () => {
    const drag = new WristDrag(0, 200, PX);
    expect(drag.heard).toBe(false);
    drag.reading(LEVEL, 5);
    expect(drag.heard).toBe(true);
  });
});

describe('the aim level', () => {
  it('each step is about a quarter more, and after the last comes the first', () => {
    for (let i = 1; i < AIM_PX_PER_DEG.length; i++) {
      expect(AIM_PX_PER_DEG[i] / AIM_PX_PER_DEG[i - 1]).toBeCloseTo(1.25, 1);
    }
    expect([1, 2, 3, 4].map(nextAimLevel)).toEqual([2, 3, 4, 1]);
  });

  it('moves the cursor further for the same turn', () => {
    const at = (pxPerDeg: number) => {
      const drag = new WristDrag(0, 200, pxPerDeg);
      for (let time = 10; time < 2000; time += 16) drag.reading(right(Math.min(10, Math.max(0, time - 300) / 40)), time);
      return drag.offsetAt(2000).x;
    };
    expect(at(AIM_PX_PER_DEG[3]) / at(AIM_PX_PER_DEG[0])).toBeCloseTo(AIM_PX_PER_DEG[3] / AIM_PX_PER_DEG[0]);
  });

  it('falls back to the default for anything that is not a level', () => {
    expect(parseAimLevel('3')).toBe(3);
    for (const bad of [null, '', '0', '5', '2.5', 'aim']) expect(parseAimLevel(bad)).toBe(1);
  });
});
