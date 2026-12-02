import { describe, expect, it } from 'vitest';
import {
  AIM_PX_PER_DEG,
  TWIST_PX_PER_DEG,
  WristDrag,
  multiply,
  nextPointStyle,
  parsePointStyle,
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
// Counter-clockwise from above (+Z) is a turn to the left.
const right = (deg: number) => about(Z, -deg);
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
  /** Readings every 16 ms after the grace, turning evenly to `deg`, then held there for a second. */
  const play = (drag: WristDrag, pose: (deg: number) => Quat, deg: number) => {
    let t = 300;
    for (let i = 0; i <= 30; i++) drag.reading(pose((deg * i) / 30), (t += 16));
    for (let i = 0; i < 60; i++) drag.reading(pose(deg), (t += 16));
    return drag.offset;
  };
  const started = (style: 'aim' | 'twist') => {
    const drag = new WristDrag(style, 0, 200);
    drag.reading(LEVEL, 10);
    return drag;
  };

  it('aim: moves by the angle turned since the pinch, less the dead zone', () => {
    const { x, y } = play(started('aim'), right, 10);
    expect(x).toBeGreaterThan(8 * AIM_PX_PER_DEG);
    expect(x).toBeLessThan(9.1 * AIM_PX_PER_DEG);
    expect(y).toBeCloseTo(0);
  });

  it('twist: turning the forearm goes sideways, pointing it sideways does nothing', () => {
    const twisted = play(started('twist'), (d) => about(Y, d), 30);
    expect(twisted.x).toBeGreaterThan(27 * TWIST_PX_PER_DEG);
    expect(twisted.y).toBeCloseTo(0);
    expect(play(started('twist'), right, 10).x).toBeCloseTo(0);
    expect(play(started('twist'), up, 10).y).toBeLessThan(-8 * AIM_PX_PER_DEG);
  });

  it('turning back brings the cursor back', () => {
    const drag = started('aim');
    play(drag, right, 10);
    expect(Math.abs(play(drag, (d) => right(10 - d), 9).x)).toBeLessThan(0.5 * AIM_PX_PER_DEG);
  });

  it('ignores the jerk of the pinch itself and small wobbles', () => {
    const drag = started('aim');
    drag.reading(right(5), 100); // within the grace: the new starting point
    for (let t = 210; t < 1500; t += 16) drag.reading(right(5 + Math.sin(t) * 0.9), t);
    expect(drag.offset).toEqual({ x: 0, y: 0 });
  });

  it('a sudden flip of the frame is not movement, and it carries on from there', () => {
    const drag = started('aim');
    const before = play(drag, right, 10).x;
    expect(drag.reading(right(-170), 3000).x).toBe(before);
    expect(drag.reading(right(-170), 3016).x).toBeCloseTo(before);
  });

  it('says whether the band has spoken', () => {
    const drag = new WristDrag('aim', 0, 200);
    expect(drag.heard).toBe(false);
    drag.reading(LEVEL, 5);
    expect(drag.heard).toBe(true);
  });
});

describe('the pointing style', () => {
  it('cycles, and falls back to arm', () => {
    expect(nextPointStyle('arm')).toBe('aim');
    expect(nextPointStyle('twist')).toBe('arm');
    expect(parsePointStyle('twist')).toBe('twist');
    expect(parsePointStyle('nonsense')).toBe('arm');
    expect(parsePointStyle(null)).toBe('arm');
  });
});
