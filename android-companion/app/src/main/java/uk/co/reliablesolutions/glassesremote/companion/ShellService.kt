package uk.co.reliablesolutions.glassesremote.companion

import android.graphics.Rect
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.os.IBinder
import android.view.Display
import android.view.Surface
import org.lsposed.hiddenapibypass.HiddenApiBypass
import java.lang.reflect.InvocationTargetException
import kotlin.system.exitProcess

/**
 * The companion's code that Shizuku runs in a process of its own with shell rights (uid 2000, as
 * adb has), the way scrcpy's server runs. Two things an app can't do: mirror the screen without
 * MediaProjection (so no consent prompt per session), and turn the panel off while the phone
 * stays awake and unlocked (scrcpy's --turn-screen-off), so the glasses keep seeing it.
 *
 * Hidden APIs throughout (the same calls scrcpy makes); each has a fallback for older Android, and
 * failures come back as a message rather than an exception across the binder.
 */
class ShellService : IShellService.Stub() {
    private var mirror: VirtualDisplay? = null
    /** The SurfaceControl display of the older mirror path, when that was used. */
    private var legacyDisplay: IBinder? = null

    init {
        runCatching { HiddenApiBypass.addHiddenApiExemptions("") }
    }

    override fun mirror(surface: Surface, width: Int, height: Int): String? {
        stopMirror()
        return try {
            // Android 14+: DisplayManager's hidden static mirror (what scrcpy uses).
            val create = DisplayManager::class.java.getMethod(
                "createVirtualDisplay", String::class.java, Int::class.javaPrimitiveType, Int::class.javaPrimitiveType,
                Int::class.javaPrimitiveType, Surface::class.java,
            )
            mirror = create.invoke(null, "glasscast", width, height, Display.DEFAULT_DISPLAY, surface) as VirtualDisplay
            null
        } catch (e: Throwable) {
            val first = describe(e)
            try {
                legacyMirror(surface, width, height)
                null
            } catch (e2: Throwable) {
                "mirror failed: $first; fallback: ${describe(e2)}"
            }
        }
    }

    /** SurfaceControl's display mirroring layer stack 0 (scrcpy's path before Android 14). */
    private fun legacyMirror(surface: Surface, width: Int, height: Int) {
        val sc = Class.forName("android.view.SurfaceControl")
        val token = sc.getMethod("createDisplay", String::class.java, Boolean::class.javaPrimitiveType)
            .invoke(null, "glasscast", false) as IBinder
        sc.getMethod("openTransaction").invoke(null)
        try {
            sc.getMethod("setDisplaySurface", IBinder::class.java, Surface::class.java).invoke(null, token, surface)
            sc.getMethod("setDisplayProjection", IBinder::class.java, Int::class.javaPrimitiveType, Rect::class.java, Rect::class.java)
                .invoke(null, token, 0, Rect(0, 0, width, height), Rect(0, 0, width, height))
            sc.getMethod("setDisplayLayerStack", IBinder::class.java, Int::class.javaPrimitiveType).invoke(null, token, 0)
        } finally {
            sc.getMethod("closeTransaction").invoke(null)
        }
        legacyDisplay = token
    }

    override fun stopMirror() {
        mirror?.release()
        mirror = null
        legacyDisplay?.let { token ->
            runCatching { Class.forName("android.view.SurfaceControl").getMethod("destroyDisplay", IBinder::class.java).invoke(null, token) }
        }
        legacyDisplay = null
    }

    override fun setPanel(on: Boolean): String? {
        // Android 15+: DisplayManager's requestDisplayPower (what scrcpy uses there).
        val first = try {
            val global = Class.forName("android.hardware.display.DisplayManagerGlobal").getMethod("getInstance").invoke(null)!!
            val dm = global.javaClass.getDeclaredField("mDm").apply { isAccessible = true }.get(global)!!
            val ok = dm.javaClass.getMethod("requestDisplayPower", Int::class.javaPrimitiveType, Boolean::class.javaPrimitiveType)
                .invoke(dm, Display.DEFAULT_DISPLAY, on) as Boolean
            return if (ok) null else "the display manager refused"
        } catch (e: Throwable) {
            describe(e)
        }
        // Older: SurfaceControl's power mode on each physical display (Android 13 and before).
        return try {
            val sc = Class.forName("android.view.SurfaceControl")
            val ids = sc.getMethod("getPhysicalDisplayIds").invoke(null) as LongArray
            val mode = if (on) POWER_MODE_NORMAL else POWER_MODE_OFF
            for (id in ids) {
                val token = sc.getMethod("getPhysicalDisplayToken", Long::class.javaPrimitiveType).invoke(null, id) as IBinder?
                sc.getMethod("setDisplayPowerMode", IBinder::class.java, Int::class.javaPrimitiveType).invoke(null, token, mode)
            }
            null
        } catch (e: Throwable) {
            "panel switch failed: $first; fallback: ${describe(e)}"
        }
    }

    override fun destroy() {
        stopMirror()
        // Never leave the phone with its panel off.
        setPanel(true)
        exitProcess(0)
    }

    private fun describe(e: Throwable): String {
        val cause = (e as? InvocationTargetException)?.targetException ?: e
        return "${cause.javaClass.simpleName}: ${cause.message}".take(200)
    }

    companion object {
        private const val POWER_MODE_OFF = 0
        private const val POWER_MODE_NORMAL = 2
    }
}
