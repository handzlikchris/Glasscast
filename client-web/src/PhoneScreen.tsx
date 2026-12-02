// A phone session: the phone's screen (from its companion app, over WebRTC) with a cursor drawn
// here, and input sent straight to the phone on the DataChannel. A server (the PC today) only
// relays the setup (phoneConnect.ts): pairing and proving each other, the offer and the answer.
// Once the channel is open the relay closes, and the session doesn't need the server any more.
// Glasses and phone ping each other over the channel, and each ends the session when the other
// goes quiet (no server watches it).
//
// Controls, kept close to the PC session's:
// - On the view (pinches as on a laptop touchpad, as in a PC session): pinch-drag moves the
//   cursor; a pinch taps there, two quick ones double-tap; a pinch then a second pinch held
//   (tap-and-a-half) puts a finger down at the cursor, which follows the drag until release
//   (drag and drop, selecting; held still, a long press). Swipes (swipes.ts, shared with PC sessions):
//   up scrolls and left pages around the cursor at once, down scrolls and right pages after a
//   0.3 s wait for a second swipe; right twice opens Type, down twice presses Back. Apps on the bar
//   opens the app overview (swipe left/right through it, pinch to pick; the view follows the app
//   you pick). There, down goes to the row of apps under the cards (the cursor steps along it with
//   left and right, a pinch opens the one under it) and up goes back to the cards.
// - Back (middle-finger pinch) brings up the bar, Apps focused (so Back then a pinch opens the app
//   overview from anywhere), or in an app with an action grid (apps/grid.ts: Claude) the grid:
//   3×3 under the bar, focus in the centre, swipes move, a pinch presses, up off the top reaches
//   the bar (down from there comes back), Back returns to the view. The bar: Apps · Back · Home · Notif · Type · ↕ · ✦ · Screen · ? · End (Screen:
//   the phone's own screen lit or dark, only when the phone can switch it, through Shizuku)
//   (↕: how far a scroll swipe goes, per app, 150/100/75/50/25 % of the first one; 75 to start;
//   ✦: the app's profile on or off, below). Swipe left/right along it, pinch to press; up/down or
//   Back return to the view.
// - App profiles (apps/, architecture/app-profiles.md): the app in front may have gestures of its
//   own (Chrome, Claude; Walk for any app once ✦ turns it on). They come first on the view and the
//   rest stay generic. They highlight something on the phone (a box, the cursor on it): a map
//   profile's swipes then step between named controls, a pinch presses it, a text field opens Type.
// - Type: the same panel and steps as a PC session (text box and composer → Send text → Enter);
//   the text goes to whatever has keyboard input on the phone. Enter is separate.
// - The view is always the app in front: the phone crops to its window (a Samsung pop-up view
//   window made square, a split-screen half, or the whole screen) and follows it.
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { activeProfile, ownProfile, profileMark } from './apps';
import { highlightStatus, mapMove, notFoundStatus, opensType, type Highlight } from './apps/highlight';
import { GRID_CELLS, gridMove, gridStart, hasGrid, type GridCell } from './apps/grid';
import { firstOnScreen } from './apps/match';
import { loadProfileSwitches, saveProfileSwitches, withSwitch, type ProfileSwitches } from './apps/prefs';
import { controlName, describeAction, type AppProfile, type ProfileAction } from './apps/profile';
import { DEFAULT_GESTURES, DOUBLE_TAP_MS, GestureTracker, HOLD_DRAG_MS, LONG_HOLD_MS, type GestureEvent } from './gestures';
import type { Point, Rect } from './geometry';
import {
  frameRect,
  phoneText,
  scrollSwipe,
  appsSwipe,
  toFrame,
  describeBye,
  type FromPhone,
  type OverviewApp,
  type PhoneByeReason,
  type PhoneItem,
  type PhoneNav,
  type ToPhone,
} from './phoneProtocol';
import { PhoneConnector } from './phoneConnect';
import { ShortcutsPanel } from './ShortcutsPanel';
import { PhoneLink } from './phoneRtc';
import { FrameWindow, phoneStatsReport, videoDelayLabel } from './phoneStats';
import { watchFrames } from './rtc';
import { openRelay, type PhoneState } from './phoneSignal';
import { usePinchPressesFocused } from './pinchPress';
import {
  loadPhoneScrollLevels,
  nextPhoneScrollLevel,
  phoneLevelFor,
  savePhoneScrollLevels,
  type PhoneScrollLevels,
} from './scrollPrefs';
import { PHONE_KEYS, TypePanel } from './TypePanel';
import { useWristPointer } from './useWristPointer';
import { POINT_LABEL } from './wrist';
import { PHONE_DOUBLES, SwipeReader, phoneDoubles, phoneSwipeAction, swipeOf, waitingHint, type Swipe, type SwipeGesture } from './swipes';

interface Props {
  /** Pair with the phone again even if a pairing is remembered. */
  pairAgain?: boolean;
  /**
   * The session ended. `retry`: it had connected and then lost the connection (not End, Stop on
   * the phone, another pair of glasses or the phone's capture stopping), so the app reconnects
   * by itself (App.tsx).
   */
  onEnded(reason: string, retry?: boolean): void;
  /** End on the bar: back to the PC/Phone choice. */
  onLeave(): void;
}

type Focus = 'view' | 'bar' | 'type' | 'grid';

const PING_MS = 2000;
/** The glasses' video figures go to the phone's stats log this often. */
const STATS_MS = 1000;
/** Nothing from the phone this long over the direct connection: it's gone (the phone uses 15 s). */
const SILENT_MS = 10_000;
/** Hidden this long before the phone is reached (the app left), the session ends, as in a PC session. */
const HIDDEN_MS = 5000;
/**
 * Once connected, hidden (the display off: double middle pinch) pauses the video instead of
 * ending, so turning it back on needs no new capture consent on the phone (user's request,
 * 2026-11-12). Paused this long, the session ends; the phone waits as long.
 */
