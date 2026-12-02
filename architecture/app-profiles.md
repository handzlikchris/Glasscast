# App profiles: gestures made for one phone app

Status (2026-10-05): **built, not yet tried on the glasses** (branch `app-controls`). Apps:
**Chrome** (`com.android.chrome`) and **Claude** (`com.anthropic.claude`), and Walk for any app.
Both maps come from the user's description. Claude's buttons were checked against its UI tree on
the S25 the same day (below), and so was Chrome's web tree. Unit-tested on both sides; the walk
over a live page, the scrolling and the highlight are still to see on the device.

A phone session uses the same gestures in every app ([glasses-client.md](glasses-client.md),
"Swipes" and "Pinches"). That's fine for scrolling and tapping, but slow for an app you use all
the time: in Claude, reaching the message box, + or the microphone means pinch-dragging the
cursor to each one; in Chrome, reaching the next link does too. An **app profile** gives one app
its own gestures and behaviours on top of the generic ones, as many as the app needs:

- **Claude:** down twice puts the cursor on the message box; from there down goes to +, and
  right on to the model picker and the microphone. A pinch presses whatever is highlighted.
- **Chrome:** up and down still scroll. Down twice hops to the next link or button, up twice to
  the previous one, right and left twice to the next and previous heading. A pinch presses it.

Phone sessions only. A PC session has its own app shortcuts (1, 2, …) and nothing here
changes them.

## The rules

These decide what an app may change and what stays the same everywhere. The ? panel and the
tests follow them.

1. **Back belongs to the glasses app, never to a phone app.** Back (middle-finger pinch) from the
   view or a highlight brings up the bar **with Apps focused**, so Back then a pinch opens the
   phone's app overview from anywhere. In the app overview Back leaves it, as today. Back on the
   bar returns to the view. No
   app can take Back over, which is how you always get out of an app's profile. Since
   2026-12-02 Back opens the **action grid** (below) in every app; up off its top reaches the bar.
   An app without actions of its own has Apps in the grid's centre, so Back then a pinch is still the
   app overview there. Until the phone is connected, Back brings up the bar.
2. **The bar, the Type panel and the app overview are the same in every app.** Once the bar is
   up, every gesture does what it does in any other app.
3. **On the view, the app's gestures come first and the rest stay generic.** A profile lists the
   swipes it takes over. Anything it doesn't list does what it does in any other app: Claude
   takes down twice, so right twice is still Type there. Chrome takes all four doubles, so in
   Chrome Type is a text field's pinch (rule 4) or the bar's Type button. The app overview is
   Back then a pinch everywhere (rule 1): no swipe opens it since 2026-11-12.
4. **Pinches don't change.** A pinch taps at the cursor, two make a double tap, and
   tap-and-a-half holds a finger down, in every app. A profile only decides where the cursor is.
   A highlighted **text field** opens Type after its tap, in every profile. Two pinches a profile
   may take (2026-11-12): the **long hold**, a single pinch kept still for 1 s (3 s at first: too
   long), which does nothing generic; after 0.4 s the status bar says what's coming, moving the
   pinch cancels it, and another within 2 s is ignored. And the **double hold**, pinch then pinch
   and hold still, which generically holds a finger down; moving after the second pinch still
   drags. Claude: the long hold starts the microphone, or sends what was said while it listens.
5. **Only the app in front counts.** The phone tells the glasses which app the view follows. When
   that app changes, its profile stops, and anything highlighted is dropped.
