import { describe, expect, it } from 'vitest';
import type { ReceiverStats } from './mediaStats';
import { FrameWindow, PHONE_STATS_FIELDS, phoneStatsReport, videoDelayLabel } from './phoneStats';

describe('FrameWindow', () => {
  it('splits each frame into the phone and link part and the glasses part', () => {
    const w = new FrameWindow();
    w.add({ rtp: 1, capturedAt: 1000, receivedAt: 1040, shownAt: 1100 });
    w.add({ rtp: 2, capturedAt: 2000, receivedAt: 2200, shownAt: 2300 });
    const s = w.take();
    expect(s.shown).toBe(2);
    expect(s.e2e).toEqual({ avg: 200, max: 300 });
    expect(s.arrival).toEqual({ avg: 120, max: 200 });
    expect(s.playout).toEqual({ avg: 80, max: 100 });
  });

  it('starts again after each take, so a spike stays in its own second', () => {
    const w = new FrameWindow();
    w.add({ rtp: 1, capturedAt: 0, receivedAt: 500, shownAt: 600 });
    w.take();
    w.add({ rtp: 2, capturedAt: 0, receivedAt: 10, shownAt: 20 });
    expect(w.take().e2e).toEqual({ avg: 20, max: 20 });
    expect(w.take()).toEqual({ shown: 0, e2e: null, arrival: null, playout: null });
  });

  it('without the browser capture time keeps only the part on the glasses', () => {
    const w = new FrameWindow();
    w.add({ rtp: 1, receivedAt: 100, shownAt: 130 });
    w.add({ rtp: 2, capturedAt: null, receivedAt: null, shownAt: 200 });
    const s = w.take();
    expect(s.shown).toBe(2);
    expect(s.e2e).toBeNull();
    expect(s.arrival).toBeNull();
    expect(s.playout).toEqual({ avg: 30, max: 30 });
  });
});

describe('phoneStatsReport', () => {
  const rx: ReceiverStats = {
    jitterBufferMs: 106.44,
    jitterTargetMs: 98.06,
    freezeMs: 0,
    decodeMs: 9.31,
    kbps: 812.25,
    lost: 1,
    lostTotal: 4,
    nacks: 3,
    plis: 0,
    freezes: 2,
    dropped: 0,
    keyframes: 1,
  };

  it('carries exactly the agreed fields, as numbers or null', () => {
    const w = new FrameWindow();
    w.add({ rtp: 1, capturedAt: 0, receivedAt: 50, shownAt: 220 });
    const report = phoneStatsReport(rx, w.take(), 29.97, 18);
    expect(Object.keys(report)).toEqual([...PHONE_STATS_FIELDS]);
    for (const v of Object.values(report)) expect(v === null || typeof v === 'number').toBe(true);
    expect(report).toMatchObject({ e2eMs: 220, arrivalMs: 50, playoutMs: 170, jitterBufferMs: 106.4, jitterTargetMs: 98.1, fps: 30, rttMs: 18 });
  });

  it('is all nulls (and no frames) before the video starts', () => {
    const report = phoneStatsReport(null, new FrameWindow().take(), null, null);
    expect(report.framesShown).toBe(0);
    expect(Object.entries(report).filter(([k]) => k !== 'framesShown').every(([, v]) => v === null)).toBe(true);
  });
});

describe('videoDelayLabel', () => {
  it('prefers capture → shown, falls back to the glasses part, else nothing', () => {
    expect(videoDelayLabel({ shown: 1, e2e: { avg: 212.4, max: 300 }, arrival: null, playout: { avg: 90, max: 90 } })).toBe('video 212 ms');
    expect(videoDelayLabel({ shown: 1, e2e: null, arrival: null, playout: { avg: 90.6, max: 90 } })).toBe('buf 91 ms');
    expect(videoDelayLabel({ shown: 0, e2e: null, arrival: null, playout: null })).toBeNull();
  });
});
