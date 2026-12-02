// The action grid (architecture/app-profiles.md, "The action grid"): Back from the view opens a 3×3
// grid of actions under the bar, focus in the middle; swipes move, a pinch presses.
// Always 3×3, so every grid is laid out the same way (user's choice, 2026-12-01): the main action
// in the centre (no swipe), the next four at the sides (one swipe), the rest in the corners (two).
// Every app has one (2026-12-02): its profile's actions, or Apps in the centre without any; and in
// the bottom left always the same: Back, or Hide keyboard while the phone's keyboard is up.
// Pure: PhoneScreen holds where the focus is.
import type { PhoneNav } from '../phoneProtocol';
import type { Swipe } from '../swipes';
import type { AppProfile, ProfileAction } from './profile';

/** A place in the grid, named from the centre. */
export type GridCell = 'centre' | 'up' | 'right' | 'down' | 'left' | 'upLeft' | 'upRight' | 'downLeft' | 'downRight';

/** A profile's action, or one of the phone's own (Back, Apps). */
export type GridDoes = ProfileAction | { nav: PhoneNav };

export interface GridAction {
  /** What the cell says ("Mic / Send"). Short: the cell is about 150 px wide. */
  label: string;
  /** A symbol over the label (the glasses' font may lack some: check them on the device). */
  icon?: string;
  action: GridDoes;
}

export type ActionGrid = Partial<Record<GridCell, GridAction>>;

/** The cells row by row, top-left first: index = row * 3 + column. */
export const GRID_CELLS: readonly GridCell[] = [
  'upLeft', 'up', 'upRight',
  'left', 'centre', 'right',
  'downLeft', 'down', 'downRight',
];

/** Where to look for the first action when the centre is empty: by swipes needed, as profiles fill it. */
const FILL_ORDER: readonly GridCell[] = ['centre', 'up', 'right', 'down', 'left', 'upLeft', 'upRight', 'downRight', 'downLeft'];

const STEP: Record<Swipe, { dr: number; dc: number }> = {
  up: { dr: -1, dc: 0 },
  down: { dr: 1, dc: 0 },
  left: { dr: 0, dc: -1 },
  right: { dr: 0, dc: 1 },
};

/** The profile has a grid with at least one action. */
export const hasGrid = (profile: AppProfile | null | undefined): boolean =>
  !!profile?.grid && Object.values(profile.grid).some(Boolean);

/** The cell that is the same in every app; a profile's own grid leaves it empty. */
export const SYSTEM_CELL: GridCell = 'downLeft';

export const systemAction = (keyboard: boolean): GridAction =>
  keyboard
    ? { label: 'Hide keyboard', icon: '↓', action: { nav: 'hideKeyboard' } }
    : { label: 'Back', icon: '←', action: { nav: 'back' } };

/** An app without actions of its own: Apps in the centre, so Back then a pinch is still the app overview. */
const PLAIN: ActionGrid = { centre: { label: 'Apps', action: { nav: 'recents' } } };

/** The grid Back opens in the app in front. `keyboard`: the phone's keyboard is up. */
export const gridFor = (profile: AppProfile | null | undefined, keyboard: boolean): ActionGrid => ({
  ...(hasGrid(profile) ? profile!.grid : PLAIN),
  [SYSTEM_CELL]: systemAction(keyboard),
});

/** The cell focus starts on: the centre, or the nearest filled one. Null for an empty grid. */
export function gridStart(grid: ActionGrid): GridCell | null {
  return FILL_ORDER.find((cell) => grid[cell]) ?? null;
}

/**
 * Where a swipe goes from `from`: the next filled cell straight that way (empty ones are skipped),
 * else the nearest one that way in another row or column (from the centre, down reaches a lone
 * corner), 'bar' for up with nothing above (the top bar is right over the grid), or null.
 */
export function gridMove(grid: ActionGrid, from: GridCell, swipe: Swipe): GridCell | 'bar' | null {
  const at = GRID_CELLS.indexOf(from);
  const { dr, dc } = STEP[swipe];
  let best: { cell: GridCell; off: number; ahead: number } | null = null;
  GRID_CELLS.forEach((cell, i) => {
    const down = Math.floor(i / 3) - Math.floor(at / 3);
    const right = (i % 3) - (at % 3);
    const ahead = down * dr + right * dc;
    if (!grid[cell] || ahead <= 0) return;
    const off = Math.abs(dr === 0 ? down : right);
    // Straight first, then the nearest; the order of the cells settles a tie (left before right).
    if (!best || Math.sign(off) < Math.sign(best.off) || (Math.sign(off) === Math.sign(best.off) && ahead + off < best.ahead + best.off)) {
      best = { cell, off, ahead };
    }
  });
  return (best as { cell: GridCell } | null)?.cell ?? (swipe === 'up' ? 'bar' : null);
}
