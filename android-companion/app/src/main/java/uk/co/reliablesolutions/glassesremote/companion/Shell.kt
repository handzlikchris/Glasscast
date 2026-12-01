package uk.co.reliablesolutions.glassesremote.companion

import android.content.ComponentName
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.os.IBinder
import android.util.Log
import rikka.shizuku.Shizuku

/**
 * Shizuku, when it's on the phone and running: the companion's [ShellService] in a process with
 * shell rights. With it a session needs no screen-capture prompt and the phone's panel goes off
 * while the glasses watch; without it everything works as before (MediaProjection, consent).
 *
 * Shizuku is started by the user (Wireless debugging or adb) and lasts until the phone restarts;
 * Glasscast must be allowed in it once ([requestPermission], from the setup screen). Callbacks
 * come on the main thread.
 */
object Shell {
    private const val TAG = "Shell"
    private const val PERMISSION_REQUEST = 7

    /** The connected service, ready for a session; null without Shizuku. */
    @Volatile
    var service: IShellService? = null
        private set

    private val watchers = mutableListOf<() -> Unit>()
    private var started = false

    private val args = Shizuku.UserServiceArgs(ComponentName(BuildConfig.APPLICATION_ID, ShellService::class.java.name))
        .daemon(false)
        .processNameSuffix("shell")
        .debuggable(BuildConfig.DEBUG)
        .version(BuildConfig.VERSION_CODE)

    private val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, binder: IBinder?) {
            if (binder == null || !binder.pingBinder()) return
            service = IShellService.Stub.asInterface(binder)
            Log.i(TAG, "shell service connected")
            changed()
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            service = null
            Log.i(TAG, "shell service disconnected")
            changed()
        }
    }

    /** Shizuku's service is running on the phone. */
    val running: Boolean get() = runCatching { Shizuku.pingBinder() && !Shizuku.isPreV11() }.getOrDefault(false)

    /** Glasscast is allowed in Shizuku. */
    val allowed: Boolean get() = running && runCatching { Shizuku.checkSelfPermission() == PackageManager.PERMISSION_GRANTED }.getOrDefault(false)

    /** For the setup screen. */
    val status: String
        get() = when {
            service != null -> "Ready: no prompt, panel off in sessions"
            allowed -> "Connecting"
            running -> "Running: allow Glasscast in it"
            else -> "Not running (optional)"
        }

    /** Watches Shizuku coming and going; binds the service whenever it's there and allowed. */
    fun start() {
        if (started) return
        started = true
        Shizuku.addBinderReceivedListenerSticky { bind(); changed() }
        Shizuku.addBinderDeadListener {
            service = null
            changed()
        }
        Shizuku.addRequestPermissionResultListener { code, result ->
            if (code == PERMISSION_REQUEST && result == PackageManager.PERMISSION_GRANTED) bind()
            changed()
        }
    }

    /** Shizuku's own prompt to allow Glasscast (it shows over the setup screen). */
    fun requestPermission() {
        if (running && !allowed) runCatching { Shizuku.requestPermission(PERMISSION_REQUEST) }
        else bind()
    }

    fun watch(watcher: () -> Unit) {
        watchers += watcher
    }

    fun unwatch(watcher: () -> Unit) {
        watchers -= watcher
    }

    private fun bind() {
        if (!allowed || service != null) return
        runCatching { Shizuku.bindUserService(args, connection) }.onFailure { Log.w(TAG, "can't bind the shell service", it) }
    }

    private fun changed() = watchers.toList().forEach { it() }
}