const PAUSED_MS = 10 * 60_000;
/**
 * After the Type panel moves focus to Send text or Enter, presses are ignored this long: the pinch
 * on the composer's Insert reached the page too and pressed Send text by itself (seen on the S25).
 */
const TYPE_GUARD_MS = 800;
/** How often a held finger's position goes to the phone while dragging (ms). */
const TOUCH_MOVE_MS = 40;
const POINTER_GAIN = 1.0;
/** A single pinch kept still this long says what the profile's long hold will do (it acts at LONG_HOLD_MS). */
const LONG_HOLD_HINT_MS = 400;
/**
 * After a long hold acts, another this soon is ignored: a pinch held 2 s pressed the microphone
 * and then Send at once on the device (2026-11-12). A new hold needs a fresh pinch after it.
 */
const LONG_HOLD_GAP_MS = 2000;
const PHONE_STATUS: Record<PhoneState, string> = {
  offline: 'phone offline: open the companion app',
  ready: 'checking the phone…',
  asking: 'on the phone, tap Start to share',
  live: 'phone sharing',
};

const APPS_HINT = 'apps: swipe left/right, down for the row of apps, pinch to pick, Back to leave';

// Apps first: the bar opens with it focused, so Back then a pinch is the app overview from anywhere
// (no swipe opens it any more). The glasses also reset focus to the first button after a Back.
const NAV_BUTTONS: { action: PhoneNav; label: string }[] = [
  { action: 'recents', label: 'Apps' },
  { action: 'back', label: 'Back' },
  { action: 'home', label: 'Home' },
  { action: 'notifications', label: 'Notif' },
];

