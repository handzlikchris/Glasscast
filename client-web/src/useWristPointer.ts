// Lets the wristband move a pinch (wrist.ts), for the PC and the phone screen alike. The screens'
// GestureTracker only sees positions: they come from the band from its first reading in the pinch,
// and the glasses' own pinch-drag is ignored. A pinch the band says nothing in (not worn, no
// permission, a laptop) is moved by that drag, so the cursor always moves.
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_GESTURES } from './gestures';
import type { Point } from './geometry';
import { AIM_PX_PER_DEG, WristDrag, loadAimLevel, nextAimLevel, saveAimLevel } from './wrist';
import { WRIST_STATE_SAYS, WristSensor } from './wristSensor';

interface Press {
  id: number;
  startedAt: number;
  /** Where the glasses' pointer was when the band took over. */
  base: Point;
  drag: WristDrag;
  /** What the cursor was last moved to: a release acts there, not where the prediction has got to since. */
  shown: Point | null;
  readings: number;
}

export interface WristPointer {
  /** How far the cursor goes per degree: 1 to 4. */
  level: number;
  /** The bar button: the next level. */
  cycle(): void;
  down(id: number, at: Point, time: number): void;
  /** A pointer event's position during the press: the band's, or the same one if it has none. */
  at(id: number, at: Point): Point;
  /** The band is moving this press, so the glasses' pointer events don't. */
  drives(id: number): boolean;
  end(id: number, time: number): void;
}

export function useWristPointer(move: (id: number, at: Point, time: number) => void, say: (text: string) => void): WristPointer {
  const [level, setLevel] = useState(loadAimLevel);
  const levelRef = useRef(level);
  levelRef.current = level;
  const press = useRef<Press | null>(null);
  const moveRef = useRef(move);
  moveRef.current = move;
  const sayRef = useRef(say);
  sayRef.current = say;

  // The band streams during a session while the page shows; not otherwise (its battery).
  useEffect(() => {
    const sensor = new WristSensor(
      (q, time) => {
        const p = press.current;
        if (!p) return;
        p.readings++;
        p.drag.reading(q, time);
      },
      (state) => {
        // "Looking" and "waiting" pass in a moment and would hide what the button just said.
        if (state !== 'finding' && state !== 'starting') sayRef.current(`aim: ${WRIST_STATE_SAYS[state]}`);
      },
    );
    // Moved on every display frame, between readings too (WristDrag predicts): readings come unevenly.
    let frame = requestAnimationFrame(function draw() {
      frame = requestAnimationFrame(draw);
      const p = press.current;
      if (!p?.drag.heard) return;
      const now = performance.now();
      const offset = p.drag.offsetAt(now);
      const at = { x: p.base.x + offset.x, y: p.base.y + offset.y };
      if (p.shown && Math.hypot(at.x - p.shown.x, at.y - p.shown.y) < 0.1) return;
      p.shown = at;
      moveRef.current(p.id, p.shown, now);
    });
    const follow = () => (document.visibilityState === 'hidden' ? sensor.stop() : sensor.start());
    follow();
    document.addEventListener('visibilitychange', follow);
    return () => {
      document.removeEventListener('visibilitychange', follow);
      cancelAnimationFrame(frame);
      sensor.stop();
    };
  }, []);

  return {
    level,
    cycle() {
      const next = nextAimLevel(levelRef.current);
      setLevel(next);
      saveAimLevel(next);
      sayRef.current(`aim sensitivity ${next} of ${AIM_PX_PER_DEG.length}`);
    },
    down(id, at, time) {
      if (press.current) return;
      const drag = new WristDrag(time, DEFAULT_GESTURES.tapGraceMs ?? 0, AIM_PX_PER_DEG[levelRef.current - 1]);
      press.current = { id, startedAt: time, base: at, drag, shown: null, readings: 0 };
    },
    at(id, at) {
      const p = press.current;
      if (!p || p.id !== id) return at;
      if (!p.drag.heard) {
        p.base = at;
        return at;
      }
      return p.shown ?? p.base;
    },
    drives(id) {
      const p = press.current;
      return p !== null && p.id === id && p.drag.heard;
    },
    end(id, time) {
      const p = press.current;
      if (!p || p.id !== id) return;
      press.current = null;
      // A tap may end before the band speaks; a drag without it deserves a word.
      const held = time - p.startedAt;
      if (held > 500) {
        sayRef.current(p.drag.heard ? `aim: ${Math.round((p.readings / held) * 1000)} readings/s` : 'no wristband reading: moved by hand');
      }
    },
  };
}
