// A diagnostic screen: what the glasses' page receives from its sensors and from a pinch-drag.
//
// WRIST is the Neural Band itself (wristSensor.ts): how far the forearm turned since the last pinch,
// with two dots moved by it, A as Aim and T as Twist would move the cursor. orient and motion are
// the glasses, so the head (Meta's docs, develop/webapps/build/wrist).
//
// It shows the live values, and after each pinch how far each one moved during it (the numbers
// to read out). Swipe left leaves. Nothing is sent anywhere.
import { useEffect, useRef, useState } from 'react';
import { AIM_PX_PER_DEG, TWIST_PX_PER_DEG, wristTurn, type Quat } from './wrist';
import { WRIST_STATE_SAYS, WristSensor, type WristState } from './wristSensor';

type Values = Record<string, number | string | boolean | null>;

const round = (v: unknown): number | string | boolean | null =>
  typeof v === 'number' ? Math.round(v * 10) / 10 : typeof v === 'string' || typeof v === 'boolean' ? v : v == null ? null : String(v);

/** A dot this far from the middle of the view, kept on it. */
function place(dot: HTMLDivElement | null, x: number, y: number) {
  const at = (v: number) => Math.round(Math.min(285, Math.max(-285, v)));
  if (dot) dot.style.transform = `translate(${at(x)}px, ${at(y)}px)`;
}

