// Lets the wristband move a pinch (wrist.ts), for the PC and the phone screen alike. The screens'
// GestureTracker only sees positions: with Aim on, they come from the band from its first
// reading in the pinch, and the glasses' own pinch-drag is ignored. A pinch the band says nothing
// in works as before (Arm), so the cursor always moves.
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_GESTURES } from './gestures';
import type { Point } from './geometry';
import { POINT_LABEL, POINT_SAYS, WristDrag, loadPointStyle, nextPointStyle, savePointStyle, type PointStyle } from './wrist';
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
  style: PointStyle;
  /** The bar button: Arm or Aim. */
  cycle(): void;
  down(id: number, at: Point, time: number): void;
  /** A pointer event's position during the press: the band's, or the same one if it has none. */
  at(id: number, at: Point): Point;
  /** The band is moving this press, so the glasses' pointer events don't. */
  drives(id: number): boolean;
  end(id: number, time: number): void;
}

export function useWristPointer(move: (id: number, at: Point, time: number) => void, say: (text: string) => void): WristPointer {
  const [style, setStyle] = useState<PointStyle>(loadPointStyle);
  const styleRef = useRef(style);
  styleRef.current = style;
  const press = useRef<Press | null>(null);
  const moveRef = useRef(move);
  moveRef.current = move;
  const sayRef = useRef(say);
  sayRef.current = say;

  // The band streams while Aim is on and the page shows; not otherwise (its battery).
  const on = style !== 'arm';
  useEffect(() => {
    if (!on) return;
    const sensor = new WristSensor(
      (q, time) => {
        const p = press.current;
        if (!p) return;
        p.readings++;
        p.drag.reading(q, time);
      },
      (state) => {
        // "Looking" and "waiting" pass in a moment and would hide what the button just said.
        if (state !== 'finding' && state !== 'starting') sayRef.current(`${POINT_LABEL[styleRef.current]}: ${WRIST_STATE_SAYS[state]}`);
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
  }, [on]);

  return {
    style,
    cycle() {
      const next = nextPointStyle(styleRef.current);
      setStyle(next);
      savePointStyle(next);
      sayRef.current(`${POINT_LABEL[next]}: ${POINT_SAYS[next]}`);
    },
    down(id, at, time) {
      if (press.current || styleRef.current === 'arm') return;
      const drag = new WristDrag(time, DEFAULT_GESTURES.tapGraceMs ?? 0);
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
        sayRef.current(p.drag.heard ? `aim: ${Math.round((p.readings / held) * 1000)} readings/s` : 'no wristband reading: moved by arm');
      }
    },
  };
}
