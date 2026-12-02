import { describe, expect, it } from 'vitest';
import type { PhoneItem } from '../phoneProtocol';
import { shortcutRows } from '../shortcuts';
import { phoneSwipeAction } from '../swipes';
import { CLAUDE } from './claude';
import claudeScreen from './fixtures/claude-code-session.json';
import { gridStart } from './grid';
import { highlightStatus } from './highlight';
import { activeProfile } from './index';
import { findControl, firstOnScreen } from './match';

// Claude's controls as the companion lists them (from a UI dump on the S25, 2026-10-05).
const items = claudeScreen.items as PhoneItem[];
const labelOf = (name: string) => findControl(CLAUDE, name, items)?.label;

describe('the Claude profile', () => {
  it("is Claude's own, on by default", () => {
    expect(activeProfile('com.anthropic.claude', {}).profile).toBe(CLAUDE);
  });

  it('finds every control on the S25 screen', () => {
    expect(findControl(CLAUDE, 'box', items)?.kind).toBe('field');
    expect(labelOf('attach')).toBe('Add context');
    expect(labelOf('model')).toBe('Opus 5.5 High');
    expect(labelOf('mic')).toBe('Start speech input');
    expect(labelOf('send')).toBe('Send');
  });

  it('every move lands on a control it knows, and the row reads left to right', () => {
    const names = Object.keys(CLAUDE.controls!);
    for (const [from, moves] of Object.entries(CLAUDE.moves!)) {
      expect(names).toContain(from);
      for (const to of Object.values(moves)) for (const name of typeof to === 'string' ? [to] : to!) expect(names).toContain(name);
    }
    const right = (from: string) => firstOnScreen(CLAUDE, CLAUDE.moves![from].right!, items)?.name;
    expect([right('attach'), right('model'), right('mic')]).toEqual(['model', 'mic', 'send']);
    // Without the microphone (Claude may swap it), the model picker is between + and send, and right skips on.
    const noMic = items.filter((i) => i.label !== 'Start speech input');
    expect(findControl(CLAUDE, 'model', noMic)?.label).toBe('Opus 5.5 High');
    expect(firstOnScreen(CLAUDE, CLAUDE.moves!.model.right!, noMic)?.name).toBe('send');
  });

  it('takes down twice: Type stays generic', () => {
    expect(phoneSwipeAction('doubleDown', CLAUDE)).toEqual({ kind: 'profile', action: { highlight: 'box' } });
    expect(phoneSwipeAction('doubleRight', CLAUDE)).toEqual({ kind: 'type' });
    expect(phoneSwipeAction('doubleLeft', CLAUDE)).toEqual({ kind: 'swipe', direction: 'left' });
    expect(phoneSwipeAction('doubleUp', CLAUDE)).toEqual({ kind: 'swipe', direction: 'up' });
  });

  it('says where you are and where the swipes go', () => {
    const box = findControl(CLAUDE, 'box', items)!;
    expect(highlightStatus(CLAUDE, { item: box, name: 'box' })).toBe('Claude · message box · pinch to type · down: + · left: + · right: microphone');
    const rows = shortcutRows('phone', { profile: CLAUDE });
    expect(rows.find((r) => r.gesture === 'swipe down ×2')?.action).toBe('message box');
    expect(rows.find((r) => r.gesture === 'swipe right ×2')?.action).toBe('Type');
  });

  it('a long hold starts the microphone, and while listening sends what was said, never Stop or Cancel', () => {
    expect(firstOnScreen(CLAUDE, CLAUDE.hold!.press, items)?.item.label).toBe('Start speech input');
    // Listening, as the S25 showed it (2026-11-12).
    const button = (x: number, label: string): PhoneItem => ({ x, y: 0.79, w: 0.09, h: 0.09, kind: 'button', label, id: '' });
    const listening = [button(0.03, 'Cancel'), button(0.79, 'Stop dictation'), button(0.88, 'Send dictation')];
    expect(firstOnScreen(CLAUDE, CLAUDE.hold!.press, listening)?.item.label).toBe('Send dictation');
    expect(firstOnScreen(CLAUDE, CLAUDE.hold!.press, listening.slice(0, 2))).toBeNull();
    expect(shortcutRows('phone', { profile: CLAUDE }).find((r) => r.gesture === 'pinch held 1 s')?.action).toContain('send what you said');
    expect(findControl(CLAUDE, 'send', items.map((i) => (i.label === 'Send' ? { ...i, label: 'Stop' } : i)))).toBeNull();
  });

  it("a single swipe left closes the artifact view, and only there", () => {
    expect(phoneSwipeAction('left', CLAUDE)).toEqual({ kind: 'profile', action: { press: ['closeArtifact'], orGeneric: true } });
    // The artifact view's top bar on the S25 (2026-11-12).
    const bar = (x: number, label: string): PhoneItem => ({ x, y: 0.11, w: 0.09, h: 0.09, kind: 'button', label, id: '' });
    const artifact = [bar(0.02, 'Close'), bar(0.71, 'Comments'), bar(0.8, 'Share'), bar(0.89, 'More options')];
    expect(findControl(CLAUDE, 'closeArtifact', artifact)?.label).toBe('Close');
    // A "Close" anywhere else in Claude isn't the artifact's; nor is the chat screen's row.
    expect(findControl(CLAUDE, 'closeArtifact', [bar(0.02, 'Close')])).toBeNull();
    expect(findControl(CLAUDE, 'closeArtifact', items)).toBeNull();
    expect(shortcutRows('phone', { profile: CLAUDE }).find((r) => r.gesture === 'swipe left')?.action).toBe('close an open artifact (else as anywhere)');
  });

  it('has an action grid: Mic / Send in the centre, the controls the long hold presses', () => {
    expect(gridStart(CLAUDE.grid!)).toBe('centre');
    expect(CLAUDE.grid!.centre!.action).toEqual({ press: CLAUDE.hold!.press });
    // Every cell presses or highlights controls the profile knows.
    const names = Object.keys(CLAUDE.controls!);
    for (const cell of Object.values(CLAUDE.grid!)) {
      const action = cell!.action;
      const wanted = 'press' in action ? action.press : 'highlight' in action ? [action.highlight] : [];
      for (const name of wanted) expect(names).toContain(name);
    }
    expect(shortcutRows('phone', { profile: CLAUDE }).find((r) => r.gesture === 'grid: centre')?.action).toBe(
      'Mic / Send (send dictation or microphone)',
    );
  });
});
