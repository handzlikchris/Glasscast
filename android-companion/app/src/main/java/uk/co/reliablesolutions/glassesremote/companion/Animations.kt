package uk.co.reliablesolutions.glassesremote.companion

import android.content.Context
import android.provider.Settings
import android.util.Log

/**
 * The phone's animations off while a session is live (window, transition and animator scales, as
 * in Developer options), and back to what they were when it ends (user's choice, 2026-12-01). An app
 * opening or closing is about 0.3 s of the whole screen moving: you wait for it, and every frame of
 * it is a big one for the video. Off, the next screen comes in one frame.
 *
 * Needs WRITE_SECURE_SETTINGS (granted over adb, as for [DisplayOverride]); without it nothing
 * changes. The phone's own values are saved before the first change, so a companion that died
 * mid-session puts them back the next time its service starts ([restore] there).
 */
object Animations {
    private const val TAG = "Animations"
    private const val PREFS = "animations"
    /** Saved for a setting that had no value (the phone's default). */
    private const val UNSET = "\u0000unset"
    private val KEYS = listOf(
        Settings.Global.WINDOW_ANIMATION_SCALE,
        Settings.Global.TRANSITION_ANIMATION_SCALE,
        Settings.Global.ANIMATOR_DURATION_SCALE,
    )

    /** Turns them off; false if the permission isn't there. */
    fun off(context: Context): Boolean {
        if (!DisplayOverride.allowed(context)) return false
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val resolver = context.contentResolver
        return try {
            // Only the phone's own values are saved: not ours, if a session's are still in place.
            if (prefs.all.isEmpty()) {
                prefs.edit().apply {
                    KEYS.forEach { putString(it, Settings.Global.getString(resolver, it) ?: UNSET) }
                }.commit()
            }
            KEYS.forEach { Settings.Global.putString(resolver, it, "0") }
            true
        } catch (e: SecurityException) {
            Log.w(TAG, "can't turn the animations off: ${e.message}")
            false
        }
    }

    /** Puts back what [off] saved, if anything. */
    fun restore(context: Context) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val saved = prefs.all
        if (saved.isEmpty()) return
        try {
            KEYS.forEach { key ->
                val value = saved[key] as? String ?: return@forEach
                Settings.Global.putString(context.contentResolver, key, if (value == UNSET) null else value)
            }
            prefs.edit().clear().commit()
        } catch (e: SecurityException) {
            Log.w(TAG, "can't restore the animations: ${e.message}")
        }
    }
}
