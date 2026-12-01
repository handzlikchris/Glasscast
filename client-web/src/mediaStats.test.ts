import { describe, expect, it } from 'vitest';
import { audioStats, ClockSync, FrameLatency, mediaPath, networkCode, receiverStats, statsLines, statsReport, type AudioSnapshot, type InboundSnapshot } from './mediaStats';

describe('ClockSync', () => {
  it('uses the ping with the quickest round trip', () => {
    const clock = new ClockSync();
    expect(clock.best).toBeNull();
    // PC clock 500 ms ahead. Slow ping: its stamp was late, so its offset is off.
    clock.add(1000, 1200, 1000 + 500 + 150);
    clock.add(3000, 3020, 3000 + 500 + 10);
    expect(clock.best).toEqual({ offset: 500, errorMs: 10 });
  });
});

describe('FrameLatency', () => {
  const clockAhead = (ms: number) => {
    const clock = new ClockSync();
    clock.add(0, 0, ms);
    return clock;
  };

  it('matches frames by RTP timestamp in either order and splits the latency', () => {
    const latency = new FrameLatency(clockAhead(500));
    // Frame 1: stats arrive before the frame is shown. PC captured at 10_500 = our 10_000.
    latency.addSent([{ rtp: 4500, capturedAt: 10_500, bytes: 20_480 }], 10_050);
    latency.addShown({ rtp: 4500, receivedAt: 10_040, shownAt: 10_100 });
    // Frame 2: shown before its stats arrive; slower and bigger.
    latency.addShown({ rtp: 9000, receivedAt: 10_200, shownAt: 10_300 });
    latency.addSent([{ rtp: 9000, capturedAt: 10_550, bytes: 102_400 }], 10_900);

    expect(latency.summary(11_000)).toEqual({
      frames: 2,
      total: { avg: 175, max: 250 },
      arrival: { avg: 95, max: 150 },
      playout: { avg: 80, max: 100 },
      slowestKb: 100,
      clockErrorMs: 0,
    });
  });

  it('averages recent frames but keeps the worst for longer', () => {
    const latency = new FrameLatency(clockAhead(0));
    latency.addSent([{ rtp: 1, capturedAt: 0, bytes: 1024 }], 0);
    latency.addShown({ rtp: 1, receivedAt: null, shownAt: 400 });
    latency.addSent([{ rtp: 2, capturedAt: 5_000, bytes: 1024 }], 5_000);
    latency.addShown({ rtp: 2, receivedAt: null, shownAt: 5_100 });

    const summary = latency.summary(6_000)!;
    expect(summary.total).toEqual({ avg: 100, max: 400 });
    expect(summary.arrival).toBeNull();
    expect(latency.summary(10_500)!.total.max).toBe(100);
  });

  it('reports nothing without a clock or matched frames', () => {
    const latency = new FrameLatency(new ClockSync());
    latency.addSent([{ rtp: 1, capturedAt: 0, bytes: 1 }], 0);
    latency.addShown({ rtp: 1, receivedAt: 1, shownAt: 2 });
    expect(latency.summary(10)).toBeNull();
    expect(new FrameLatency(clockAhead(0)).summary(10)).toBeNull();
  });
});

describe('receiverStats', () => {
  const snapshot = (over: Partial<InboundSnapshot>): InboundSnapshot => ({
    at: 0,
    jitterBufferDelay: 0,
    jitterBufferEmittedCount: 0,
    framesDecoded: 0,
    totalDecodeTime: 0,
    bytesReceived: 0,
    packetsLost: 0,
    nackCount: 0,
    pliCount: 0,
    freezeCount: 0,
    framesDropped: 0,
    keyFramesDecoded: 0,
    ...over,
  });

  it('turns cumulative counters into per-frame times and rates', () => {
    const prev = snapshot({ at: 1000, jitterBufferDelay: 1, jitterBufferEmittedCount: 10, framesDecoded: 10, totalDecodeTime: 0.1, bytesReceived: 100_000, packetsLost: 2 });
    const cur = snapshot({ at: 2000, jitterBufferDelay: 2, jitterBufferEmittedCount: 30, framesDecoded: 30, totalDecodeTime: 0.3, bytesReceived: 400_000, packetsLost: 5, pliCount: 1 });
    const stats = receiverStats(prev, cur);
    expect(stats.decodeMs).toBeCloseTo(10);
    expect(stats).toMatchObject({
      jitterBufferMs: 50,
      kbps: 2400,
      lost: 3,
      lostTotal: 5,
      plis: 1,
    });
  });

  it('reads the jitter buffer target and freeze time where the browser has them', () => {
    const prev = snapshot({ at: 0, jitterBufferEmittedCount: 10, jitterBufferTargetDelay: 1, totalFreezesDuration: 0.5 });
    const cur = snapshot({ at: 1000, jitterBufferEmittedCount: 20, jitterBufferTargetDelay: 2.5, totalFreezesDuration: 0.8 });
    const stats = receiverStats(prev, cur);
    expect(stats.jitterTargetMs).toBeCloseTo(150);
    expect(stats.freezeMs).toBeCloseTo(300);
    expect(receiverStats(snapshot({}), snapshot({ at: 1000 }))).toMatchObject({ jitterTargetMs: null, freezeMs: 0 });
  });

  it('has no rates on the first snapshot or when no frames came out', () => {
    const first = receiverStats(null, snapshot({ at: 1000, packetsLost: 4 }));
    expect(first).toMatchObject({ jitterBufferMs: null, decodeMs: null, kbps: null, lost: 0, lostTotal: 4 });
    expect(receiverStats(snapshot({}), snapshot({ at: 1000 })).jitterBufferMs).toBeNull();
  });
});

