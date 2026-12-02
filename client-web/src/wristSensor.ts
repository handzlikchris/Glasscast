// The Neural Band as a sensor: finds it, keeps it running and hands out its readings (wrist.ts has
// the maths). Meta's rules (docs: develop/webapps/build/wrist):
//  - `RelativeOrientationSensor` exists in any Chrome; only the glasses' own (marked
//    `__imuQuatWrapped`, a moment after the page loads) is the band.
//  - The band streams only during pinches unless a page holds a started sensor, so one is held
//    for as long as it's wanted, and stopped after (it costs the band battery).
//  - The first readings after a start are unreliable.
import { toW3C, type Quat } from './wrist';

interface BandSensor extends EventTarget {
  readonly quaternion: ArrayLike<number> | null;
  start(): void;
  stop(): void;
}
interface BandSensorClass {
  new (options: { sensorId: string }): BandSensor;
  __imuQuatWrapped?: boolean;
  __imuQuatOrder?: string;
}

/** The glasses' wrist sensor, if this page has it (yet). */
function bandClass(): BandSensorClass | null {
  const found = (window as { RelativeOrientationSensor?: BandSensorClass }).RelativeOrientationSensor;
  return typeof found === 'function' && found.__imuQuatWrapped === true ? found : null;
}

const FIND_EVERY_MS = 250;
const FIND_FOR_MS = 8000;
const SETTLE_MS = 300;
const RETRY_MS = 3000;
/** Meta reports a silent band after ~5 s, not always; this is the backstop. */
const SILENT_MS = 8000;

export type WristState = 'finding' | 'absent' | 'starting' | 'ready' | 'denied' | 'silent';

export const WRIST_STATE_SAYS: Record<WristState, string> = {
  finding: 'looking for the wristband…',
  absent: "these glasses don't offer the wrist sensor",
  starting: 'waiting for the wristband…',
  ready: 'wristband ready',
  denied: 'sensor permission is off for this app',
  silent: 'no signal from the wristband',
};

export class WristSensor {
  private sensor: BandSensor | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private running = false;
  private firstReadingAt: number | null = null;
  state: WristState | null = null;

  constructor(
    private readonly onReading: (q: Quat, time: number) => void,
    private readonly onState: (state: WristState) => void,
  ) {}

  /** Asks for the sensor permission if the wearer hasn't decided yet. */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.set('finding');
    this.find(performance.now());
  }

  stop(): void {
    this.running = false;
    this.state = null;
    this.release();
  }

  private find(since: number): void {
    const Band = bandClass();
    if (Band) {
      this.open(Band);
    } else if (performance.now() - since > FIND_FOR_MS) {
      this.set('absent');
    } else {
      this.timer = setTimeout(() => this.find(since), FIND_EVERY_MS);
    }
  }

  private open(Band: BandSensorClass): void {
    this.release();
    if (this.state !== 'silent') this.set('starting');
    try {
      const sensor = new Band({ sensorId: 'emg-wrist' });
      this.sensor = sensor;
      sensor.addEventListener('reading', () => {
        if (this.sensor !== sensor) return;
        this.watch(Band);
        const q = toW3C(sensor.quaternion, Band.__imuQuatOrder);
        if (!q) return;
        const now = performance.now();
        this.firstReadingAt ??= now;
        if (now - this.firstReadingAt < SETTLE_MS) return;
        this.set('ready');
        this.onReading(q, now);
      });
      sensor.addEventListener('error', (e) => {
        if (this.sensor !== sensor) return;
        this.failed(Band, (e as Event & { error?: { name?: string } }).error?.name);
      });
      sensor.start();
      this.watch(Band);
    } catch (e) {
      this.failed(Band, (e as Error).name);
    }
  }

  private watchedUntil = 0;

  /** The band must speak again within SILENT_MS, or the sensor is opened anew. */
  private watch(Band: BandSensorClass): void {
    this.watchedUntil = performance.now() + SILENT_MS;
    if (this.timer !== null) return;
    const look = () => {
      const left = this.watchedUntil - performance.now();
      if (left > 0) {
        this.timer = setTimeout(look, left);
        return;
      }
      this.timer = null;
      this.set('silent');
      this.open(Band);
    };
    this.timer = setTimeout(look, SILENT_MS);
  }

  private failed(Band: BandSensorClass, name?: string): void {
    this.release();
    if (!this.running) return;
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      this.set('denied');
      return;
    }
    // NotReadableError mostly: the band isn't worn or isn't connected. Keep trying.
    this.set('silent');
    this.timer = setTimeout(() => {
      this.timer = null;
      this.open(Band);
    }, RETRY_MS);
  }

  private release(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
    this.firstReadingAt = null;
    const sensor = this.sensor;
    this.sensor = null;
    try {
      sensor?.stop();
    } catch {
      // Already stopped.
    }
  }

  private set(state: WristState): void {
    if (this.state === state) return;
    this.state = state;
    this.onState(state);
  }
}