6. **You can turn an app's profile off, and the glasses remember it for that app.** Profiles are
   on by default. An app update can move or rename what a profile looks for, so **✦** on the bar
   turns the profile off for the app in front. With it off, the app gets the generic gestures.
   (User's request, 2026-10-05.) An app without a profile of its own can have **Walk** instead
   (below): off by default, ✦ turns it on for that app.

## The action grid

Gestures are hard to remember, so a profile can also list its actions in a **grid** (user's
idea, 2026-12-01; `apps/grid.ts`). To try whether apps are easier to work this way; the
gestures stay until the grid has proven itself.

- **Back** from the view (or a highlight) opens it, in every app (since 2026-12-02; first only where
  a profile had one). Without a profile's actions the centre is **Apps**. It's
  **always 3×3** (user's choice: one layout to learn), in the middle under the bar, over the
  phone's video dimmed so the app's state still shows (bright-on-dark cells; an empty cell is
  black, so it isn't there on the additive display).
- **No jump when it opens** (2026-12-02): the glasses reset focus right after a Back. The outline is
  drawn on the grid's own current cell (`.current`), only that cell can take focus (the bar is
  `inert`), and focus that still lands elsewhere is put back in the same event (`focusHold.ts`).
- **Focus starts in the centre.** Swipes move to the next action that way (empty cells are
  skipped); **up with nothing above reaches the bar** (Apps focused), and down from a bar reached
  that way comes back to the grid. Other swipes with nothing that way do nothing.
- **A pinch presses** the focused cell: back to the view, and the action runs there as a profile
  gesture's does (`ProfileAction`: press or highlight a named control, or walk).
- **Back** in the grid returns to the view.
- **Where actions go:** the main one in the centre (no swipe), the next four at the sides (one
  swipe), the rest in the corners (two). A profile names each cell (`centre`, `up`, `right`,
  `down`, `left`, `upLeft`, …), so a cell can sit where it means something (Claude's "to the end"
  at the bottom).
- **Each cell** is a short label, with an optional symbol over it. The glasses' font may lack
  some symbols: check each on the device.
- **The bottom left is the same in every app** (user's request, 2026-12-02): the phone's **Back**
  (`←`), or **Hide keyboard** (`↓`) while the phone's keyboard is up, as on Android's own navigation
  bar. The companion says which in `screen`'s `keyboard`, and presses Back for `hideKeyboard` only if
  the keyboard is still there. No profile may use that cell (tested). The other global ones (Home,
  Notif, Type, ↕, ✦, Screen, ?, End) stay on the bar.
- **A swipe with nothing straight that way** goes to the nearest cell that way in another row or
  column, so a lone corner is one swipe from the centre (down or left for the bottom left).
- An app switch (or ✦) while the grid is up: the new app's grid, from its centre.
- The ? panel lists the grid under the app's name: Back, then each cell from the centre out.

## Seeing and switching a profile: the status bar and ✦

- **The status bar shows when a profile is at work.** The app's name there (today
  `Claude 1080×1080`) gets a mark in front of it: `✦Claude 1080×1080` while a profile is on (the
  app's own, or Walk), `✧Claude` (hollow) while the app's own profile is off, and nothing for an
  app without a profile of its own and Walk off. One character, so the status bar stays one
  line; the yellow input readout already takes most of the room.
- **✦ on the bar** switches the profile of the app in front: its own one, or Walk for any other
  app. It's highlighted while a profile is on and plain while it's off, as ♪ is in a PC session.
  The status bar says which way it went ("Chrome profile off: generic gestures", "Walk on in
  Settings: down twice for the next item").
- The setting is kept per app in localStorage (`glasses.appProfiles`: package → on/off), like
  the ↕ scroll strength. Only a choice that differs from the default is stored (own profiles
  start on, Walk starts off). Pair again doesn't clear it.
- With an app's profile off, the ? panel shows the generic rows under a line saying "Claude
  profile off (✦ turns it on)". That way it's clear why down twice is Back again.
- When a profile can't find what it was asked for, the status bar says so and suggests the
  switch ("Claude: no message box found (app updated?) · ✦ on the bar turns Claude's profile
  off"). The highlight doesn't start, and nothing is tapped.
- The bar label is one character with no space (`✦`), as CLAUDE.md asks for bar labels. A wider
  label could push the bar onto two lines.

## What a profile is made of

Claude and Chrome look different but are built from the same parts. The shared ones live once,
in `client-web/src/apps/`; a profile only fills them in.

| Part | What it is | Claude | Chrome |
| --- | --- | --- | --- |
| **Shortcuts** | the view gestures it takes over (rule 3) | down twice → the message box | down/up twice → next/previous item; right/left twice → next/previous heading |
| **The highlight** | a box round one thing on the phone's screen, with the cursor on it and its name in the status bar; a pinch presses it (rule 4) | shared | shared |
| **How the highlight moves** | **by a map** between named buttons the glasses find in the phone's `controls` list, or **by walking** the page in reading order, which the phone does | by a map | by walking |
| **Swipes while highlighted** | `map`: single swipes step through the map at once (no doubles) · `view`: swipes act as on the view (singles scroll and drop the highlight, doubles hop again) | `map` | `view` |
| **After the tap** | a text field opens Type; a profile may add more later | shared | shared |
| **Notes** | extra rows for the ? panel | yes | yes |

A profile may use both ways of moving: Chrome could later take a map for its own toolbar
(address bar, tabs) beside walking the page.

### Walking the page (Chrome)

A web page already says what its parts are: links, buttons, form fields, headings, landmarks and
articles, from its HTML and ARIA roles. Chrome turns that into Android's accessibility tree (each
web node's role in its extras, `AccessibilityNodeInfo.chromeRole`; headings marked as such), the
tree TalkBack's "Links" and "Headings" reading modes step through. The companion steps through it
**by kind, in reading order** (tree order is the page's order), scrolls the one it lands on into
view (`ACTION_SHOW_ON_SCREEN`), waits for the page to stop moving, and reports where it ended up.
So it doesn't need to understand Reddit or any other site. A well-built site (real links and
headings) works best; a site that makes buttons out of plain `div`s may hide some of them.

- **Units** (a fixed list, `WalkUnit`): `item` (anything you can press: links, buttons, fields),
  `link`, `heading`, `field`, `article` (a post or story), `landmark` (header, navigation, main,
  search, …).
- **The same walk for native apps.** Built as the companion's own walk over the tree (`ScreenControls`)
  rather than Chrome's `ACTION_NEXT_HTML_ELEMENT`, so Walk works in any app and the units mean the
  same everywhere; a native list only holds the rows laid out, so there a walk ends at the last one
  on screen until you scroll.
- **Where a walk starts:** from the highlighted thing if it's still on screen; otherwise (nothing
  highlighted yet, or you scrolled it away) from the top of the screen going down, the bottom
  going up. So scroll, then down twice, and you get the first item where you're reading, not
  one back where you were.
- **The end of the page:** the phone answers "none" and the status bar says so ("no more links
  below"); the highlight stays where it was.
- **Chrome gives us the whole page (checked 2026-10-05).** With our service on, a UI dump of a
  Reddit post in Chrome on the S25 held the full web tree: 634 nodes, 145 of them clickable,
  with their labels ("Upvote", "3 Go to comments", "Share", "Open menu"), **including the parts
  below the screen** (their boxes squashed flat at the bottom edge). So the walk can reach
  things off screen; a box that's flat isn't on screen yet, and the phone waits for Chrome to
  scroll it in before answering.
- **Still to check on the device:** that Chrome scrolls a node in for `ACTION_SHOW_ON_SCREEN`,
  and how long a walk over a big page takes (a Reddit page is ~650 nodes, read over binder). If
  it's slow, Chrome's own `ACTION_NEXT_HTML_ELEMENT` is the faster route for web content; the
  protocol and the profile stay the same either way.

## The app overview stays separate

The app overview (Apps on the bar: `pickingApps`, `appsRow` and the
`overviewApps` message) works much like a highlight, but it isn't an app's profile: it's opened
rather than followed, it's the same in every app, it swipes the phone's cards rather than
stepping between buttons, and ✦ must never switch it off. Folding it into the profile structure
would bend the structure to fit, so it stays as it is, beside profiles (user's decision,
2026-10-05). Rule 2 keeps it the same in every app.

## Walk: the built-in profile for any app

An app without a profile of its own can have **Walk**: down twice and up twice step to the next
and previous thing you can press (`walk item`), in reading order; up and down still scroll, and
a pinch presses the highlighted thing. It changes nothing else: right twice stays Type and left
twice the app overview.

- **Off by default, on per app with ✦** (rule 6): it takes down twice, which is the phone's Back
  in every app without a profile.
- The phone walks a native app's tree itself, in reading order (top to bottom, left to right,
  as `controls` lists it), and uses Chrome's element walk for web content.
- **Chrome is Walk plus headings:** its profile extends Walk with right/left twice for headings.
  Profiles compose this way: a profile can start from another and change a few gestures.

## States of the view

Today the view has two states: the free cursor and the app overview. App profiles add a third:

```
            Back (anywhere)                      pinch on Apps (focused)
  view ───────────────────────► bar ─────────────────────────────► app overview
  (free cursor)  ◄── Back / up/down ──┘                                  │
     │   ▲                                                              │ pinch picks
     │   │ pinch-drag, a swipe with nowhere to go (map),                ▼
     │   │ a scroll (view), the app changes                      view (free cursor)
     ▼   │
  highlight  (a profile's shortcut: down twice in Claude or Chrome)
     swipes: the map (Claude) or as on the view (Chrome: scroll, or hop again)
     pinch:  taps it (a text field then opens Type)
```

- **Free cursor:** as today. Pinch-drag moves the cursor, swipes scroll and page, and the app's
  shortcuts (rule 3) apply.
- **Highlight:** the cursor jumps to one thing and a box is drawn round it; the status bar names
  it and what comes next ("Claude · message box: pinch to type · down: +", "Chrome · link
  'Comments': pinch opens · down twice: next"). With a `map`, swipes step through it at once and
  one the map doesn't list leaves the highlight. With `view`, a scroll leaves it and a double
  hops again. Pinch-drag always leaves it. The screen keeps moving underneath (a reply streams
  in, a page loads), so each step asks the phone again: a map step for its controls, a walk
  for the next thing. A pinch presses at once (no wait for a double tap) and ends the
  highlight: what it pressed usually changes the screen.
- **App overview:** unchanged and separate from profiles (see "The app overview stays
  separate").

## How it's built

The two ends split the job:

- **The phone reports and walks; it knows no app.** On request, the companion lists what you can
  tap in the window the view follows (`controls`), or steps through the page by kind (`walk`).
  Either way it answers with boxes and labels, as it does for the overview's row of apps today.
- **The glasses know the apps.** Each supported app has one file in `client-web/src/apps/`: its
  shortcuts, how it finds its buttons, its map, notes for the ? panel. Plain TypeScript, tested
  against snapshots taken from the real app.

Why the app knowledge lives on the glasses and not in the companion:

- Apps change their screens with updates. A fix on the glasses goes out as a web deploy (the
  relay, or `npm run build` on the PC), and the user just presses Restart. A fix in the companion
  means building and installing a new APK on every phone.
- The gestures, the highlight and the ? panel are all on the glasses already, so the app's
  map sits beside them in one file and one test.
- The companion stays general: `controls` and `walk` work for any app (see "Later").

### Phone ⇄ glasses: additions to the DataChannel protocol

Kept in sync in `phoneProtocol.ts` ⇄ `InputProtocol.kt` (glasses → phone) and the glasses'
parser (phone → glasses), as strict as the rest. One item shape is shared: `{x, y, w, h, kind,
label, id}`, the box in 0..1 of the frame the glasses see (clipped to it), `kind` one of
`button`, `link`, `field`, `heading`, `toggle` or `text`; `id` the entry name of the view's
resource id (`input_field` from `com.anthropic.claude:id/input_field`; ≤ 40 characters, or
empty: Jetpack Compose apps such as Claude have none). `label` (≤ 40 characters):

- for a button or link, its content description, else its text, else those of the nodes
  inside it (in order, joined with a space). Compose puts the label on the icon inside the
  clickable node: Claude's + is a clickable node with no label holding an icon described "Add
  context", and its model picker holds the texts "Opus 5.5" and "High";
- for a text field, only its hint; never its text or the nodes inside it, which are what you
  typed (or Compose's placeholder, which becomes your text once you type).

| Message | Direction | Content |
| --- | --- | --- |
| `screen{…, pkg?}` | phone → glasses | New field: the package of the app the view follows (`com.anthropic.claude`; ≤ 100 chars, letters, digits, `_` and `.`). `app` stays the display name for the status bar. Profiles are keyed by package because display names change with the language and with Samsung's renaming. |
| `controls{}` | glasses → phone | Where are the tappable things in the window the view follows? |
| `controls{pkg, items}` | phone → glasses | Up to 64 items: visible nodes that are clickable or editable, at most 20 levels deep. `pkg` lets the glasses drop an answer that arrives after the app changed. |
| `walk{dir, unit}` | glasses → phone | Step to the `next` or `previous` thing of that `unit` (`item`, `link`, `heading`, `field`, `article`, `landmark`) in the window the view follows, from where the last walk ended (see "Where a walk starts"). |
| `walked{pkg, item?}` | phone → glasses | Where it landed, once the page has stopped scrolling; no `item` at the end of the page. |

What the phone **never** sends:

- **What you typed.** A text field's own text isn't sent, only its hint ("Reply to Claude").
  Password fields are left out altogether, and a walk skips them.
- **Anything outside the followed app's window**: no status bar, notifications, keyboard or
  other apps.

The labels are words visible on the phone's screen, which the glasses already show in the video.
Even so they're treated like typed text: never logged on either side (log the count of items),
never stored.

### On the glasses

```
client-web/src/apps/
  profile.ts       AppProfile, ControlMatcher, ProfileAction, extend(); nothing app-specific
  match.ts         finds a profile's named buttons in a `controls` list (pure, tested)
  highlight.ts     the highlight's rules: a map's moves, a field opens Type, the status words (pure)
  walk.ts          Walk (built in, for any app, off by default)
  claude.ts        the Claude profile
  chrome.ts        the Chrome profile (extends Walk)
  *.test.ts        against fixtures/<app>-<screen>.json (real lists from the S25, personal text removed)
  index.ts         the registry: package → profile
  prefs.ts         on/off per app (localStorage `glasses.appProfiles`), like scrollPrefs.ts
```

A profile, in outline:

```ts
type ProfileAction =
  | { highlight: string }                          // a named button (found with `controls`)
  | { walk: 'next' | 'previous'; unit: WalkUnit }; // the phone walks the page

interface AppProfile {
  name: string;                         // 'Chrome': the ? panel's heading, the status bar
  packages: readonly string[];          // ['com.android.chrome', 'com.chrome.beta']
  /** View gestures this app takes over (rule 3); the rest stay generic. */
  gestures: Partial<Record<SwipeGesture, ProfileAction>>;
  /** How swipes behave while something is highlighted (see "What a profile is made of"). */
  whileHighlighted: 'map' | 'view';
  /** Named buttons and how to find them in `controls`; tried in order, first match wins. */
  controls?: Record<string, readonly ControlMatcher[]>;
  /** From each named button, where a swipe goes: a list means "the first of these on screen". */
  moves?: Record<string, Partial<Record<Swipe, string | readonly string[]>>>;
  /** The ? panel's rows for this app, besides the gestures, which are derived. */
  notes: readonly ShortcutRow[];
}

// Profiles compose: const chrome = extend(walk, { name: 'Chrome', packages: […], gestures: {…} }).

type ControlMatcher =
  | { id: string }                                    // resource id entry name
  | { label: RegExp }                                 // content description / hint / text
  | { kind: 'field'; pick: 'lowest' | 'highest' }     // by structure
  | { between: [string, string] };                   // the button between two named ones
```

- `swipes.ts` stays the one place swipes are decided: `phoneSwipeAction(gesture, profile?)`
  checks the profile's `gestures` first (rule 3). The reader's `waitFor` comes from the merged
  map: Chrome takes up twice, so in Chrome a single up waits 0.3 s like the other three, and
  apps without such a double don't pay for it.
- `shortcuts.ts`: `shortcutRows('phone', profile?)` returns a heading ("In Chrome") with the
  app's gestures and notes, then the generic rows the app hasn't taken over. The doubles still
  come from `swipes.ts`, so the panel can't drift from what the gestures do. The panel's title
  says which app it's for, so you know these shortcuts belong to that app.
- `PhoneScreen.tsx`: the highlight is a third view state beside the free cursor and
  `pickingApps`, driven by `highlight.ts`, with a box drawn in `overlay.ts` (bright on dark: the
  display is additive). The bar's buttons become **Apps** · Back · Home · Notif · Type · ↕ ·
  ✦ · ? · End (one more than today: check it still fits on one line on the glasses). Apps is the first and focused button
  (rule 1). The glasses reset focus to the first button after a Back anyway, so putting Apps
  first also avoids a fight with `focusPinned`.
- The active profile is the registry's match for `screen.pkg` unless `prefs.ts` says it's off,
  or Walk where `prefs.ts` says it's on. None while the app overview is open. Everything else (`swipes.ts`, `shortcuts.ts`, the highlight) sees only the
  active profile, so "off" and "no profile" behave the same.
- When a profile becomes active, the status bar says so once ("Chrome profile: down twice for
  the next link · ✦ turns it off").

### On the phone

- `ScreenSession.sendScreen` adds `pkg` (it has `followPackage`).
- `ScreenControls.kt` (pure, tested with a fake tree): the list of what you can press on screen,
  labels and kinds, the walkable list for a unit, and where a walk lands. `A11yNode.kt` reads a
  live `AccessibilityNodeInfo` for it; `InputService.appRoot(pkg)` gives the followed window.
- `ScreenSession`: `controls{}` answers at once; `walk{}` remembers the node it ended on (dropped
  when the followed app changes), scrolls an off-screen target in and answers once its box holds
  still (checked every 100 ms, at most 1 s). A newer walk replaces one still waiting. The log
  counts items; labels never go in it.
- `InputCommand.Controls` and `InputCommand.Walk` in `InputProtocol.kt`, with tests.
- The accessibility service's config is unchanged: Chrome already gives it the whole page.

## Claude: the first map

Proposed from the user's description (2026-10-05) and checked the same day against a UI dump of
the app on the S25 (`adb shell uiautomator dump`, read-only; a Claude Code session screen, with
the box saying "Type / for commands"). What the dump showed:

- **No resource ids** (Jetpack Compose), so matchers go by label and position.
- The clickable nodes have no label of their own; the icon inside does (see `label` above).
- From the bottom row up, left to right: the **message box** (the only `EditText`); **+**
  ("Add context"); the **model picker** (no description: the texts "Opus 5.5 · High", which
  change with the model, so it's found by position: the button between + and the microphone);
  the **microphone** ("Start speech input"); **Send** ("Send", there even with the box empty).
  Top: **menu** ("Open menu…", top left) and, in a Code session, "Session menu" (top right).
- The "close" button the user remembered after the microphone is Send on this screen. While
  Claude is answering it may become Stop; to check on the device. Send's matcher never takes
  Stop.
- Labels are the English ones; another phone language needs its own matchers.

| Button | Matcher |
| --- | --- |
| message box | `{ kind: 'field', pick: 'lowest' }` |
| + (attach) | `{ label: /^Add context$/ }` |
| model picker | `{ between: ['attach', 'mic'] }` |
| microphone | `{ label: /^Start speech input$/ }` |
| send | `{ label: /^Send\b/ }` |
| menu | `{ label: /^Open menu/ }` |

| On the view | Does |
| --- | --- |
| up / down | scroll the chat (generic) |
| down twice | highlight the **message box** (instead of the phone's Back, which stays on the bar) |
| up twice | *open question:* highlight the **menu** (☰, top left), pinch opens the chat list. It would make every scroll up in Claude wait 0.3 s |
| right twice | generic: Type |
| **a pinch held still 1 s** | the **microphone** ("Start speech input"): talk; held again while Claude listens: **Send dictation**, what was said goes at once (never Stop dictation or Cancel) |
| **swipe left** (once) | in the **artifact view** (its top bar: Close · Comments · Share · More options), **Close**: back to the chat. Anywhere else in Claude a page sideways, as in any app (2026-11-12) |

UI dumps on the S25 (2026-11-12): while Claude listens the row is **Cancel · Stop dictation ·
Send dictation**; otherwise the microphone says **Start speech input**. At first one long hold
does both, from what's on screen. On the device the second hold kept failing; a double hold for
sending failed the same way ("no microphone found"), which gave it away: the companion's view of
the screen was stale (Android's node cache for a service without content-changed events), still
showing the listening row after dictation ended. The companion now clears that cache before each
read, and the single hold does both again (user's choice, 2026-11-12). While Claude works, the row is + · the box
("Queue a message…") · microphone · **Stop** (no Send, no model picker); + sits left of the box
then, so the box's map also goes left to + and right to the microphone.

| Highlighted | up | down | left | right | pinch |
| --- | --- | --- | --- | --- | --- |
| message box | leave | **+** | | | tap it, then the **Type panel** (composer → Send text → Send) |
| + (attach) | message box | | | model picker | tap (opens Claude's menu) |
| model picker | message box | | + | microphone | tap |
| microphone | message box | | model picker | send | tap |
| send | message box | | microphone | | tap |

**Claude's action grid** (Back from the view; "The action grid" above; user's choices,
2026-12-01):

| Cell | Label | Does |
| --- | --- | --- |
| centre | ● Mic / Send | the long hold's controls: **Send dictation** while Claude listens, else the **microphone** |

Still to add once seen in UI dumps: **up**, the artifact (open the artifact view, or close it
when open), and **down**, to the end of the chat. The message box, + and the model picker stay
off the grid (the user doesn't need them there).

- If a button is missing (a different screen, or Claude swaps one), the map's lists ("the first
  of these on screen") skip to the next one without a second map.
- Once Claude's own menus are open (after + or the model picker), the highlight ends and they
  work like any other screen: scroll, tap. Profiles for menus can come later if they're worth it.

## Chrome: walking the page

Proposed from the user's description (2026-10-05): quick hops to the next thing, while plain
up and down keep scrolling. The page's tree checked the same day (see "Walking the page").

What the Reddit dump says about the hops:

- **`item` is fine-grained.** A Reddit post page has about 145 things to press: the header
  (Open menu, Home, search, Inbox), each post's Upvote / Downvote / comments / Repost / Share,
  ads, and in each comment the author's avatar, name and time as separate links. Down twice
  through all of them is slow, so the bigger hop (right/left twice) matters, and the walk skips
  a clickable that only wraps another one at the same spot (the avatar inside the profile link).
- **Chrome's own toolbar** (at the bottom of the screen on this phone) is native, with resource
  ids: `home_button`, `url_bar`, `tab_switcher_button`, `menu_button`. A map can reach it later
  (the open question below).

| On the view, and while highlighted | Does |
| --- | --- |
| up / down | scroll (generic, after 0.3 s now that up and down both have doubles); drops the highlight |
| down twice / up twice | the **next / previous item**: a link, button or field (`walk item`) |
| right twice / left twice | the **next / previous heading** (`walk heading`): bigger hops, from section to section or post to post |
| left / right | page sideways (generic) |
| pinch | press the highlighted thing; a text field also opens Type |

- Taken over from the generic set: down twice (Back: on the bar), right twice (Type: pinch a
  field, or the bar). Left twice has nothing generic on the phone any more, so in Chrome it only
  adds a 0.3 s wait to a single left.
- **Open question:** whether right and left twice should hop by heading, by article (a Reddit
  post is an `<article>`), or by landmark. Headings are the most common on the web; the unit is
  one word in `chrome.ts`, so it's cheap to try each on the device.
- **Open question:** whether one highlighted thing should also take a map, for Chrome's toolbar
  (the address bar and tabs, by resource id). Not in the first version.
- The same walk should work in other browsers that build their tree from the page the same way
  (Samsung Internet, Edge): their packages can join this profile once checked.

## Adding an app

1. Open the app on the phone and dump its UI tree (`adb shell uiautomator dump /sdcard/ui.xml`,
   `adb pull`). Note the resource ids and labels of the buttons you want.
2. Decide how its highlight moves: a map between named buttons (an app with a fixed layout, like
   Claude), walking (content in reading order, like a web page), or both.
3. Take a `controls` list in a session (or build one from the dump), remove any personal text,
   and save it as `client-web/src/apps/fixtures/<app>-<screen>.json`.
4. Write `client-web/src/apps/<app>.ts`: gestures, `whileHighlighted`, matchers (resource ids
   first, then labels, then structure) and moves if it has a map, notes. Register it in
   `index.ts`.
5. Test it against the fixtures. Every named button must be found, every move must land on a
   mapped button, and the ? panel must show the app's gestures.
6. Add the app's tables to this doc. Check it on the device, and when the app updates, take new
   fixtures.

## Debugging a profile on the device

How Claude's microphone and send hold got fixed (2026-11-12), as a routine, so a profile that
misbehaves on the glasses doesn't take rounds of guessing. The phone is on adb over Wi-Fi
(CLAUDE.local.md says where); all of this is read-only on the phone.

1. **Dump each state the profile acts in**, while the user holds the phone in it ("say
   'listening' while the microphone is on"). Check the app in front first (`adb shell dumpsys
   activity activities | grep -m1 ResumedActivity`) and dump only if it's the app; delete a dump
   of anything else unread. `adb shell uiautomator dump /sdcard/ui.xml`, pull it into the
   scratchpad, remove it from the phone, and list the clickable nodes with their
   `content-desc`, `text` and bounds. Apps change their rows by state (Claude: idle, working,
   listening), so one dump isn't enough. Dumps hold personal text: keep them out of the repo.
2. **Run the companion's own rules over the dump** (clickable or editable, visible, a label from
   inside a button, a wrapper counted once; `ScreenControls`) to know what `controls{}` should
   answer, and compare with the count the companion logs (`ScreenSession: controls: n`, in
   `adb logcat -d -v time ScreenSession:I '*:S'`; one line per profile action).
3. **If the counts differ, switch on the debug log:** `adb shell setprop log.tag.GlasscastControls
   VERBOSE`. Each `controls{}` answer then logs the windows, every item sent and every clickable
   node behind it, labels included. Switch it off afterwards (`... GlasscastControls INFO`): labels
   stay out of the log otherwise.
4. **Ask for the yellow readout** at the moment it fails. The status words say which side is
   wrong: `no <control> found` with the right items in the phone's log means the glasses' matcher
   or an old page; a wrong list in the log means the phone.
5. **After a deploy, make sure the glasses run it:** Restart in the glasses' web app menu, and the
   build label on the first screen must change. An old page looked exactly like a bug (the second
   hold said "no microphone found" while the phone sent "Send dictation").

What it found: the companion's view of the screen was stale. Android keeps a node cache per
accessibility service and refreshes it from the events the service takes; ours takes no
content-changed events, so after Claude's dictation ended it still saw the listening row. The
companion now clears that cache before every read (`InputService.appRoot`, Android 14+).

## Security

Nothing here gives the glasses a new power over the phone. They could already tap anywhere on
the followed app; now they also learn where its buttons are, and can ask the phone to move its
accessibility focus within that app.

- The glasses still never name an app, a package or a URL to the phone. They only read the
  `pkg` the phone reports, tap points from its answers, and ask for walks by a fixed list of
  units.
- Neither `controls` nor `walked` ever carries what was typed in a text field, password fields,
  or anything outside the followed app's window. Labels are never logged or stored on either
  side.
- Everything at run time goes over the session's DataChannel, straight between the phone and the
  glasses: `pkg`, `controls`, `walk`, the taps. The relay (or the PC) only serves the page, and
  the profiles are part of the page's code, so it never sees which app is open or what's on
  screen.
- Both directions are parsed as strictly as the rest of the DataChannel protocol.
- The glasses store one more thing: per app package, a profile switched from its default
  (`glasses.appProfiles`). It holds no secret, but CLAUDE.md's list of what the client stores
  gets this added.

## Tests

- `apps/match.test.ts`: matchers, the order they're tried in, a button that's missing, an answer
  for another package.
- `apps/highlight.test.ts`: a map's moves and letting go, a field's pinch opening Type, the
  status bar's words.
- `apps/claude.test.ts`: every named button found in each fixture, every move lands on a mapped
  button, the gestures merge with the generic ones (what Claude doesn't take stays generic).
- `apps/chrome.test.ts`: all four doubles walk, single up/down still scroll, the generic doubles
  it takes are gone from the ? panel.
- Back can't be mapped: it isn't a swipe, so `AppProfile.gestures` has no key for it (rule 1).
- `apps/grid.test.ts`: the start cell (centre, else the nearest action), moves, empty cells
  skipped, up off the top to the bar, nothing that way otherwise.
- `shortcuts.test.ts` also: an app's grid rows (Back first, then each cell from the centre out).
- `swipes.test.ts`: the merged map and `waitFor` with and without a profile.
- `shortcuts.test.ts`: the heading and the app's rows, with the overridden generic doubles left
  out.
- `apps/index.test.ts`: own profiles on by default and Walk off, a switch remembered per app
  (only what differs from the default), bad stored data read as the defaults, the ✦/✧ mark.
- `swipes.test.ts`, `shortcuts.test.ts`: Walk's gestures with and without a profile.
- `phoneProtocol.test.ts`: the `controls` and `walked` parsers (limits, clamping, bad items),
  `walk`, and `pkg`.
- `InputProtocolTest.kt`: `controls{}`, `walk{}` (units allowlisted).
- `ScreenControlsTest.kt` (a fake tree; Claude's row from the S25 dump): labels from inside a
  button, a field's hint only, password fields left out, flat and hidden nodes, a wrapper counted
  once, the units, where a walk lands.
- On the device: the Claude map and the composer after the message box; in Chrome the hops on a
  few sites (Reddit, a news article, a search results page), scroll then hop, the end of a page;
  the app overview as before (cards, the row of apps, picking); Walk in a native app (Settings);
  Back from a highlight; ✦ off and on again (remembered after a Restart); the bar on one line.

## Plan

Steps 1-5 done on 2026-10-05, each committed on its own on `app-controls`:

1. Both apps checked on the S25 with UI dumps (Claude's buttons; Chrome's whole web tree).
2. Companion: `pkg` in `screen`, `controls{}`, `walk{}` and their answers.
3. Glasses, shared parts: `apps/` (profile, matcher, registry, prefs, Walk, highlight rules);
   `swipes.ts` and `shortcuts.ts` take a profile; `PhoneScreen.tsx` (the highlight and its box,
   the bar with Apps first and focused, ✦, the ✦/✧ mark).
4. Glasses, the profiles: Chrome, then Claude.
5. Docs: this file, [phone-mode.md](phone-mode.md), [glasses-client.md](glasses-client.md),
   CLAUDE.md.
6. **Next: on the device** (the list under "Tests"). Still to see: what Send becomes while
   Claude answers, a Claude chat screen besides a Code session, how long a walk over a big page
   takes, Chrome scrolling a walked node into view, which unit the right/left hops should use,
   and whether the bar still fits on one line. The page is 303 KB (95 KB gzipped), a little
   over Meta's 300 KB guidance. Then ask the user before deploying the relay.

## Later

- Profiles for screens inside an app (Claude's chat list, its menus), chosen by which
  buttons are on screen; per-site tweaks in Chrome (a site that hops better by article).
