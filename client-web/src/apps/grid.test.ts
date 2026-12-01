import { describe, expect, it } from 'vitest';
import { gridMove, gridStart, hasGrid, type ActionGrid } from './grid';
import type { ProfileAction } from './profile';
import { WALK } from './walk';

const tap: ProfileAction = { press: ['x'] };
const cell = (label: string) => ({ label, action: tap });

// Like Claude's: the main action in the centre, one above, one below.
const plus: ActionGrid = { centre: cell('main'), up: cell('up'), down: cell('down') };

describe('the action grid', () => {
  it('starts in the centre', () => {
    expect(gridStart(plus)).toBe('centre');
  });

  it('starts on the nearest action when the centre is empty, and nowhere in an empty grid', () => {
    expect(gridStart({ right: cell('r'), upLeft: cell('c') })).toBe('right');
    expect(gridStart({})).toBeNull();
  });

  it('moves one cell per swipe', () => {
    expect(gridMove(plus, 'centre', 'up')).toBe('up');
    expect(gridMove(plus, 'centre', 'down')).toBe('down');
    expect(gridMove(plus, 'up', 'down')).toBe('centre');
  });

  it('goes up to the bar from the top, or with nothing above', () => {
    expect(gridMove(plus, 'up', 'up')).toBe('bar');
    expect(gridMove({ centre: cell('main') }, 'centre', 'up')).toBe('bar');
  });

  it('stays put with nothing that way, except up', () => {
    expect(gridMove(plus, 'centre', 'left')).toBeNull();
    expect(gridMove(plus, 'centre', 'right')).toBeNull();
    expect(gridMove(plus, 'down', 'down')).toBeNull();
  });

  it('skips empty cells on the way', () => {
    const corners: ActionGrid = { upLeft: cell('a'), upRight: cell('b'), downLeft: cell('c') };
    expect(gridMove(corners, 'upLeft', 'right')).toBe('upRight');
    expect(gridMove(corners, 'upLeft', 'down')).toBe('downLeft');
  });

  it('a profile without actions has no grid', () => {
    expect(hasGrid(WALK)).toBe(false);
    expect(hasGrid({ ...WALK, grid: {} })).toBe(false);
    expect(hasGrid({ ...WALK, grid: plus })).toBe(true);
    expect(hasGrid(null)).toBe(false);
  });
});
