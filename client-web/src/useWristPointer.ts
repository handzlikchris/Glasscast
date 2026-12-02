// Lets the wristband move a pinch (wrist.ts), for the PC and the phone screen alike. The screens'
// GestureTracker only sees positions: with Aim or Twist on, they come from the band from its first
// reading in the pinch, and the glasses' own pinch-drag is ignored. A pinch the band says nothing
// in works as before (Arm), so the cursor always moves.
import { useEffect, useRef, useState } from 'react';
import { DEFAULT_GESTURES } from './gestures';
import type { Point } from './geometry';
import { POINT_LABEL, POINT_SAYS, WristDrag, loadPointStyle, nextPointStyle, savePointStyle, type PointStyle } from './wrist';
import { WRIST_STATE_SAYS, WristSensor } from './wristSensor';

/** The band may read faster than the display shows; the cursor needn't. */
const MOVE_EVERY_MS = 14;

interface Press {
  id: number;
  startedAt: number;
  /** Where the glasses' pointer was when the band took over. */
  base: Point;
  drag: WristDrag;
  movedAt: number;
}

export interface WristPointer {
  style: PointStyle;
  /** The bar button: Arm, Aim, Twist. */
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

  // The band streams while Aim or Twist is on and the page shows; not otherwise (its battery).
  const on = style !== 'arm';
  useEffect(() => {
    if (!on) return;
    const sensor = new WristSensor(
      (q, time) => {
        const p = press.current;
        if (!p) return;
        p.drag.reading(q, time);
        if (time - p.movedAt < MOVE_EVERY_MS) return;
        p.movedAt = time;
        moveRef.current(p.id, positionOf(p), time);
      },
      (state) => {
        // "Looking" and "waiting" pass in a moment and would hide what the button just said.
        if (state !== 'finding' && state !== 'starting') sayRef.current(`${POINT_LABEL[styleRef.current]}: ${WRIST_STATE_SAYS[state]}`);
      },
    );
    const follow = () => (document.visibilityState === 'hidden' ? sensor.stop() : sensor.start());
    follow();
    document.addEventListener('visibilitychange', follow);
    return () => {
      document.removeEventListener('visibilitychange', follow);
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
      const drag = new WristDrag(styleRef.current, time, DEFAULT_GESTURES.tapGraceMs ?? 0);
      press.current = { id, startedAt: time, base: at, drag, movedAt: -Infinity };
    },
    at(id, at) {
      const p = press.current;
      if (!p || p.id !== id) return at;
      if (!p.drag.heard) {
        p.base = at;
        return at;
      }
      return positionOf(p);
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
      if (!p.drag.heard && time - p.startedAt > 500) sayRef.current('no wristband reading: moved by arm');
    },
  };
}

function positionOf(p: Press): Point {
  return { x: p.base.x + p.drag.offset.x, y: p.base.y + p.drag.offset.y };
}
