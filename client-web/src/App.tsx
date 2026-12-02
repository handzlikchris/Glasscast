import { useEffect, useRef, useState } from 'react';
import { isDeviceRemembered } from './connection';
import { loadFeatures, type Features } from './features';
import { newerBuildWaits } from './newBuild';
import { forgetPairing, loadPairing } from './phoneTrust';
import { PairingScreen } from './PairingScreen';
import { PhoneScreen } from './PhoneScreen';
import { usePinchPressesFocused } from './pinchPress';
import type { SessionTarget } from './protocol';
import { SessionScreen } from './SessionScreen';
import { loadTarget, saveTarget } from './target';

/** Clicks this soon after the choice appears are the end of the pinch that left a session. */
const CHOOSE_GUARD_MS = 400;

type Phase =
  | { kind: 'choose' }
  | { kind: 'pairing'; target: SessionTarget; attempt: number }
  | { kind: 'session'; target: SessionTarget; attempt: number; pairAgain?: boolean }
  /** `retry`: a phone session that lost its connection reconnects by itself (AutoReconnect). */
  | { kind: 'ended'; target: SessionTarget; reason: string; retry?: boolean };

export function App() {
  // A server without a PC (the hosted relay) goes straight to the phone when the page loads (user,
  // 2026-12-02); this screen is then only where End leads. The PC's own server asks: PC, or the phone
  // through its companion app, the last one focused, so it's a single pinch after a restart.
  const [phase, setPhase] = useState<Phase>({ kind: 'choose' });
  /** Automatic reconnects in a row without a session that lasted (AutoReconnect). */
  const autoRetries = useRef(0);
  // A hosted relay offers the phone only; until the server says, no choice is shown.
  const [features, setFeatures] = useState<Features | null>(null);
  useEffect(() => {
    void loadFeatures().then((found) => {
      setFeatures(found);
      if (!found.pc) setPhase({ kind: 'session', target: 'phone', attempt: Date.now() });
    });
  }, []);
  // The pinch that pressed End also sends a click a moment later; it must not choose for you.
  const leftAt = useRef(-Infinity);
  usePinchPressesFocused(phase.kind !== 'session');

  // The next phone session on a relay: with a newer page on the server, by reloading it (it goes
  // straight to the phone), or the glasses would go on with the old one until Restart.
  const openingPhone = useRef(false);
  const openPhone = () => {
    const open = () => setPhase({ kind: 'session', target: 'phone', attempt: Date.now() });
    if (features?.pc !== false) return open();
    if (openingPhone.current) return;
    openingPhone.current = true;
    void newerBuildWaits().then((newer) => {
      openingPhone.current = false;
      if (newer) location.reload();
      else open();
    });
  };

  // PC: remembered glasses (approved in the last 24 h) skip pairing, which is approved on the PC.
  // Phone: straight in; the phone pairs the glasses itself (Approve on the phone) when needed.
  const start = (target: SessionTarget) => {
    if (performance.now() - leftAt.current < CHOOSE_GUARD_MS) return;
    saveTarget(target);
    if (target === 'phone') openPhone();
    else setPhase({ kind: isDeviceRemembered() ? 'session' : 'pairing', target, attempt: Date.now() });
  };

  switch (phase.kind) {
    case 'choose': {
      if (!features) {
        return (
          <main className="choose">
            <h1>Glasscast</h1>
            <p className="build">Build {__BUILD__}</p>
          </main>
        );
      }
      // Still one pinch after a restart: the only target, or the last one, is focused.
      const last = features.pc && features.phone ? loadTarget() : features.pc ? 'pc' : 'phone';
      return (
        <main className="choose">
          <h1>Glasscast</h1>
          <div className="targets">
            {features.pc && (
              <button type="button" autoFocus={last === 'pc'} onClick={() => start('pc')}>
                PC
              </button>
            )}
            {features.phone && (
              <button type="button" autoFocus={last === 'phone'} onClick={() => start('phone')}>
                Phone
              </button>
            )}
          </div>
          <p>
            {features.pc
              ? 'Phone needs its companion app running; it pairs on the phone.'
              : 'Needs the companion app running on your phone; it pairs on the phone. To control a PC, run Glasscast on it.'}
          </p>
          <p className="build">Build {__BUILD__}</p>
        </main>
      );
    }

    case 'pairing':
      return (
        <PairingScreen
          key={phase.attempt}
          onPaired={() => setPhase({ kind: 'session', target: phase.target, attempt: Date.now() })}
        />
      );

    case 'session': {
      const onEnded = (reason: string, retry = false) => {
        // A session that lasted a while starts the count of automatic reconnects again.
        if (Date.now() - phase.attempt > RETRY_RESET_MS) autoRetries.current = 0;
        const auto = retry && phase.target === 'phone' && autoRetries.current < MAX_AUTO_RETRIES;
        setPhase({ kind: 'ended', target: phase.target, reason, retry: auto });
      };
      // End on the bar: straight back to the choice, not the ended screen (whose focused
      // Reconnect a pinch would press at once).
      const onLeave = () => {
        leftAt.current = performance.now();
        setPhase({ kind: 'choose' });
      };
      return phase.target === 'phone' ? (
        <PhoneScreen key={phase.attempt} pairAgain={phase.pairAgain} onEnded={onEnded} onLeave={onLeave} />
      ) : (
        <SessionScreen key={phase.attempt} onEnded={onEnded} onLeave={onLeave} />
      );
    }

    case 'ended': {
      // Reconnecting is your choice (Reconnect), except a phone session that lost its connection
      // (the glasses' display off, mostly): that one comes back by itself once the display is on
      // (user, 2026-12-01). Remembered glasses need no approval for it.
      const phone = phase.target === 'phone';
      const reconnect = () => (phone ? openPhone() : setPhase({ kind: 'session', target: 'pc', attempt: Date.now() }));
      const remembered = phone ? loadPairing() !== null : isDeviceRemembered();
      const pairAgain = () => {
        if (phone) {
          forgetPairing();
          setPhase({ kind: 'session', target: 'phone', attempt: Date.now(), pairAgain: true });
        } else {
          setPhase({ kind: 'pairing', target: 'pc', attempt: Date.now() });
        }
      };
      return (
        <main className="ended">
          <h1>Session ended</h1>
          <p>{phase.reason}</p>
          {remembered && phase.retry && (
            <AutoReconnect
              onGo={() => {
                autoRetries.current++;
                reconnect();
              }}
            />
          )}
          {remembered && (
            <button type="button" autoFocus onClick={reconnect}>
              Reconnect
            </button>
          )}
          <button type="button" autoFocus={!remembered} onClick={pairAgain}>
            Pair again
          </button>
          <button type="button" onClick={() => setPhase({ kind: 'choose' })}>
            {features?.pc === false ? 'Start screen' : phase.target === 'phone' ? 'PC or phone…' : 'Phone or PC…'}
          </button>
          <p className="build">Build {__BUILD__}</p>
        </main>
      );
    }
  }
}

/** Automatic reconnects in a row before the ended screen waits for Reconnect. */
const MAX_AUTO_RETRIES = 3;
/** A session that lasted this long resets the count. */
const RETRY_RESET_MS = 30_000;
/** A moment for the phone's side to wind down before the next session. */
const AUTO_RECONNECT_DELAY_MS = 1000;

/** Reconnects once the page is visible (the glasses' display back on), after a short pause. */
function AutoReconnect({ onGo }: { onGo: () => void }) {
  const onGoRef = useRef(onGo);
  onGoRef.current = onGo;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const arm = () => {
      if (document.visibilityState === 'hidden' || timer !== null) return;
      timer = setTimeout(() => onGoRef.current(), AUTO_RECONNECT_DELAY_MS);
    };
    arm();
    document.addEventListener('visibilitychange', arm);
    return () => {
      document.removeEventListener('visibilitychange', arm);
      if (timer !== null) clearTimeout(timer);
    };
  }, []);
  return <p>Reconnecting…</p>;
}
