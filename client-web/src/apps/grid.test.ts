import { describe, expect, it } from 'vitest';
import { SYSTEM_CELL, gridFor, gridMove, gridStart, hasGrid, type ActionGrid } from './grid';
import { PROFILES } from '.';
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

  it('reaches a cell in another row or column when nothing is straight that way', () => {
    const lone: ActionGrid = { centre: cell('main'), downLeft: cell('back') };
    expect(gridMove(lone, 'centre', 'down')).toBe('downLeft');
    expect(gridMove(lone, 'centre', 'left')).toBe('downLeft');
    expect(gridMove(lone, 'downLeft', 'up')).toBe('centre');
    expect(gridMove(lone, 'downLeft', 'right')).toBe('centre');
    expect(gridMove(lone, 'centre', 'right')).toBeNull();
    expect(gridMove(lone, 'centre', 'up')).toBe('bar');
    // Straight that way wins over a nearer corner.
    expect(gridMove({ ...lone, down: cell('end') }, 'centre', 'down')).toBe('down');
    expect(gridMove({ left: cell('a'), right: cell('b'), downLeft: cell('c') }, 'right', 'left')).toBe('left');
  });

  it('every app has a grid: its own actions, or Apps in the centre', () => {
    expect(gridFor({ ...WALK, grid: plus }, false)).toMatchObject(plus);
    for (const none of [null, WALK]) {
      expect(gridStart(gridFor(none, false))).toBe('centre');
      expect(gridFor(none, false).centre).toMatchObject({ label: 'Apps', action: { nav: 'recents' } });
    }
  });

  it('has Back in the bottom left in every app, or Hide keyboard while it is up', () => {
    expect(SYSTEM_CELL).toBe('downLeft');
    for (const profile of [null, WALK, ...PROFILES]) {
      expect(gridFor(profile, false).downLeft).toMatchObject({ label: 'Back', action: { nav: 'back' } });
      expect(gridFor(profile, true).downLeft).toMatchObject({ label: 'Hide keyboard', action: { nav: 'hideKeyboard' } });
      // So no profile puts anything of its own there.
      expect(profile?.grid?.[SYSTEM_CELL]).toBeUndefined();
    }
  });

  it('a profile without actions has no grid of its own', () => {
    expect(hasGrid(WALK)).toBe(false);
    expect(hasGrid({ ...WALK, grid: {} })).toBe(false);
    expect(hasGrid({ ...WALK, grid: plus })).toBe(true);
    expect(hasGrid(null)).toBe(false);
  });
});