describe('statsLines', () => {
  it('shows latency, receiver and PC figures', () => {
    const lines = statsLines(
      {
        frames: 20,
        total: { avg: 120.4, max: 310 },
        arrival: { avg: 40, max: 200 },
        playout: { avg: 80, max: 110 },
        slowestKb: 95.6,
        clockErrorMs: 12,
      },
      { jitterBufferMs: 45, jitterTargetMs: 40, freezeMs: 0, decodeMs: 8, kbps: 2400, lost: 0, lostTotal: 3, nacks: 1, plis: 2, freezes: 0, dropped: 1, keyframes: 9 },
      [
        { fps: 20, captureMs: 10, captureMaxMs: 30, encodeMs: 6, encodeMaxMs: 25, sendMs: 3, sendMaxMs: 80, nacked: 4, resent: 3, rtcpUnreadable: 0, targetKbps: 2500, rembKbps: null, lossPct: null, linkTestKbps: 0, kbps: 2500, keyframes: 1, keyframeRequests: 2, audioOn: false, audioKbps: 0, audioPackets: 0, frames: [{ rtp: 1, capturedAt: 0, bytes: 102_400 }] },
        { fps: 20, captureMs: 12, captureMaxMs: 14, encodeMs: 8, encodeMaxMs: 9, sendMs: 5, sendMaxMs: 6, nacked: 1, resent: 1, rtcpUnreadable: 7, targetKbps: 1800, rembKbps: 1500, lossPct: 12.5, linkTestKbps: 0, kbps: 2400, keyframes: 0, keyframeRequests: 1, audioOn: false, audioKbps: 0, audioPackets: 0, frames: [{ rtp: 2, capturedAt: 0, bytes: 10_240 }] },
      ],
    );
    expect(lines).toEqual([
      'e2e 120 ms · max 310 (96 KB) · clock ±12',
      'PC→here 40 (max 200) · buffer+show 80 (max 110)',
      'jitter buf 45 ms · decode 8 ms · 2.4 Mbps in',
      'lost 0 (3) · nack 1 · pli 2 · freezes 0 · dropped 1',
      'PC capture 11 (max 30) · encode 7 (max 25) · send 4 (max 80) ms',
      'PC frame 55 KB (max 100) · 20 fps · 2400 kbps · keyframes 1 (asked 3)',
      'PC target 1800 kbps · REMB 1500 · loss 13% · resent 4 of 5 · RTCP unreadable 7',
    ]);
  });

  it('says when there are no frame timings yet', () => {
    expect(statsLines(null, null, [])).toEqual(['e2e – (no frame timings yet)']);
  });
});

