// What the glasses measure in a phone session, sent to the phone once a second (`stats` on the
// DataChannel), which writes it to its stats log next to its own figures (architecture/phone-mode.md,
// "Measuring"). Only numbers: no names, no text, nothing from the screen.
import type { ReceiverStats, ShownFrame } from './mediaStats';

/** The fields of a `stats` message, in order. Keep in sync with InputProtocol.STATS_FIELDS (companion). */
export const PHONE_STATS_FIELDS = [
  'fps',
  'framesShown',
  'e2eMs',
  'e2eMaxMs',
  'arrivalMs',
  'arrivalMaxMs',
  'playoutMs',
  'playoutMaxMs',
  'jitterBufferMs',
  'jitterTargetMs',
  'decodeMs',
  'kbps',
  'lost',
  'lostTotal',
  'nacks',
  'plis',
  'freezes',
  'freezeMs',
  'dropped',
  'keyframes',
  'rttMs',
] as const;

export type PhoneStatsReport = Record<(typeof PHONE_STATS_FIELDS)[number], number | null>;

interface Span {
  sum: number;
  n: number;
  max: number;
}

/** Average and largest of one delay over the window. */
export interface DelaySummary {
  avg: number;
  max: number;
}

/** The frames shown since the last `take`: how many, and where their time went. */
export interface FrameSummary {
  shown: number;
  /** The phone's capture → shown here (needs the browser's capture time). */
  e2e: DelaySummary | null;
  /** The phone's capture → last packet here: the phone's pipeline (encode, pacing) and the link. */
  arrival: DelaySummary | null;
  /** Last packet here → shown: the jitter buffer, decoding and drawing on the glasses. */
  playout: DelaySummary | null;
}

/**
 * Collects the frames the video element shows (watchFrames) and sums them up once a second. A
 * window, not a running average: a big screen change shows as a spike in the second it happened.
 */
export class FrameWindow {
  private shown = 0;
  private e2e: Span = empty();
  private arrival: Span = empty();
  private playout: Span = empty();

  add(frame: ShownFrame): void {
    this.shown++;
    const captured = frame.capturedAt ?? null;
    if (captured !== null) add(this.e2e, frame.shownAt - captured);
    if (captured !== null && frame.receivedAt !== null) add(this.arrival, frame.receivedAt - captured);
    if (frame.receivedAt !== null) add(this.playout, frame.shownAt - frame.receivedAt);
  }

  take(): FrameSummary {
    const summary = { shown: this.shown, e2e: sum(this.e2e), arrival: sum(this.arrival), playout: sum(this.playout) };
    this.shown = 0;
    this.e2e = empty();
    this.arrival = empty();
    this.playout = empty();
    return summary;
  }
}

function empty(): Span {
  return { sum: 0, n: 0, max: -Infinity };
}

function add(span: Span, v: number): void {
  span.sum += v;
  span.n++;
  span.max = Math.max(span.max, v);
}

function sum(span: Span): DelaySummary | null {
  return span.n > 0 ? { avg: span.sum / span.n, max: span.max } : null;
}

/** One second of the glasses' figures as the `stats` message carries them (one decimal). */
export function phoneStatsReport(
  rx: ReceiverStats | null,
  frames: FrameSummary,
  fps: number | null,
  rttMs: number | null,
): PhoneStatsReport {
  const r = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(v) ? null : Math.round(v * 10) / 10);
  return {
    fps: r(fps),
    framesShown: frames.shown,
    e2eMs: r(frames.e2e?.avg),
    e2eMaxMs: r(frames.e2e?.max),
    arrivalMs: r(frames.arrival?.avg),
    arrivalMaxMs: r(frames.arrival?.max),
    playoutMs: r(frames.playout?.avg),
    playoutMaxMs: r(frames.playout?.max),
    jitterBufferMs: r(rx?.jitterBufferMs),
    jitterTargetMs: r(rx?.jitterTargetMs),
    decodeMs: r(rx?.decodeMs),
    kbps: r(rx?.kbps),
    lost: rx?.lost ?? null,
    lostTotal: rx?.lostTotal ?? null,
    nacks: rx?.nacks ?? null,
    plis: rx?.plis ?? null,
    freezes: rx?.freezes ?? null,
    freezeMs: r(rx?.freezeMs),
    dropped: rx?.dropped ?? null,
    keyframes: rx?.keyframes ?? null,
    rttMs: r(rttMs),
  };
}

/**
 * The status bar's video figure: capture on the phone → shown here, else (no capture time in this
 * browser) the part on the glasses only, marked so. Null before the first frames.
 */
export function videoDelayLabel(frames: FrameSummary): string | null {
  if (frames.e2e) return `video ${Math.round(frames.e2e.avg)} ms`;
  if (frames.playout) return `buf ${Math.round(frames.playout.avg)} ms`;
  return null;
}
