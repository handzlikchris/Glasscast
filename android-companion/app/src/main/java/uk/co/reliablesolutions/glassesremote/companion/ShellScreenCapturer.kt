package uk.co.reliablesolutions.glassesremote.companion

import android.content.Context
import android.view.Surface
import org.webrtc.CapturerObserver
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoCapturer
import org.webrtc.VideoFrame
import org.webrtc.VideoSink

/**
 * The screen as a WebRTC capturer through Shizuku ([ShellService.mirror]): the same shape as
 * libwebrtc's ScreenCapturerAndroid (a virtual display drawing into the SurfaceTextureHelper's
 * texture), but the display is made with shell rights, so there's no MediaProjection and no
 * consent prompt.
 */
class ShellScreenCapturer(private val shell: IShellService) : VideoCapturer, VideoSink {
    private var helper: SurfaceTextureHelper? = null
    private var observer: CapturerObserver? = null
    private var surface: Surface? = null

    override fun initialize(helper: SurfaceTextureHelper, context: Context, observer: CapturerObserver) {
        this.helper = helper
        this.observer = observer
    }

    override fun startCapture(width: Int, height: Int, framerate: Int) {
        val h = helper ?: throw IllegalStateException("not initialized")
        h.setTextureSize(width, height)
        val s = Surface(h.surfaceTexture)
        surface = s
        val error = shell.mirror(s, width, height)
        if (error != null) {
            observer?.onCapturerStarted(false)
            throw IllegalStateException("Shizuku capture: $error")
        }
        observer?.onCapturerStarted(true)
        h.startListening(this)
    }

    override fun onFrame(frame: VideoFrame) {
        observer?.onFrameCaptured(frame)
    }

    override fun stopCapture() {
        helper?.stopListening()
        runCatching { shell.stopMirror() }
        surface?.release()
        surface = null
        observer?.onCapturerStopped()
    }

    override fun changeCaptureFormat(width: Int, height: Int, framerate: Int) {}

    override fun dispose() {}

    override fun isScreencast(): Boolean = true
}