describe('audio', () => {
  const snapshot = (at: number, over: Partial<AudioSnapshot> = {}): AudioSnapshot => ({
    at,
    bytesReceived: 0,
    packetsLost: 0,
    concealedSamples: 0,
    silentConcealedSamples: 0,
    jitterBufferDelay: 0,
    jitterBufferEmittedCount: 0,
    ...over,
  });

  it('turns the audio counters into a rate, loss, concealment and buffer wait', () => {
    const stats = audioStats(
      snapshot(1000, { bytesReceived: 10_000, packetsLost: 2, concealedSamples: 4_800, silentConcealedSamples: 2_400, jitterBufferDelay: 10, jitterBufferEmittedCount: 96_000 }),
      snapshot(2000, { bytesReceived: 15_000, packetsLost: 3, concealedSamples: 12_000, silentConcealedSamples: 7_200, jitterBufferDelay: 2_890, jitterBufferEmittedCount: 144_000 }),
    );
    // 5,000 bytes in a second; 7,200 samples made up of which 4,800 were the PC's quiet gaps;
    // the delay counter sums each sample's wait: 2,880 s over 48,000 samples is 60 ms.
    expect(stats).toEqual({ kbps: 40, lost: 1, concealedMs: 50, bufferMs: 60 });
  });

  it('has no rates on the first snapshot', () => {
    expect(audioStats(null, snapshot(1000))).toEqual({ kbps: null, lost: 0, concealedMs: null, bufferMs: null });
  });

  it('gets a line in the panel and fields in the report', () => {
    const audio = { kbps: 41.26, lost: 0, concealedMs: 0, bufferMs: 58 };
    const pc = { fps: 20, captureMs: 1, captureMaxMs: 1, encodeMs: 1, encodeMaxMs: 1, sendMs: 1, sendMaxMs: 1, nacked: 0, resent: 0, rtcpUnreadable: 0, targetKbps: 1000, rembKbps: null, lossPct: 0, linkTestKbps: 0, kbps: 900, keyframes: 0, keyframeRequests: 0, audioOn: true, audioKbps: 40.2, audioPackets: 50, frames: [] };
    expect(statsLines(null, null, [pc], null, audio)).toContain('audio 41 kbps · lost 0 · concealed 0 ms · buffer 58 ms · PC 40 kbps');
    expect(statsLines(null, null, [])).not.toContainEqual(expect.stringContaining('audio'));
    expect(statsReport(null, null, null, 0, null, audio)).toMatchObject({ audioKbps: 41.3, audioLost: 0, audioConcealedMs: 0, audioBufferMs: 58 });
  });
});

describe('mediaPath', () => {
  it('calls private addresses local and the rest remote', () => {
    expect(['192.168.1.114', '10.1.2.3', '172.16.0.9', 'fd00::1'].map(mediaPath)).toEqual(['local', 'local', 'local', 'local']);
    expect(['203.0.113.10', '172.32.0.1', '2a00:23c7::1'].map(mediaPath)).toEqual(['remote', 'remote', 'remote']);
    expect([undefined, ''].map(mediaPath)).toEqual([null, null]);
  });
});

describe('link test', () => {
  it('heads the panel while the PC runs it', () => {
    const pc = { fps: 20, captureMs: 1, captureMaxMs: 1, encodeMs: 1, encodeMaxMs: 1, sendMs: 1, sendMaxMs: 1, nacked: 0, resent: 0, rtcpUnreadable: 0, targetKbps: 4000, rembKbps: null, lossPct: 0, linkTestKbps: 4000, kbps: 3900, keyframes: 0, keyframeRequests: 0, audioOn: false, audioKbps: 0, audioPackets: 0, frames: [] };
    expect(statsLines(null, null, [pc])[0]).toBe('LINK TEST 4000 kbps');
  });
});

describe('network info', () => {
  it('codes network types as numbers and names them in the panel', () => {
    expect([networkCode('wifi'), networkCode('bluetooth'), networkCode('mystery'), networkCode(undefined)]).toEqual([1, 3, 0, null]);
    const lines = statsLines(null, null, [], { type: 3, iceType: 1, downlinkMbps: 1.25, rttMs: 180.4 });
    expect(lines).toContain('net bluetooth · ICE wifi · 1.3 Mbps est · rtt 180 ms');
    const report = statsReport(null, null, null, 0, { type: 2, iceType: null, downlinkMbps: 10, rttMs: 95.25 });
    expect(report).toMatchObject({ netType: 2, iceNetType: null, downlinkMbps: 10, rttMs: 95.3 });
  });
});

describe('statsReport', () => {
  it('sends every field, null where nothing was measured', () => {
    const report = statsReport(null, null, null, 0);
    expect(Object.keys(report)).toHaveLength(28);
    expect(report).toMatchObject({ e2eMs: null, framesShown: 0, plis: null });
  });

  it('rounds to one decimal', () => {
    const report = statsReport(
      { frames: 1, total: { avg: 12.345, max: 20 }, arrival: null, playout: null, slowestKb: 3.21, clockErrorMs: 4 },
      null,
      19.96,
      42,
    );
    expect(report).toMatchObject({ e2eMs: 12.3, e2eMaxMs: 20, arrivalMs: null, slowestKb: 3.2, fps: 20, framesShown: 42 });
  });
});
