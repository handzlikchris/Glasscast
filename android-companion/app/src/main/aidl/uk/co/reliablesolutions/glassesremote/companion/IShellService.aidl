package uk.co.reliablesolutions.glassesremote.companion;

import android.view.Surface;

// The companion's code that Shizuku runs with shell rights (ShellService.kt). Errors come back as
// a short message (null = done), so the app can show and log why.
interface IShellService {
    // Mirrors the phone's screen into [surface] at width x height: the capture, without
    // MediaProjection and its consent prompt.
    String mirror(in Surface surface, int width, int height) = 1;
    void stopMirror() = 2;
    // The phone's panel off (the phone stays awake and unlocked) or back on.
    String setPanel(boolean on) = 3;
    // Shizuku's own transaction code for ending a user service.
    void destroy() = 16777114;
}
