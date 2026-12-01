# Task: the phone's screen off (or dark) during a phone session, without ending it

Status: **prototype built 2026-12-01** (branch `phone-video-latency`): Shizuku capture without the prompt and the panel off during sessions; see architecture/phone-mode.md, "Capture with Shizuku". Not yet tried on the S25.

## The problem

During a phone session the companion keeps the S25's screen on (`InputService.keepScreenOn`, a
1×1 `FLAG_KEEP_SCREEN_ON` accessibility overlay), which drains the battery fast. Turning the
screen off isn't an option today: the phone locks, Android stops the MediaProjection when the
keyguard shows (Android 15 QPR1+, with a PIN set), and the user has to unlock and tap the
screen-capture consent again. What the user wants is what "screen blacker" apps did: a button
that blacks out the panel while the phone stays awake and unlocked, so the glasses keep their
video and control.

## The catch to solve first

MediaProjection records what the display composes, so a plain black overlay on the phone would
also black out the glasses' video. Whatever we do must make the **panel** dark, not the
**composited picture**.

## Options to investigate (roughly most to least promising)

1. **Panel power off, composition on (what scrcpy's `--turn-screen-off` does).**
   `SurfaceControl.setDisplayPowerMode(token, POWER_MODE_OFF)` turns the physical panel off while
   SurfaceFlinger keeps composing for virtual displays (our capture). scrcpy runs as the shell
   user; check whether an app can do it. The companion already reaches hidden APIs
   (`HiddenApiBypass`, `DisplayOverride.kt`) with `WRITE_SECURE_SETTINGS` granted over adb, but
   this call likely needs `ACCESS_SURFACE_FLINGER` / shell uid. Check on Android 16 (One UI 8):
   the hidden `SurfaceControl` display-token APIs moved (`DisplayControl` since Android 14).
   Also check that the phone doesn't treat "panel off" as "screen off" and lock.
2. **Overlay excluded from the capture.** A full-screen black `TYPE_ACCESSIBILITY_OVERLAY`, if
   it can be kept out of the MediaProjection picture. There's no public "exclude from capture"
   flag for apps (the PC side uses `WDA_EXCLUDEFROMCAPTURE`; Android has nothing like it for
   third parties). `FLAG_SECURE` on the overlay blacks it out *in the capture* too, which would
   black out the video, so it doesn't help. Worth a quick test of how Samsung handles both.
3. **Capture something other than the panel.** Run apps on a virtual display we own (the glasses
   see that display, the phone's panel can then go off). Launching other apps onto our own
   display is restricted for third-party apps; Samsung DeX / "Multi Control" may offer a route.
   Big change: input injection and window following would target that display.
4. **Lowest brightness + OLED black.** Brightness to minimum (`WRITE_SETTINGS`) while live and
   back afterwards. Doesn't black out the picture, but costs little on an OLED panel. Cheap
   fallback, and easy to measure.
5. **Don't lock when the screen goes off.** Smart Lock "trusted device" (the glasses or Neural
   Band over Bluetooth) keeps the phone unlocked, but the keyguard still shows on screen-off and
   MediaProjection may still stop. Needs a test on the S25.

## First look (2026-12-01): recommendation

- **"Screen blocker" apps won't do.** They draw a black overlay (the glasses would see black: the
  capture records overlays) or lock the phone (device admin `lockNow`, which stops the capture).
- **The route that does both jobs is shell privileges through Shizuku**, the way scrcpy works.
  Shizuku is an app that runs a small service with adb (shell) rights, started on the phone
  itself through Wireless debugging (no PC), once per reboot; apps that ask get those rights.
  With them the companion could:
  1. turn the **panel** off as scrcpy's `--turn-screen-off` does (display power mode off): the
     phone stays awake and unlocked, the picture keeps flowing to the glasses, the power button
     brings the panel back;
  2. capture the screen **without MediaProjection**, as scrcpy does (a mirror of the display
     made through hidden display APIs, allowed for shell): no consent prompt per session at all.
  Both need a prototype on the S25 (One UI 8, Android 16): the hidden APIs moved in Android 14
  (`DisplayControl`), and Samsung may react to the panel being off. Keep MediaProjection as the
  path for phones without Shizuku.
- **Cheaper, prompts only:** keep the capture alive between glasses sessions (the 10-minute pause
  already does it within a session), so a new session reuses it while the phone stays unlocked.
- **Cheaper, battery only:** minimum brightness while live (option 4 above).

## Measure, don't guess

Compare the battery drain over 30 minutes for: screen on (today), minimum brightness, and the
winning option. `adb shell dumpsys batterystats` or the drop in percent per 10 min. Capture,
encoding and Wi-Fi Direct cost something whatever the screen does, so check the screen is the
big part before building anything complex.

## Where things are

- `InputService.keepScreenOn` (the overlay that keeps the screen on), `ScreenSession` (calls it
  on CONNECTED), `DisplayOverride.kt` (hidden-API pattern, the adb grant).
- `architecture/phone-mode.md`, "Research notes" (capture stops on lock) and P5 ("keep the
  screen on while live, lock handling").
- Phone facts: `CLAUDE.local.md` (S25, adb over Wi-Fi); `memory/phone-adb-input-care.md`.