export function SensorProbe({ onLeave }: { onLeave(): void }) {
  const live = useRef<Values>({});
  const counts = useRef<Record<string, number>>({});
  /** Each numeric value's range during the current pinch. */
  const during = useRef<Record<string, { min: number; max: number }> | null>(null);
  const [, redraw] = useState(0);
  const [lastPinch, setLastPinch] = useState<[string, number][]>([]);
  const [started, setStarted] = useState(false);
  const [wrist, setWrist] = useState<WristState | null>(null);
  const aimDot = useRef<HTMLDivElement>(null);
  const twistDot = useRef<HTMLDivElement>(null);

  const put = (prefix: string, values: Values) => {
    counts.current[prefix] = (counts.current[prefix] ?? 0) + 1;
    for (const [k, v] of Object.entries(values)) {
      const key = `${prefix}.${k}`;
      live.current[key] = v;
      const range = during.current;
      if (range && typeof v === 'number') {
        const r = range[key];
        range[key] = r ? { min: Math.min(r.min, v), max: Math.max(r.max, v) } : { min: v, max: v };
      }
    }
  };

  useEffect(() => {
    const orient = (e: DeviceOrientationEvent) =>
      put(e.type === 'deviceorientationabsolute' ? 'orientAbs' : 'orient', {
        alpha: round(e.alpha), beta: round(e.beta), gamma: round(e.gamma), absolute: e.absolute,
      });
    const motion = (e: DeviceMotionEvent) =>
      put('motion', {
        rotA: round(e.rotationRate?.alpha), rotB: round(e.rotationRate?.beta), rotG: round(e.rotationRate?.gamma),
        gx: round(e.accelerationIncludingGravity?.x), gy: round(e.accelerationIncludingGravity?.y), gz: round(e.accelerationIncludingGravity?.z),
        interval: round(e.interval),
      });
    // Degrees since the last pinch began (or the first reading).
    let reference: Quat | null = null;
    const band = new WristSensor((q) => {
      reference ??= q;
      const turn = wristTurn(reference, q);
      put('wrist', { right: round(turn.right), down: round(turn.down), twist: round(turn.twist) });
      const y = turn.down * AIM_PX_PER_DEG;
      place(aimDot.current, turn.right * AIM_PX_PER_DEG, y);
      place(twistDot.current, turn.twist * TWIST_PX_PER_DEG, y);
    }, setWrist);
    band.start();
    const pointer = (e: PointerEvent) => {
      if (e.type === 'pointerdown') {
        reference = null;
        for (const k of ['right', 'down', 'twist']) if (`wrist.${k}` in live.current) live.current[`wrist.${k}`] = 0;
      }
      put('pointer', {
        type: e.type, pointerType: e.pointerType, id: e.pointerId, x: round(e.clientX), y: round(e.clientY),
        mx: round(e.movementX), my: round(e.movementY), pressure: round(e.pressure), tiltX: round(e.tiltX), tiltY: round(e.tiltY),
        twist: round(e.twist), altitude: round((e as PointerEvent & { altitudeAngle?: number }).altitudeAngle),
        azimuth: round((e as PointerEvent & { azimuthAngle?: number }).azimuthAngle), w: round(e.width), h: round(e.height), buttons: e.buttons,
      });
      if (e.type === 'pointerdown') {
        during.current = {};
        // Seed the ranges with where every value is at the start of the pinch.
        for (const [k, v] of Object.entries(live.current)) if (typeof v === 'number') during.current[k] = { min: v, max: v };
      } else if (e.type === 'pointerup' || e.type === 'pointercancel') {
        const range = during.current ?? {};
        during.current = null;
        setLastPinch(
          Object.entries(range)
            .map(([k, r]): [string, number] => [k, Math.round((r.max - r.min) * 10) / 10])
            .filter(([k, d]) => d > 0 && !k.startsWith('pointer.id'))
            .sort((a, b) => b[1] - a[1]),
        );
      }
    };
    const key = (e: KeyboardEvent) => {
      put('key', { key: e.key });
      if (e.key === 'ArrowLeft') onLeave();
    };
    const pads = setInterval(() => {
      const list = navigator.getGamepads?.() ?? [];
      const pads = Array.from(list).filter((p): p is Gamepad => p !== null);
      live.current['gamepads'] = pads.length;
      pads.forEach((p, i) => p.axes.forEach((a, j) => (live.current[`gamepad${i}.axis${j}`] = round(a))));
      redraw((n) => n + 1);
    }, 200);
    window.addEventListener('deviceorientation', orient);
    window.addEventListener('deviceorientationabsolute', orient as EventListener);
    window.addEventListener('devicemotion', motion);
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerrawupdate']) window.addEventListener(t, pointer as EventListener);
    window.addEventListener('keydown', key);
    return () => {
      clearInterval(pads);
      band.stop();
      window.removeEventListener('deviceorientation', orient);
      window.removeEventListener('deviceorientationabsolute', orient as EventListener);
      window.removeEventListener('devicemotion', motion);
      for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'pointerrawupdate']) window.removeEventListener(t, pointer as EventListener);
      window.removeEventListener('keydown', key);
    };
  }, [onLeave]);

  /** iOS-style permission, where it exists; it needs the pinch's user activation. */
  const start = () => {
    setStarted(true);
    type WithPermission = { requestPermission?: () => Promise<string> };
    for (const C of [DeviceOrientationEvent, DeviceMotionEvent] as unknown as WithPermission[]) {
      C.requestPermission?.().then((r) => put('permission', { result: r }), (e) => put('permission', { error: String(e) }));
    }
  };

  const groups = new Map<string, string[]>();
  for (const [k, v] of Object.entries(live.current)) {
    const g = k.split('.')[0];
    groups.set(g, [...(groups.get(g) ?? []), `${k.slice(g.length + 1) || k} ${v}`]);
  }

  return (
    <main className="probe" onPointerDown={() => !started && start()} style={{ touchAction: 'none' }}>
      <h2>Sensors · swipe left to leave</h2>
      <p className="probe-hint">A pinch centres the dots. Then point your forearm around (A), or turn it like a key (T).</p>
      <div className="probe-last">
        <b>Last pinch moved:</b>{' '}
        {lastPinch.length === 0 ? '(pinch once)' : lastPinch.slice(0, 10).map(([k, d]) => `${k} ${d}`).join(' · ')}
      </div>
      <div className="probe-row probe-wrist">
        <b>WRIST ({counts.current.wrist ?? 0})</b> {wrist ? WRIST_STATE_SAYS[wrist] : ''} {(groups.get('wrist') ?? []).join(' · ')}
      </div>
      <div ref={aimDot} className="probe-dot">A</div>
      <div ref={twistDot} className="probe-dot twist">T</div>
      {[...groups].filter(([g]) => g !== 'wrist').map(([g, rows]) => (
        <div key={g} className="probe-row">
          <b>
            {g} ({counts.current[g] ?? 0})
          </b>{' '}
          {rows.join(' · ')}
        </div>
      ))}
    </main>
  );
}
