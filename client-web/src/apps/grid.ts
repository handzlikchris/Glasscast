// An app's action grid (architecture/app-profiles.md, "The action grid"): Back from the view opens
// a 3×3 grid of the app's actions under the bar, focus in the middle; swipes move, a pinch presses.
// Always 3×3, so every grid is laid out the same way (user's choice, 2026-12-01): the main action
// in the centre (no swipe), the next four at the sides (one swipe), the rest in the corners (two).
// Pure: PhoneScreen holds where the focus is.
import type { Swipe } from '../swipes';
import type { AppProfile, ProfileAction } from './profile';

/** A place in the grid, named from the centre. */
export type GridCell = 'centre' | 'up' | 'right' | 'down' | 'left' | 'upLeft' | 'upRight' | 'downLeft' | 'downRight';

export interface GridAction {
  /** What the cell says ("Mic / Send"). Short: the cell is about 150 px wide. */
  label: string;
  /** A symbol over the label (the glasses' font may lack some: check them on the device). */
  icon?: string;
  action: ProfileAction;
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

/** The cell focus starts on: the centre, or the nearest filled one. Null for an empty grid. */
export function gridStart(grid: ActionGrid): GridCell | null {
  return FILL_ORDER.find((cell) => grid[cell]) ?? null;
}

/**
 * Where a swipe goes from `from`: the next filled cell that way (empty ones are skipped), 'bar'
 * for up with nothing above (the top bar is right over the grid), or null: nothing that way.
 */
export function gridMove(grid: ActionGrid, from: GridCell, swipe: Swipe): GridCell | 'bar' | null {
  const at = GRID_CELLS.indexOf(from);
  const { dr, dc } = STEP[swipe];
  let row = Math.floor(at / 3) + dr;
  let col = (at % 3) + dc;
  while (row >= 0 && row < 3 && col >= 0 && col < 3) {
    const cell = GRID_CELLS[row * 3 + col];
    if (grid[cell]) return cell;
    row += dr;
    col += dc;
  }
  return swipe === 'up' ? 'bar' : null;
}
