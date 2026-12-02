# The glasses client (client-web)

A React 19 + TypeScript app built by Vite into `client-web/dist`, which the server serves
from disk. It runs in the Meta Ray-Ban Display WebView: 600×600, additive display (black is
transparent), input as arrow keys (swipes), pointer taps at the glasses' pointer (pinches),
pointer drags (pinch-drag) and `history.back()` (middle-finger pinch).

## Files

| File | Role |
| --- | --- |
| `src/main.tsx` | Mounts `<App/>` without `<StrictMode>` (double effects would open two sessions). |
| `src/App.tsx` | A server without a PC (`/features`, as a hosted relay says: `features.ts`) goes straight to the phone session on page load; `choose` is then only where End leads. Phases: `choose` (PC or Phone, last choice focused) → `pairing` (PC only; skipped with a stored device token) → `session` → `ended` (Reconnect / Pair again / PC or phone). Phone goes straight to its session, which pairs with the phone itself when needed; its Pair again forgets that pairing. End on a bar goes straight back to `choose`. |
| `src/PairingScreen.tsx` | Shows the pairing code and countdown; Try again. |
| `src/pinchPress.ts` | Outside a session and on a phone session's bar and Type panel, a pinch anywhere presses the focused button, or focuses and clicks the focused text box (which opens the composer). |
| `src/connection.ts` | Pair and session sockets; the only place tokens live (see [pairing-and-auth.md](pairing-and-auth.md)). |
| `src/rtc.ts` | Receive-only `RTCPeerConnection` (video to `<video>`, the audio stream to `AudioOutput`), stats snapshot, `watchFrames`. |
| `src/audioOutput.ts` | Plays the PC's sound through Web Audio (a muted `<audio>` keeps the stream flowing); see [audio.md](audio.md). |
| `src/SessionScreen.tsx` | The session UI and all its behaviour (~1000 lines): connection effect, navigation, gestures, modes, panning, overlay, toolbar. |
| `src/TypePanel.tsx` | Text box for the composer, Send text / Clear, key buttons, the focus chain. **Shared by PC and phone sessions** (same steps; the keys are a prop: `PC_KEYS`, `PHONE_KEYS` Enter and ⌫). |
| `src/focusnav.ts` | Pure navigation model: `NavTarget` (`view`/`controls`), `routeTap`, `backTarget`, `menuFocusFor`, `nextAppSlot`. |
| `src/swipes.ts` | **The one place swipes on the view are decided**, for PC and phone sessions: `SwipeReader` (single vs double left/right, `DOUBLE_SWIPE_MS` 300), `pcSwipeAction`, `phoneSwipeAction`, `waitingHint`. See "Swipes" below. |
| `src/shortcuts.ts`, `src/ShortcutsPanel.tsx` | The **?** button's panel on both bars: the session's gestures and shortcuts. Swipe doubles come from `swipes.ts`; pinch and Back rows are text here, updated with any gesture change (CLAUDE.md). In a phone app with a profile, its rows come first under "In <app>". |
| `src/apps/` | Phone app profiles (Chrome, Claude, Walk): gestures made for one app, the highlight, ✦ per app. See [app-profiles.md](app-profiles.md). |
| `src/PhoneScreen.tsx` | A phone session (see [phone-mode.md](phone-mode.md)): `phoneConnect.ts` (relay, connect code, pairing, handshake), `phoneRoute.ts` (the phone's id on this server), `phoneTrust.ts` (the crypto), `phoneSignal.ts` (relay socket), `phoneRtc.ts`, `phoneProtocol.ts`. |
| `src/gestures.ts` | `GestureTracker` (tap vs drag, 10 px / 500 ms; an *armed* press, the second of a pair, drags with the button held, and `hold()` after `HOLD_DRAG_MS` 400 holds it still), `TapThenHold` (spots that second press), `DOUBLE_TAP_MS` 350. See "Pinches" below. |
| `src/wrist.ts`, `src/wristSensor.ts`, `src/useWristPointer.ts` | The cursor from the wristband (Aim): the maths, the sensor, the hook both screens use. See "Moving the cursor with the wristband" below. |
| `src/newBuild.ts` | On a relay, a phone session that starts again (Reconnect, by itself, Phone after End) first asks whether the server has a newer page and reloads it then; the glasses kept running an old page after a deploy (2026-12-02). |
| `src/focusHold.ts` | Phone screen: moves focus and holds it for 0.9 s against the glasses' resets, putting it back before anything is painted. |
| `src/controls.ts`, `src/geometry.ts` | Cursor/pan/scroll maths and letterbox geometry (see [input-and-desktop.md](input-and-desktop.md)). |
| `src/overlay.ts` | Canvas: cursor (white or high-contrast yellow), region box, pan-edge glow. |
| `src/display.ts`, `src/scrollPrefs.ts` | Brightness levels and per-app scroll strength, in localStorage. |
| `src/audio.ts` | The ♪ setting (localStorage, default on), the stereo fix-up of the answer, the status bar's `V n · A n kbps` label (see [audio.md](audio.md)). |
| `src/mediaStats.ts` | Latency matching and the Stats panel text (see [stats-and-diagnostics.md](stats-and-diagnostics.md)). |
| `src/styles.css` | Looks (`natural`, `lifted`, `contrast`), `--brightness`, toolbar, panels; `touch-action: none` must stay in the initial CSS. |
| `build-label.mjs` | `Build <commit>[+] · <date time>` baked in as `__BUILD__`, shown on pairing/ended screens. |

## SessionScreen structure

State that must not go stale inside event handlers is mirrored in refs (`live`, `focused`,
`pin`, `currentApp`, `activeAppRef`, `scrollLevelsRef`, `edgeScroll`, …); handlers are
reassigned to refs each render (`swipeRef`, `backRef`, `setNavRef`, `restorePinRef`).

Effects:
1. **Connection** (mount once): `Session.open`, `VideoReceiver`, `watchFrames`, ping every
   2 s, stats every 1 s, scroll flush every 50 ms, visibility watch (hidden 5 s → end). Cleanup
   closes everything.
2. **Navigation** (mount once): `focusin`, captured `pointerdown`/`pointerup`/`click` on the
   stage (a pinch while on the controls presses the *focused* control), `keydown` on the
   document (swipes, Escape/Backspace as Back, Enter de-duplication).
3. **History**: pushes one entry so Back arrives as `popstate`; re-pushed after each Back.
4. **Overlay** redraw when cursor, region box, look or edge glow change.

## Navigation model

- `nav = 'view'`: swipes act on the desktop (`swipes.ts`, see "Swipes"), the top bar is hidden
  and click-through.
- The status bar says `live (local)` or `live (remote)`: `mediaPath` on the PC's address in the
  chosen ICE pair (private = local; see the LAN path in media-pipeline.md). Next to it
  `V n · A n kbps` (payload received; `A off` with ♪ off); the codec only when it isn't H.264. `nav = 'controls'`: swipes move focus, a pinch presses the focused control. On the mode bar,
  left from the first button goes to the last and right from the last to the first (`wrapAround`;
  the glasses' own focus moves stop at the ends). The phone bar does the same.
- Back from the view → controls (focus on Type from Pointer, Pointer otherwise); Back from the
  controls (and so from Type and Region) → home to Pointer mode. Two Backs within 400 ms count
  once (`SAME_BACK_MS`); a tap and an Enter within 500 ms are the same pinch, in either order
  (a quick pinch on the glasses can send both). Only the first presses: otherwise a toggle (?,
  Pan, ♪, Stats) switched on and straight back off, and seemed to need a long pinch. On the
  phone bar and the screens outside a session, `pinchPress.ts` (`OnePressPerPinch`) does this.
- The glasses reset focus after a Back and when the composer closes. Focus the app moves on
  purpose goes through `focusPinned`, which restores it for 600 ms (re-checked at 50/150/300/500 ms);
  any swipe or pinch ends the pin.

## Pinches (interface decision, 2026-09-27)

Like a laptop touchpad, on the PC and the phone alike (the user's choice); `GestureTracker`
decides, the screens act. **A tap is the default** (2026-09-29): a pinch let go within 0.2 s
(`tapGraceMs`) is a tap however much the hand drifted, and nothing moves during those 0.2 s; after
them, 14 px of travel (`tapThreshold`, was 10) from where the hand then was starts a drag.

| Pinch on the view | PC session (Pointer mode) | Phone session |
| --- | --- | --- |
| pinch | click (after 0.35 s, in case a second follows) | tap (after 0.35 s, likewise) |
| pinch and point the forearm (the wristband, below) | moves the cursor, nothing pressed | moves the cursor, nothing touched |
| two quick pinches | double-click | double tap (`doubleTap`: two taps 150 ms apart on the phone) |
| **pinch, then pinch and move** (tap-and-a-half) | drag with the left button held (select text, move a window): `mouseButton` down, moves, up; no click for the first pinch | a finger down at the cursor that follows the drag (`touch` down / move / up); no first tap |
| pinch, then pinch and hold still 0.4 s | the button goes down there; let go to release (a held click) | a finger down there: Android's long press |

- The second pinch counts when it starts within 0.35 s of the first (`TapThenHold`); the first
  pinch's click or tap waits until the second is decided.
- Moving straight away with a single pinch stays "move the cursor", as always; the deliberate
  second pinch is what presses, as on a touchpad.
- Replaced (2026-09-27): pinch, then pinch-and-hold used to open the controls (Back does that);
  a first version of drag used "hold still 0.4 s, then move" on a single pinch.
- Nothing stays pressed by accident: the PC releases a held button on a mode change or when the
  session ends; the phone lifts a held finger when the session ends.

## Moving the cursor with the wristband (2026-12-02)

In a pinch the cursor goes where the forearm points, like a laser pointer held at the elbow. The
user tried it against the glasses' own pinch-drag (moving the whole arm) and kept only this one;
that drag still moves the cursor in a pinch the band says nothing in (not worn, no permission, a
laptop). Turning the forearm like a key for left/right was tried too and dropped: it moves nothing.

`AIM_PX_PER_DEG` is 25: 12 degrees from the middle of the view to an edge (it began at 16, too much
movement; the user picked 25 from four levels tried on the device).

- **The sensor:** the Neural Band is a `RelativeOrientationSensor` with `sensorId: 'emg-wrist'`
  ([Meta's page](https://wearables.developer.meta.com/docs/develop/webapps/build/wrist/)).
  `devicemotion` and `deviceorientation` are the **head**. Any Chrome has the class; only the
  glasses' own carries `__imuQuatWrapped`, a moment after the page loads. Quaternions come w first
  unless `__imuQuatOrder` says `xyzw`. The band's frame: +Y along the forearm; world +Z is up.
- **Left/right comes mirrored** from the band (on the device, 2026-12-02: pointing left moved the
  cursor right), so `wristTurn` flips it. Meta's runtime mirrors the frame for one of the wrists: with the
  band on the other wrist it may be the wrong way round again.
- **What it can't see:** the band is on the forearm, so bending the hand at the wrist joint moves
  nothing.
- **Every pinch takes its own reference** (the heading drifts), so any starting pose works and
  turning back brings the cursor back. `wrist.ts`: `wristTurn` (degrees right, down, twist since
  the reference), `WristDrag` (one pinch: nothing in the 0.2 s grace, a 1.2° dead zone,
  then counted from the first pixel (`GestureTracker.move`'s `meant`: waiting for its 14 px threshold too made the cursor start with a jump);
  a jump over 45° between readings is the band's frame settling, not you).
- **Lag** (user, 2026-12-02: it felt behind). The cursor is drawn on the glasses, no round trip; the
  lag was the first smoothing filter (60-130 ms in a simulation) plus the band's radio. Now the
  filter lets go sooner as the wrist speeds up, and `WristDrag.offsetAt` draws the cursor on every
  display frame where the wrist is about to be: it makes up for the filter's own lag, the time since
  the last reading (at most 50 ms) and `LEAD_MS` 25 more, fading out when nearly still. Simulated:
  10-40 ms. A longer lead overshoots when a quick move stops. After a pinch over 0.5 s the readout says
  `aim: n readings/s`, the figure to tune this by. A finger held on the phone (tap-and-a-half) still
  trails: what it drags is the phone's video.
- **Jitter** (user, 2026-12-02: small movements shook). A hand at rest trembles at about 9 Hz, 0.1° or
  so: several pixels, and the prediction amplified it. How quick a movement is, which loosens the
  smoothing and brings in the prediction, is now judged over a whole tremble (`TREMOR_MS` 110), where it
  cancels out, and on each axis alone. Simulated: 4-10 px of shake down to about 1, quick moves as before,
  movements of a degree or so 20-90 ms later.
- `useWristPointer.ts` feeds those positions to the same `GestureTracker` instead of the pointer
  events', so taps, holds and tap-and-a-half are unchanged. A pinch without a reading from the band
  is moved by the glasses' own drag, and the readout says so.
- `wristSensor.ts` holds one sensor during a session while the page shows: the band streams
  outside pinches only then, at a cost to its battery. Ending the session or a hidden page stops it.

## Swipes (interface decision, 2026-09-27)

One rule set for PC and phone sessions, in `src/swipes.ts` only; the screens feed arrow keys to
a `SwipeReader` and act on what `pcSwipeAction` / `phoneSwipeAction` return.

| Swipe on the view | PC session | Phone session |
| --- | --- | --- |
| up once | at once: scroll (Pointer mode), pan (Pan on, View, Scroll) | at once: scroll the phone around the cursor |
| down once | at once, as up | after 0.3 s: scroll the phone around the cursor |
| up, up | (acts at once, no double) | two scrolls |
| down, down (within 0.3 s) | (acts at once, no double) | the phone's **Back** (closes the keyboard, a dialog, goes back a screen; user's choice, 2026-09-29) |
| right, right (within 0.3 s) | **Type** | **Type** |
| left, left (within 0.3 s) | **next app** shortcut | (acts at once, no double: two pages. Until 2026-11-12 it opened the app overview, too often by mistake; now only **Apps** on the bar does) |
| right or left once | after 0.3 s: nothing in Pointer mode, pan with Pan on / View / Scroll | page (a sideways swipe on the phone): left at once, right after 0.3 s |

The phone's **app overview** (Apps on the bar): the whole screen shows; swipe left/right through
the apps, pinch to pick one; the view then follows it. While it's open, left/right act at once
across the middle of the screen (left moves the cards left: the finger goes right), up does
nothing (a card swiped up closes that app), down goes to the **row of apps** under the cards
(Samsung's suggestions; the cursor steps along it with left/right, a pinch opens the one under it,
up goes back to the cards), Back leaves it.

- Why doubles: the shortcuts are the same on both targets, and a single stray swipe can't open
  Type or switch apps. The price: a single left or right acts 0.3 s late (accepted by the user; 0.5 s at first, cut to 0.3 s the same day as quick enough for a double).
- While a left/right waits, the status bar says what the second one would do ("swipe right
  again for Type").
- An up or down swipe while a left/right waits drops the waiting one: the band reads some
  down-swipes as left, and that stray left must not act.
- A waiting swipe that lands after the swipes left the view (Back, a panel opened) is ignored.
- Swipes on the controls, in Type and in Region (PC) don't go through this: they move focus.
- A phone app's **action grid** ([app-profiles.md](app-profiles.md), "The action grid") doesn't
  either: Back opens it (instead of the bar) in an app that has one, single swipes move at once,
  up off its top reaches the bar.
- **Phone app profiles** ([app-profiles.md](app-profiles.md)): the app in front may take some of
  these gestures (Chrome takes all four doubles, Claude down twice). `phoneSwipeAction` checks
  the profile first and leaves the rest as in this table; a profile's double makes that swipe
  wait in that app only (`phoneDoubles`).

## Type flow

Entering Type (`flushSync` so the panel exists inside the same user gesture) focuses and
clicks the textarea to try to open the composer → the composer's `change` moves focus to
**Send text** → sending moves focus to the first key, **Enter** on the PC or **Send** on the phone
(the app's send button, see phone-mode.md) → that key returns to the view (Pointer mode on the PC). A swipe of
the user's breaks the chain. Text has no length limit: `textChunks` sends it as `typeText`
messages of at most 500 characters, split between two non-space characters (the server trims
each message) and never inside an emoji; the server flattens newlines.

## Local storage

Only `glassesRemote.device` (device token + expiry), `glasses.videoBrightness`,
`glasses.scrollLevels`, `glasses.audio` (`on`/`off`). Every access is wrapped in try/catch; blocked storage just means
nothing is remembered.

## Build and deploy

`npm run build` = `tsc --noEmit && vite build`. The running server serves the new `dist`
at once; the user presses Restart in the glasses' web app menu. `index.html` is `no-cache`,
hashed `/assets` are immutable (`ClientCaching`). Strict CSP: no inline scripts/styles in
`index.html`; React `style` props are fine. Budget: <300 KB first load, <15 requests.

## Tests

Unit (Vitest, node): `focusnav`, `gestures`, `controls`, `geometry`, `protocol`,
`mediaStats`, `display`, `scrollPrefs`. `SessionScreen`, `TypePanel` and `connection` have no
unit tests; they are covered by the e2e harness (`tools/e2e-harness/browser/drive.mjs`).