export function PhoneScreen({ pairAgain = false, onEnded, onLeave }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const linkRef = useRef<PhoneLink | null>(null);
  const connectorRef = useRef<PhoneConnector | null>(null);
  /** When the phone last said anything on the channel. */
  const lastHeard = useRef(0);
  /** Why the phone is ending the session, if it said so before closing. */
  const bye = useRef<PhoneByeReason | null>(null);
  const frame = useRef<Rect>({ x: 0, y: 0, width: 600, height: 600 });
  const cursor = useRef<Point>({ x: 300, y: 300 });
  // A pinch released before the hold (HOLD_DRAG_MS) is a tap; after it, the hold has taken over.
  const tracker = useRef(new GestureTracker(DEFAULT_GESTURES));
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** A single pinch kept still: the hint, then the profile's long hold (Claude: microphone, send). */
  const longHoldTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
  /** The profile took this tap-and-a-half hold (Claude: send): no finger goes down, not even if it moves. */
  const doubleHoldTaken = useRef(false);
  /** When the last long hold acted: another within LONG_HOLD_GAP_MS is the same pinch held on. */
  const lastLongHold = useRef(-Infinity);
  /** A tap waiting DOUBLE_TAP_MS for a second one (then it's a double tap). */
  const pendingTap = useRef<{ at: Point; timer: ReturnType<typeof setTimeout> } | null>(null);
  const touchSentAt = useRef(0);
  /**
   * The phone's app overview is open (left twice, or Apps on the bar): left/right move through it
   * at once (no wait for a double), up/down do nothing
   * (a card swiped up closes that app), a pinch picks one, Back leaves.
   */
  const pickingApps = useRef(false);
  /** In the overview, the row of apps under the cards (swipe down): left/right step the cursor along it. */
  const appsRow = useRef<{ apps: OverviewApp[]; at: number } | null>(null);
  const stopPicking = () => {
    pickingApps.current = false;
    appsRow.current = null;
  };
  /** A finger is down on the phone (tap-and-a-half). */
  const touchDown = useRef(false);
  const swipeRef = useRef<(gesture: SwipeGesture) => void>(() => {});
  const swipes = useRef(
    new SwipeReader(
      (gesture) => swipeRef.current(gesture),
      (swipe) => setLastInput(waitingHint(swipe, 'phone', profileRef.current)),
      undefined,
      PHONE_DOUBLES,
    ),
  );
  /** Text sent to the phone and not yet confirmed: it goes back in the box if the phone had no field. */
  const pendingText = useRef<string | null>(null);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  const onLeaveRef = useRef(onLeave);
  onLeaveRef.current = onLeave;

  const [focus, setFocus] = useState<Focus>('view');
  const focusRef = useRef(focus);
  focusRef.current = focus;
  const [phone, setPhone] = useState('reaching the phone…');
  /** The remembered phone isn't connected (a connect code shows too, in case it was reset). */
  const [phoneOffline, setPhoneOffline] = useState(false);
  /** The pairing code, while the phone asks for approval. */
  const [code, setCode] = useState<string | null>(null);
  /** The connect code, while the server waits for it to be typed into the phone's companion. */
  const [connectCode, setConnectCode] = useState<string | null>(null);
  /** A connect code was typed into the phone and it answered: what follows is a new step. */
  const [phoneFound, setPhoneFound] = useState(false);
  const connectCodeShown = useRef(false);
  const [media, setMedia] = useState<RTCPeerConnectionState>('new');
  const [channelOpen, setChannelOpen] = useState(false);
  const [screen, setScreen] = useState<string | null>(null);
  const [path, setPath] = useState<'local' | 'remote' | null>(null);
  const [rttMs, setRttMs] = useState<number | null>(null);
  /** The phone's own screen lit (true) or dark; null when the phone can't switch it (no Shizuku). */
  const [panelOn, setPanelOn] = useState<boolean | null>(null);
  /** Capture on the phone → shown here, over the last second (status bar). */
  const [videoDelay, setVideoDelay] = useState<string | null>(null);
  const [lastInput, setLastInput] = useState('');
  /** The ? panel (shortcuts), under the bar while it shows. */
  const [showHelp, setShowHelp] = useState(false);
  /** How far scroll swipes go (↕ on the bar), per app the phone shows; '' when it names none. */
  const [scrollLevels, setScrollLevels] = useState<PhoneScrollLevels>(loadPhoneScrollLevels);
  const scrollLevelsRef = useRef(scrollLevels);
  const [appName, setAppName] = useState('');
  const appNameRef = useRef('');
  /** The followed app's package, which picks its profile; '' when the phone names none. */
  const [pkg, setPkg] = useState('');
  const pkgRef = useRef('');
  /** ✦ per app (apps/prefs.ts). */
  const [switches, setSwitches] = useState<ProfileSwitches>(loadProfileSwitches);
  const switchesRef = useRef(switches);
  const active = activeProfile(pkg, switches);
  /** The profile at work for the app in front, if any. */
  const profileRef = useRef<AppProfile | null>(null);
  profileRef.current = active.profile;
  /** What the profile highlighted (apps/highlight.ts) and its box on the view. */
  const highlight = useRef<Highlight | null>(null);
  const [highlightBox, setHighlightBox] = useState<Rect | null>(null);
  /** A profile action waiting for the phone's answer (controls or walked), for the app it was asked in. */
  const pendingAction = useRef<{ action: ProfileAction; names: readonly string[]; pkg: string; gesture?: SwipeGesture } | null>(null);
  /** The action grid's focused cell (while focus is 'grid'). */
  const [gridAt, setGridAt] = useState<GridCell>('centre');
  const gridRef = useRef<HTMLDivElement>(null);
  /** The bar was reached from the grid (up off its top): down goes back there. */
  const barFromGrid = useRef(false);
  /** Text the phone had no field for, handed back to the Type panel. */
  const [refill, setRefill] = useState<{ text: string } | null>(null);

  // On the bar, the grid and in Type a pinch presses the focused button, wherever the glasses' pointer is.
  usePinchPressesFocused(focus === 'bar' || focus === 'type' || focus === 'grid');

  const drawCursor = () => {
    const el = cursorRef.current;
    if (el) el.style.transform = `translate(${cursor.current.x}px, ${cursor.current.y}px)`;
  };

  const clampToFrame = (p: Point): Point => {
    const f = frame.current;
    return {
      x: Math.min(f.x + f.width - 1, Math.max(f.x, p.x)),
      y: Math.min(f.y + f.height - 1, Math.max(f.y, p.y)),
    };
  };

  const send = (message: ToPhone, label: string) => {
    const sent = linkRef.current?.send(message) ?? false;
    setLastInput(sent ? label : 'phone not connected yet');
  };

  const atCursor = () => toFrame(cursor.current, frame.current);

  // ---- connection ----
  useEffect(() => {
    let ended = false;
    /** The DataChannel opened at least once: a later loss is worth reconnecting by itself. */
    let everConnected = false;
    const end = (reason: string, retry = false) => {
      if (ended) return;
      ended = true;
      onEndedRef.current(reason, retry && everConnected);
    };

    let connector: PhoneConnector | null = null;
    const link = new PhoneLink((candidate) => connector?.sendCandidate(candidate), videoRef.current!, {
      onState: (state) => {
        setMedia(state);
        // Typically the glasses' display was off: their page stopped answering and the phone gave up.
        if (state === 'failed') end('The video connection to the phone failed.', true);
      },
      onChannel: (open) => {
        setChannelOpen(open);
        if (open) {
          everConnected = true;
          lastHeard.current = performance.now();
          // Reached directly: the relay (and the server) aren't needed any more.
          connector?.connected();
        } else {
          // The phone's own reasons (Stop, other glasses, capture stopped) stay ended; a bare loss reconnects.
          const reason = bye.current;
          end(reason ? describeBye(reason) : 'The connection to the phone closed.', reason === null || reason === 'silent');
        }
      },
      onMessage: (message: FromPhone) => {
        lastHeard.current = performance.now();
        if (message.type === 'screen') {
          const w = Math.round(message.region.width * message.width);
          const h = Math.round(message.region.height * message.height);
          setScreen(message.app ? `${message.app} ${w}×${h}` : `${w}×${h}`);
          appNameRef.current = message.app ?? '';
          setAppName(message.app ?? '');
          const followed = message.pkg ?? '';
          if (followed !== pkgRef.current) {
            // Another app in front: its own profile (if any), and nothing highlighted.
            pkgRef.current = followed;
            setPkg(followed);
            clearHighlight();
          }
        } else if (message.type === 'result') onResult(message.of, message.ok);
        else if (message.type === 'overviewApps') onOverviewApps(message.apps);
        else if (message.type === 'controls') onControls(message.pkg, message.items);
        else if (message.type === 'walked') onWalked(message.pkg, message.item);
        else if (message.type === 'pong') setRttMs(Date.now() - message.t);
        else if (message.type === 'panel') setPanelOn(message.on);
        else if (message.type === 'bye') bye.current = message.reason;
      },
    });
    linkRef.current = link;

    connector = new PhoneConnector(
      openRelay,
      {
        onConnectCode: (shown) => {
          if (shown) connectCodeShown.current = true;
          else if (connectCodeShown.current) setPhoneFound(true);
          setConnectCode(shown);
        },
        onPhone: (state) => {
          setPhone(PHONE_STATUS[state]);
          setPhoneOffline(state === 'offline');
        },
        onCode: setCode,
        onOffer: (sdp) => link.handleOffer(sdp),
        onCandidate: (candidate) => void link.addCandidate(candidate),
        onPong: (t) => setRttMs(Date.now() - t),
        onFailed: end,
      },
      pairAgain,
    );
    connectorRef.current = connector;

    // On the channel, the ping is how each side knows the other is still there (no server to say
    // so); before it opens, the relay's round trip.
    const ping = setInterval(() => {
      if (link.send({ type: 'ping', t: Date.now() })) {
        // Not while hidden: the page's timers may be throttled, and the phone waits for us then.
        const silent = document.visibilityState !== 'hidden' && performance.now() - lastHeard.current > SILENT_MS;
        if (silent) end('The phone stopped answering (out of range, or its app stopped).', true);
      } else {
        connector?.ping();
      }
    }, PING_MS);
    const pathPoll = setInterval(() => {
      link.path().then(setPath, () => {});
    }, 2000);
    // Once a second, the video's figures to the phone, which logs them with its own (phoneStats.ts).
    const frames = new FrameWindow();
    const stopFrames = watchFrames(videoRef.current!, (frame) => frames.add(frame));
    const statsTimer = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      link.stats().then(({ rx, fps, rttMs: linkRtt }) => {
        const summary = frames.take();
        setVideoDelay(videoDelayLabel(summary));
        link.send({ type: 'stats', ...phoneStatsReport(rx, summary, fps, linkRtt) });
      }, () => {});
    }, STATS_MS);
    let hiddenTimer: ReturnType<typeof setTimeout> | null = null;
    let paused = false;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (hiddenTimer !== null) return;
        // Connected: pause (the phone stops the video and waits). Not yet: end, as before.
        paused = link.send({ type: 'pause' });
        hiddenTimer = paused
          ? setTimeout(() => end('The display was off for 10 minutes, so the session ended.', true), PAUSED_MS)
          : setTimeout(() => end('The session was closed while the app was hidden.'), HIDDEN_MS);
      } else if (hiddenTimer !== null) {
        clearTimeout(hiddenTimer);
        hiddenTimer = null;
        if (paused) {
          paused = false;
          // The phone's answers may not have reached a frozen page: count from now.
          lastHeard.current = performance.now();
          link.send({ type: 'resume' });
          setLastInput('display back on: video resumed');
        }
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      ended = true;
      document.removeEventListener('visibilitychange', onVisibility);
      if (hiddenTimer !== null) clearTimeout(hiddenTimer);
      clearInterval(ping);
      clearInterval(pathPoll);
      clearInterval(statsTimer);
      stopFrames();
      // Closing the connection is what tells the phone (it ends its side when the channel closes).
      link.close();
      linkRef.current = null;
      connector?.close();
      connectorRef.current = null;
    };
  }, []);

  // The phone's frame changes size with its crop and rotation: re-fit it and keep the cursor on it.
  useEffect(() => {
    const video = videoRef.current!;
    const onResize = () => {
      if (!video.videoWidth || !video.videoHeight) return;
      frame.current = frameRect({ width: video.videoWidth, height: video.videoHeight });
      // The highlight's box was for the old frame.
      clearHighlight();
      cursor.current = clampToFrame(cursor.current);
      drawCursor();
    };
    video.addEventListener('resize', onResize);
    drawCursor();
    return () => video.removeEventListener('resize', onResize);
  }, []);

  // ---- focus: view, bar, type ----
  const back = () => {
    const current = focusRef.current;
    if (current === 'view' && pickingApps.current) {
      stopPicking();
      send({ type: 'nav', action: 'back' }, 'left the apps');
      return;
    }
    clearHighlight();
    if (current === 'view' && hasGrid(profileRef.current)) openGrid();
    else setFocus(current === 'view' ? 'bar' : 'view');
  };
  const backRef = useRef(back);
  backRef.current = back;

  // Glasses Back calls history.back() only when there is an entry to go back to; keep one (SessionScreen does the same).
  useEffect(() => {
    history.pushState({ glassesBack: true }, '');
    const onPopState = () => {
      history.pushState({ glassesBack: true }, '');
      backRef.current();
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      if ((history.state as { glassesBack?: boolean } | null)?.glassesBack) history.back();
    };
  }, []);

  useLayoutEffect(() => {
    // Leaving the view for the bar or Type: the app overview's swipes and any highlight are over.
    if (focus !== 'view') {
      stopPicking();
      clearHighlight();
    }
    if (focus !== 'bar') barFromGrid.current = false;
    if (focus === 'grid') {
      // Held as the bar's Apps is: the glasses reset focus right after a Back.
      const button = gridRef.current?.querySelector<HTMLElement>(`[data-cell="${gridAt}"]`);
      if (button) focusHeld(button, () => focusRef.current === 'grid');
    } else if (focus === 'bar') {
      // Held: the glasses reset focus right after a Back, and Apps lost it (2026-12-01).
      const apps = barRef.current?.querySelector('button');
      if (apps) focusHeld(apps, () => focusRef.current === 'bar');
    } else if (focus !== 'type' && document.activeElement instanceof HTMLElement) {
      // (Type: the panel focuses and clicks its box itself, inside the pinch that opened it.)
      document.activeElement.blur();
    }
  }, [focus, gridAt]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const current = focusRef.current;
      if ((e.key === 'Escape' || e.key === 'Backspace') && !(e.target instanceof HTMLTextAreaElement)) {
        // The glasses' Back, as a key (as in a PC session).
        e.preventDefault();
        e.stopPropagation();
        backRef.current();
        return;
      }
      if (current === 'view') {
        const swipe = swipeOf(e.key);
        if (!swipe) return;
        e.preventDefault();
        e.stopPropagation();
        if (pickingApps.current) {
          swipes.current.cancel();
          const row = appsRow.current;
          if (row) {
            // On the row of apps: left/right step along it, up goes back to the cards.
            if (swipe === 'left' || swipe === 'right') {
              row.at = Math.min(row.apps.length - 1, Math.max(0, row.at + (swipe === 'right' ? 1 : -1)));
              showRowApp();
            } else if (swipe === 'up') {
              appsRow.current = null;
              setLastInput(APPS_HINT);
            }
            return;
          }
          if (swipe === 'left' || swipe === 'right') send(appsSwipe(swipe), `apps: swipe ${swipe}`);
          else if (swipe === 'down') send({ type: 'overviewApps' }, 'looking for the row of apps…');
          else setLastInput(APPS_HINT);
          return;
        }
        const hl = highlight.current;
        const profile = profileRef.current;
        if (hl && profile?.whileHighlighted === 'map') {
          // A map's swipes step between its controls at once (no doubles); one it doesn't list lets go.
          swipes.current.cancel();
          const to = mapMove(profile, hl, swipe);
          if (to) {
            runProfileAction({ highlight: to[0] }, to);
          } else {
            clearHighlight();
            setLastInput(`${profile.name}: highlight off`);
          }
          return;
        }
        swipes.current.swipe(swipe);
      } else if (current === 'bar') {
        const buttons = Array.from(barRef.current?.querySelectorAll('button') ?? []);
        const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          const step = e.key === 'ArrowRight' ? 1 : -1;
          buttons[(Math.max(0, at) + step + buttons.length) % buttons.length]?.focus();
        } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
          e.preventDefault();
          setFocus(e.key === 'ArrowDown' && barFromGrid.current && hasGrid(profileRef.current) ? 'grid' : 'view');
        }
      } else if (current === 'grid') {
        const swipe = swipeOf(e.key);
        if (!swipe) return;
        e.preventDefault();
        e.stopPropagation();
        gridSwipeRef.current(swipe);
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      swipes.current.cancel();
    };
  }, []);

  swipeRef.current = (gesture: SwipeGesture) => {
    // A left/right that waited for a double may land after the swipes left the view.
    if (focusRef.current !== 'view') return;
    const action = phoneSwipeAction(gesture, profileRef.current);
    if (action.kind === 'profile') {
      runProfileAction(action.action, undefined, gesture);
      return;
    }
    genericSwipe(gesture);
  };

  /** A swipe as in any app (no profile, or a profile's press with nothing to press here). */
  const genericSwipe = (gesture: SwipeGesture) => {
    const action = phoneSwipeAction(gesture);
    // Any other gesture (a scroll above all) ends the highlight: its box would be stale.
    clearHighlight();
    if (action.kind === 'type') {
      setFocus('type');
      setLastInput('swipe right twice → type');
    } else if (action.kind === 'back') {
      send({ type: 'nav', action: 'back' }, 'swipe down twice → back');
    } else if (action.kind === 'swipe') {
      const strength = phoneLevelFor(scrollLevelsRef.current, appNameRef.current) / 100;
      send(scrollSwipe(action.direction, atCursor(), strength), `swipe ${action.direction}`);
    }
  };
  const genericSwipeRef = useRef(genericSwipe);
  genericSwipeRef.current = genericSwipe;

  // ---- gestures on the view ----
  // A pinch taps at the cursor; a second within DOUBLE_TAP_MS makes it a double tap (so a single
  // tap goes that much later, as a click does in a PC session). That second pinch is armed: if it
  // moves, or stays down HOLD_DRAG_MS, the finger goes down at the cursor (no first tap), follows
  // the drag and lifts on release (drag and drop, selecting, a long press).
  const clearPendingTap = () => {
    if (pendingTap.current) clearTimeout(pendingTap.current.timer);
    pendingTap.current = null;
  };

  /** Sends a tap held back for a possible second one now (a hold or a drag followed it). */
  const flushTap = () => {
    const tap = pendingTap.current;
    if (!tap) return;
    clearPendingTap();
    send({ type: 'tap', ...tap.at }, 'tap');
  };

  const touch = (phase: 'down' | 'move' | 'up') => {
    if (phase === 'down' && touchDown.current) return;
    if (phase !== 'down' && !touchDown.current) return;
    touchDown.current = phase !== 'up';
    touchSentAt.current = performance.now();
    send({ type: 'touch', phase, ...atCursor() }, phase === 'down' ? 'finger down: move to drag' : phase === 'up' ? 'finger up' : 'drag');
  };

  const handleGesture = (event: GestureEvent) => {
    if (focusRef.current !== 'view') return;

    switch (event.kind) {
      case 'tap': {
        // Picking an app in the overview: the tap takes it, and the overview is gone.
        stopPicking();
        const hl = highlight.current;
        if (hl && !pendingTap.current) {
          // A highlighted thing is pressed at once (no wait for a double tap), and a text field
          // opens Type within this pinch, so the composer may open with it.
          clearHighlight();
          send({ type: 'tap', ...atCursor() }, 'tap');
          if (opensType(hl.item)) setFocus('type');
          break;
        }
        if (pendingTap.current) {
          const at = pendingTap.current.at;
          clearPendingTap();
          send({ type: 'doubleTap', ...at }, 'double tap');
        } else {
          const at = atCursor();
          pendingTap.current = {
            at,
            timer: setTimeout(() => {
              pendingTap.current = null;
              send({ type: 'tap', ...at }, 'tap');
            }, DOUBLE_TAP_MS),
          };
        }
        break;
      }
      case 'hold': {
        clearPendingTap();
        const doubleHold = profileRef.current?.doubleHold;
        if (doubleHold) {
          doubleHoldTaken.current = true;
          runProfileAction({ press: doubleHold.press });
          break;
        }
        touch('down');
        break;
      }
      case 'dragStart':
        // Moving the cursor by hand lets go of a highlight, and isn't a long hold.
        clearHighlight();
        clearLongHold();
        if (event.held) {
          clearPendingTap();
          if (!doubleHoldTaken.current) touch('down');
        } else {
          flushTap();
        }
        break;
      case 'drag':
        cursor.current = clampToFrame({
          x: cursor.current.x + event.dx * POINTER_GAIN,
          y: cursor.current.y + event.dy * POINTER_GAIN,
        });
        drawCursor();
        // The finger follows, a few times a second is plenty (the phone smooths between).
        if (touchDown.current && performance.now() - touchSentAt.current >= TOUCH_MOVE_MS) touch('move');
        break;
      case 'dragEnd':
        if (event.held) touch('up');
        doubleHoldTaken.current = false;
        break;
      case 'holdEnd':
        touch('up');
        doubleHoldTaken.current = false;
        break;
      case 'longHold': {
        const hold = profileRef.current?.hold;
        const now = performance.now();
        if (!hold || now - lastLongHold.current < LONG_HOLD_GAP_MS) break;
        lastLongHold.current = now;
        runProfileAction({ press: hold.press });
        break;
      }
    }
  };

  const clearLongHold = () => {
    longHoldTimers.current.forEach(clearTimeout);
    longHoldTimers.current = [];
  };

  const clearHoldTimer = () => {
    if (holdTimer.current !== null) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    clearLongHold();
  };

  /** A single pinch in an app whose profile has a long hold: say what's coming, then do it if still held. */
  const startLongHold = (id: number) => {
    const hold = profileRef.current?.hold;
    if (!hold) return;
    longHoldTimers.current = [
      setTimeout(() => setLastInput(`keep holding: ${hold.says}`), LONG_HOLD_HINT_MS),
      setTimeout(() => {
        longHoldTimers.current = [];
        tracker.current.longHold(id).forEach(handleGestureRef.current);
      }, LONG_HOLD_MS),
    ];
  };

  // Aim or Twist: the wristband moves the pinch instead of the glasses' pointer (useWristPointer.ts).
  const wrist = useWristPointer((id, at, time) => {
    if (focusRef.current === 'view') tracker.current.move(id, at.x, at.y, time).forEach(handleGestureRef.current);
  }, setLastInput);

  const onPointerDown = (e: ReactPointerEvent) => {
    if (focusRef.current !== 'view') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    // The second pinch of a quick pair (a tap is waiting): armed, tap-and-a-half.
    const armed = pendingTap.current !== null;
    // Its first tap waits until this pinch is decided: a quick release makes a double tap, a drag
    // or a hold drops it.
    if (armed) clearTimeout(pendingTap.current!.timer);
    tracker.current.down(e.pointerId, e.clientX, e.clientY, e.timeStamp, armed);
    wrist.down(e.pointerId, { x: e.clientX, y: e.clientY }, e.timeStamp);
    clearHoldTimer();
    if (!armed) {
      startLongHold(e.pointerId);
      return;
    }
    const id = e.pointerId;
    holdTimer.current = setTimeout(() => {
      holdTimer.current = null;
      tracker.current.hold(id).forEach(handleGestureRef.current);
    }, HOLD_DRAG_MS);
  };

  const onPointerMove = (e: ReactPointerEvent) => {
    const p = wrist.at(e.pointerId, { x: e.clientX, y: e.clientY });
    if (wrist.drives(e.pointerId)) return;
    tracker.current.move(e.pointerId, p.x, p.y, e.timeStamp).forEach(handleGesture);
  };

  const onPointerUp = (e: ReactPointerEvent) => {
    clearHoldTimer();
    const p = wrist.at(e.pointerId, { x: e.clientX, y: e.clientY });
    wrist.end(e.pointerId, e.timeStamp);
    tracker.current.up(e.pointerId, p.x, p.y, e.timeStamp).forEach(handleGesture);
  };

  const onPointerCancel = (e: ReactPointerEvent) => {
    clearHoldTimer();
    wrist.end(e.pointerId, e.timeStamp);
    tracker.current.cancel(e.pointerId).forEach(handleGesture);
    // A first tap paused for a second pinch that never finished goes out on its own.
    flushTap();
  };

  const handleGestureRef = useRef(handleGesture);
  handleGestureRef.current = handleGesture;

  // ---- bar and type ----
  const nav = (action: PhoneNav) => {
    if (action === 'recents') {
      openApps();
    } else {
      stopPicking();
      send({ type: 'nav', action }, action);
    }
    setFocus('view');
  };

  const openApps = () => {
    pickingApps.current = true;
    send({ type: 'nav', action: 'recents' }, APPS_HINT);
  };

  /** The phone's answer to swipe down in the overview: the cursor goes to the first app of its row. */
  const onOverviewApps = (apps: OverviewApp[]) => {
    if (!pickingApps.current || focusRef.current !== 'view') return;
    if (apps.length === 0) {
      setLastInput('no row of apps in the overview (yet): swipe down again');
      return;
    }
    appsRow.current = { apps, at: 0 };
    showRowApp();
  };

  /** Puts the cursor on the row's current app; a pinch then taps it, as anywhere else. */
  const showRowApp = () => {
    const row = appsRow.current;
    if (!row) return;
    const app = row.apps[row.at];
    const f = frame.current;
    cursor.current = clampToFrame({ x: f.x + app.x * f.width, y: f.y + app.y * f.height });
    drawCursor();
    setLastInput(`${app.label || 'app'} (${row.at + 1}/${row.apps.length}): pinch opens · up: the cards`);
  };

  // ---- the action grid ----
  const openGrid = () => {
    const grid = profileRef.current?.grid;
    const start = grid && gridStart(grid);
    if (!grid || !start) return;
    setGridAt(start);
    setFocus('grid');
    setLastInput(`${profileRef.current!.name}: ${grid[start]!.label} · swipe to move, pinch presses, up: the bar, Back: the view`);
  };

  const gridSwipe = (swipe: Swipe) => {
    const grid = profileRef.current?.grid;
    if (!grid) return;
    const to = gridMove(grid, gridAt, swipe);
    if (to === 'bar') {
      setFocus('bar');
      barFromGrid.current = true;
    } else if (to) {
      setGridAt(to);
      setLastInput(grid[to]!.label);
    }
  };
  const gridSwipeRef = useRef(gridSwipe);
  gridSwipeRef.current = gridSwipe;

  /** A pinch on a cell: back to the view, and the action runs there (the phone's answer needs the view). */
  const pressCell = (cell: GridCell) => {
    const entry = profileRef.current?.grid?.[cell];
    if (!entry || focusRef.current !== 'grid') return;
    focusRef.current = 'view';
    setFocus('view');
    runProfileAction(entry.action);
  };

  // ---- app profiles ----
  const clearHighlight = () => {
    highlight.current = null;
    pendingAction.current = null;
    setHighlightBox(null);
  };

  /** Puts the cursor on a highlighted thing and draws its box; a pinch then presses it. */
  const showHighlight = (profile: AppProfile, h: Highlight) => {
    highlight.current = h;
    const f = frame.current;
    const box = { x: f.x + h.item.x * f.width, y: f.y + h.item.y * f.height, width: h.item.w * f.width, height: h.item.h * f.height };
    setHighlightBox(box);
    cursor.current = clampToFrame({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    drawCursor();
    setLastInput(highlightStatus(profile, h));
  };

  /** Asks the phone for what a profile action needs: its controls (to find `names` in), or a walk. */
  const runProfileAction = (action: ProfileAction, names?: readonly string[], gesture?: SwipeGesture) => {
    const profile = profileRef.current;
    if (!profile) return;
    const wanted = names ?? ('highlight' in action ? [action.highlight] : 'press' in action ? action.press : []);
    pendingAction.current = { action, names: wanted, pkg: pkgRef.current, gesture };
    const label = `${profile.name}: ${describeAction(profile, action)}…`;
    if ('walk' in action) send({ type: 'walk', dir: action.walk, unit: action.unit }, label);
    else send({ type: 'controls' }, label);
  };

  /** The answer pending for this app, taken; null if there's none (or it's for another app, or too late). */
  const takePending = (answerPkg: string, walk: boolean) => {
    const pending = pendingAction.current;
    const profile = profileRef.current;
    if (!pending || !profile || 'walk' in pending.action !== walk) return null;
    if (answerPkg !== pending.pkg || answerPkg !== pkgRef.current || focusRef.current !== 'view') return null;
    pendingAction.current = null;
    return { pending, profile };
  };

  /** The phone's controls: the first of the wanted ones on screen is highlighted. */
  const onControls = (answerPkg: string, items: PhoneItem[]) => {
    const taken = takePending(answerPkg, false);
    if (!taken) return;
    const { pending, profile } = taken;
    const found = firstOnScreen(profile, pending.names, items);
    if ('press' in pending.action) {
      // A long hold: tap it where it is, nothing highlighted (Claude: the microphone, or Send).
      if (found) {
        const { item } = found;
        send({ type: 'tap', x: item.x + item.w / 2, y: item.y + item.h / 2 }, `${profile.name}: ${controlName(profile, found.name)}`);
      } else if (pending.action.orGeneric && pending.gesture) {
        // Nothing of the profile's here: the swipe does what it does in any app.
        genericSwipeRef.current(pending.gesture);
      } else {
        setLastInput(notFoundStatus(profile, pending.action));
      }
      return;
    }
    // Not found: say so; anything highlighted stays where it was.
    if (found) showHighlight(profile, { item: found.item, name: found.name });
    else setLastInput(notFoundStatus(profile, { highlight: pending.names[0] }));
  };

  /** Where a walk landed (the phone scrolled it into view); at the end, the highlight stays. */
  const onWalked = (answerPkg: string, item?: PhoneItem) => {
    const taken = takePending(answerPkg, true);
    if (!taken) return;
    const { pending, profile } = taken;
    if (item) showHighlight(profile, { item });
    else setLastInput(notFoundStatus(profile, pending.action));
  };

  /** ✦: this app's profile on or off (Walk for an app without its own), remembered on this device. */
  const toggleProfile = () => {
    const app = pkgRef.current;
    if (!app) return;
    const own = ownProfile(app);
    const on = !activeProfile(app, switchesRef.current).on;
    const next = withSwitch(switchesRef.current, app, own !== null, on);
    switchesRef.current = next;
    setSwitches(next);
    saveProfileSwitches(next);
    const name = own?.name ?? 'Walk';
    setLastInput(on ? `${name} on in ${appNameRef.current || 'this app'}` : `${name} off: generic gestures`);
  };

  // The app's profile changed (another app, or ✦): its doubles wait for a second swipe, nothing is
  // highlighted any more, and the status bar says once what it does.
  const profile = active.profile;
  useEffect(() => {
    swipes.current.setWaitFor(phoneDoubles(profile));
    clearHighlight();
    // Another app (or ✦) while the grid is up: its actions may not exist any more.
    if (focusRef.current === 'grid') {
      const start = profile?.grid ? gridStart(profile.grid) : null;
      if (start) setGridAt(start);
      else setFocus('view');
    }
    if (profile) setLastInput(`${profile.name}: ${profile.hint} · ✦ turns it off`);
  }, [profile]);

  /** ↕: the next scroll strength for the app the phone shows, remembered on this device. */
  const cycleScrollLevel = () => {
    const app = appNameRef.current;
    const next = nextPhoneScrollLevel(phoneLevelFor(scrollLevelsRef.current, app));
    const levels = { ...scrollLevelsRef.current, [app]: next };
    scrollLevelsRef.current = levels;
    setScrollLevels(levels);
    savePhoneScrollLevels(levels);
    setLastInput(`${app || 'scroll'}: swipes ${next} %`);
  };

  const sendText = (text: string) => {
    const pieces = phoneText(text);
    if (pieces.length > 0) pendingText.current = text;
    for (const piece of pieces) send({ type: 'typeText', text: piece }, 'text → phone');
  };

  const onResult = (of: 'typeText' | 'key' | 'switchApp', ok: boolean) => {
    if (of === 'switchApp') {
      // Only a failure is reported: the phone knows no other app yet (open one there first).
      if (!ok) setLastInput('no other app to switch to yet: open one on the phone first');
      return;
    }
    // Not ok: nothing on the phone takes keyboard input (an app like a remote desktop client only
    // does while its own keyboard is open) and there's no text field on screen either.
    if (of === 'key') {
      setLastInput(ok ? 'key sent' : "key not sent: open the phone app's keyboard (or tap a text field)");
      return;
    }
    const text = pendingText.current;
    pendingText.current = null;
    if (ok) {
      setLastInput('text typed on the phone');
      return;
    }
    // Nothing on the phone to type into: keep the text rather than lose it.
    setLastInput("not typed: open the phone app's keyboard (or tap a text field), then Send text");
    if (text) setRefill({ text });
  };

  /**
   * Moves focus for you and holds it briefly: the glasses reset focus when the composer closes
   * and right after a Back (which opens the bar). A swipe of yours in the meantime lets go, and so
   * does leaving the place it was for ([wanted]).
   */
  const focusHeld = (el: HTMLElement, wanted: () => boolean = () => true) => {
    el.focus({ preventScroll: true });
    let swiped = false;
    const onKey = () => (swiped = true);
    document.addEventListener('keydown', onKey, true);
    for (const delay of [50, 150, 300, 500, 800]) {
      setTimeout(() => {
        if (!swiped && wanted() && el.isConnected && document.activeElement !== el) el.focus({ preventScroll: true });
      }, delay);
    }
    setTimeout(() => document.removeEventListener('keydown', onKey, true), 900);
  };

  const endSession = () => {
    linkRef.current?.send({ type: 'end' });
    onLeaveRef.current();
  };

  const connected = media === 'connected' && channelOpen;

  return (
    <div className={`stage look-lifted phone-stage${focus === 'grid' ? ' grid-open' : ''}`}>
      <video ref={videoRef} autoPlay playsInline muted />
      <div
        className="gesture-layer"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerCancel}
      />
      <div ref={cursorRef} className="phone-cursor" />
      {highlightBox && focus === 'view' && (
        <div
          className="phone-highlight"
          style={{ left: highlightBox.x, top: highlightBox.y, width: highlightBox.width, height: highlightBox.height }}
        />
      )}

      <div ref={barRef} className={`toolbar top${focus === 'view' ? ' dimmed' : ''}`}>
        {NAV_BUTTONS.map(({ action, label }) => (
          <button key={action} type="button" onClick={() => nav(action)}>
            {label}
          </button>
        ))}
        <button type="button" aria-pressed={focus === 'type'} onClick={() => setFocus(focus === 'type' ? 'view' : 'type')}>
          Type
        </button>
        <button type="button" onClick={cycleScrollLevel} title="Scroll strength for this app">
          ↕{phoneLevelFor(scrollLevels, appName)}
        </button>
        <button type="button" data-point={wrist.style} onClick={wrist.cycle} title="What moves the cursor in a pinch: your arm, or the wristband">
          {POINT_LABEL[wrist.style]}
        </button>
        {pkg && (
          <button type="button" aria-pressed={active.on} onClick={toggleProfile} title="This app's profile on or off">
            ✦
          </button>
        )}
        {panelOn !== null && (
          <button
            type="button"
            aria-pressed={panelOn}
            onClick={() => send({ type: 'panel', on: !panelOn }, panelOn ? 'phone screen off' : 'phone screen on')}
            title="The phone's own screen lit or dark (it keeps running either way)"
          >
            Screen
          </button>
        )}
        <button type="button" aria-pressed={showHelp} onClick={() => setShowHelp((v) => !v)}>
          ?
        </button>
        <button type="button" onClick={endSession}>
          End
        </button>
      </div>

      {focus === 'grid' && active.profile?.grid && (
        <div ref={gridRef} className="action-grid" aria-label={`${active.profile.name} actions`}>
          {GRID_CELLS.map((cell) => {
            const entry = active.profile!.grid![cell];
            return entry ? (
              <button key={cell} type="button" data-cell={cell} onClick={() => pressCell(cell)}>
                {entry.icon && <span className="icon">{entry.icon}</span>}
                <span>{entry.label}</span>
              </button>
            ) : (
              <div key={cell} className="empty" />
            );
          })}
        </div>
      )}

      {focus === 'type' && (
        <TypePanel
          keys={PHONE_KEYS}
          placeholder="Speak or write, then Send text: it goes into the phone"
          focusPinned={focusHeld}
          onSendText={sendText}
          onKey={(key) => {
            send({ type: 'key', key }, key);
            // Send finishes the job: straight back to the view. ⏎ (a new line) stays in Type.
            if (key === 'Send') setFocus('view');
          }}
          refill={refill}
          guardMs={TYPE_GUARD_MS}
        />
      )}

      {showHelp && focus === 'bar' && (
        <ShortcutsPanel
          target="phone"
          app={{ profile: active.profile, offName: active.own && !active.on ? ownProfile(pkg)?.name : undefined }}
        />
      )}

      {connectCode && (
        <div className="phone-pair" role="status">
          <p>{phoneOffline ? "Your phone isn't connected" : 'Connect your phone'}</p>
          <p className="code">{connectCode.replace('-', ' ')}</p>
          <p>
            {phoneOffline
              ? 'Start the Glasscast app on the phone. If you unpaired or reinstalled it, type this code under Connect glasses.'
              : 'Open the Glasscast app on your phone, and under Connect glasses type this code.'}
          </p>
        </div>
      )}

      {code && (
        <div className="phone-pair" role="status">
          {/* Right after a connect code, say it's a new step: it looked like the code had reset. */}
          <p>{phoneFound ? 'Phone found ✓ Now approve the pairing' : 'Pair with the phone'}</p>
          <p className="code">{`${code.slice(0, 3)} ${code.slice(3)}`}</p>
          <p>
            {phoneFound
              ? 'A new code: the phone shows it too. Tap Approve in the Glasscast app or its notification.'
              : 'Check the phone shows the same code, then tap Approve in the Glasscast app or its notification.'}
          </p>
        </div>
      )}

      <div className="status">
        <span className={connected ? 'dot' : 'dot warn'}>●</span>
        <span>{connected ? `live (${path ?? '…'})` : connectCode ? 'waiting for the code on the phone' : code ? 'pairing: approve on the phone' : media === 'new' ? phone : media}</span>
        {screen && (
          <span>
            {profileMark(active)}
            {screen}
          </span>
        )}
        {rttMs !== null && <span>{rttMs} ms</span>}
        {videoDelay !== null && <span>{videoDelay}</span>}
        <span className="input-trace">{lastInput}</span>
      </div>
    </div>
  );
}
