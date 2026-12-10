package app.meetready.mobile.plugins

import android.content.Intent
import androidx.core.content.ContextCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.lang.ref.WeakReference

@CapacitorPlugin(name = "MeetReadyTrackside")
class MeetReadyTracksidePlugin : Plugin() {

    override fun load() {
        super.load()
        activeInstance = WeakReference(this)
    }

    @PluginMethod
    fun startSession(call: PluginCall) {
        launchOrUpdateService(call)
    }

    @PluginMethod
    fun updateSession(call: PluginCall) {
        launchOrUpdateService(call)
    }

    @PluginMethod
    fun stopSession(call: PluginCall) {
        val intent = Intent(context, TracksideForegroundService::class.java).apply {
            action = TracksideForegroundService.ACTION_STOP
        }
        context.startService(intent)
        call.resolve()
    }

    @PluginMethod
    fun setVolumeButtonSplitsEnabled(call: PluginCall) {
        volumeCaptureArmed = call.getBoolean("enabled") ?: false
        call.resolve()
    }

    private fun launchOrUpdateService(call: PluginCall) {
        val title = call.getString("title") ?: "MeetReady Trackside"
        val lastSplit = call.getString("lastSplitLabel") ?: "Chronometer active"
        val startedAtMs = call.getDouble("startedAtEpochMs")?.toLong() ?: System.currentTimeMillis()
        val isPaused = call.getBoolean("isPaused") ?: false

        val intent = Intent(context, TracksideForegroundService::class.java).apply {
            action = TracksideForegroundService.ACTION_START_OR_UPDATE
            putExtra(TracksideForegroundService.EXTRA_TITLE, title)
            putExtra(TracksideForegroundService.EXTRA_LAST_SPLIT, lastSplit)
            putExtra(TracksideForegroundService.EXTRA_STARTED_AT_MS, startedAtMs)
            putExtra(TracksideForegroundService.EXTRA_IS_PAUSED, isPaused)
        }
        ContextCompat.startForegroundService(context, intent)
        val res = JSObject()
        res.put("active", true)
        call.resolve(res)
    }

    private fun emitAction(action: String, source: String) {
        val data = JSObject().apply {
            put("action", action)
            put("source", source)
            put("timestampMs", System.currentTimeMillis())
        }
        notifyListeners("tracksideAction", data)
    }

    companion object {
        @Volatile
        private var volumeCaptureArmed: Boolean = false
        private var activeInstance: WeakReference<MeetReadyTracksidePlugin>? = null

        @JvmStatic
        fun isVolumeCaptureArmed(): Boolean = volumeCaptureArmed

        @JvmStatic
        fun dispatchHardwareAction(action: String, source: String) {
            activeInstance?.get()?.emitAction(action, source)
        }
    }
}
