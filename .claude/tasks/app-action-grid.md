# Task: an action grid per app (phone mode)

Status (2026-12-02): **built on branch `app-action-grid`, deployed to the relay (build `8b42dac`),
tried on the glasses: the user likes it.** Not merged into `main`. How it works and what was
decided: `architecture/app-profiles.md`, "The action grid" (always 3x3, focus in the centre, Back
opens it, up off the top reaches the bar). Where the text below differs, that doc is right.

**Left to do:** Claude's grid (`client-web/src/apps/claude.ts`) has only its centre, Mic / Send.
The user also wants:

- **up: the artifact.** Open the artifact view; when one is open, close it (`closeArtifact` exists).
- **down: to the end of the chat.**

Both need UI dumps of Claude on the phone for the controls' labels: a chat with an artifact,
scrolled up a little (ask the user to open it; "Debugging a profile on the device" in the same doc).
Not wanted in the grid: the message box / Type.

The original brief follows.

## The idea (user's words, condensed)

Today an app profile maps gestures to actions (Claude: down twice → message box, a pinch held
1 s → microphone, swipe left in an artifact → Close). Gestures are hard to remember. Instead,
each profile can define a **grid of actions**, shown in the middle of the screen, under the
existing top bar:

- **Middle-finger pinch (Back)** opens it, with focus **in the middle of the grid**.
- **Swipes move** the focus up / down / left / right, **a pinch presses** the focused action.
- **Size follows the number of actions**, laid out for easy thumb moves (ergonomics first):
  1 action → 1 cell; 2-4 → 2×2; 5-9 → 3×3. Start focus in the middle (3×3: the centre cell;
  2×2: decide, e.g. top-left or the first action, and say so in the ? panel).
- **Each cell is text, or an icon with text**, as the profile defines. App actions only in the
  grid for now; the global ones (Apps, Back, Home, Notif, Type, ↕, ✦, Screen, ?, End) stay on the
  top bar. Don't mix the two yet.
- **First app: Claude.** The microphone (start; while listening: send dictation), Send, and
  whatever else is useful (the message box → Type, +, the model picker, close an artifact).
- The point is to try it and see whether apps are easier to work this way than with per-app
  gestures. Keep the gestures until the grid has proven itself.

## Things to decide (ask the user)

- **Back's meaning.** Today Back from the view opens the bar with **Apps** focused, and
  CLAUDE.md says "Back is never a profile's". With a grid, Back from the view would open the grid
  (when the app has one) instead. Then: does up from the grid's top row reach the bar? Does Back
  again (from the grid) go back to the view, or to the bar? Apps without a grid keep today's Back.
- **2×2 start cell**, and what happens with 3 actions in a 2×2 (an empty cell, or the last
  spanning two).
- **Where the grid sits:** over the video in the middle (dimmed video behind), or does it hide
  the view? The display is additive (black is transparent): bright-on-dark cells.
- **Icons:** the glasses' font may lack some symbols; check on the device (as with ♪ and ✦).

## Where it fits in the code

- Profile type: `client-web/src/apps/profile.ts` (`AppProfile`: add e.g.
  `grid?: readonly { label: string; icon?: string; action: ProfileAction }[]`); Claude in
  `apps/claude.ts` (its `controls` and `names` already find the microphone, send dictation, send,
  the box, +, the model picker, Close).
- Actions run through the existing `runProfileAction` in `PhoneScreen.tsx` (`press` a named
  control: the glasses ask the phone for `controls{}`, then tap it). No new phone protocol needed.
- Focus model: `focusnav.ts` (pure, tested): a third place besides the view and the bar.
  Grid navigation (index ↔ row/column, start cell, moves at the edges) belongs in a pure module
  with tests.
- Swipes: `swipes.ts` is the only place swipes are mapped; in the grid, single swipes move at
  once (like the bar), no doubles.
- **Keep the ? panel current** (`shortcuts.ts`, `shortcuts.test.ts`) and update
  `architecture/app-profiles.md` and `glasses-client.md` in the same piece of work.

## Verify

Client tests and typecheck, `npm run build`; deploy the relay (it serves the page) and test on
the glasses: opening the grid, moving, pressing the microphone in Claude, and that Back still
works as decided for apps without a grid.
