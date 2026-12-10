package app.meetready.mobile.plugins

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import app.meetready.mobile.MainActivity

class TracksideForegroundService : Service() {

    private var wakeLock: PowerManager.WakeLock? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ensureChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_CHUTE_TAP -> {
                MeetReadyTracksidePlugin.dispatchHardwareAction("CHUTE_TAP", "NOTIFICATION")
                return START_STICKY
            }
            ACTION_TOGGLE_PAUSE -> {
                MeetReadyTracksidePlugin.dispatchHardwareAction("TOGGLE_PAUSE", "NOTIFICATION")
                return START_STICKY
            }
            ACTION_STOP -> {
                releaseWakeLock()
                stopForeground(STOP_FOREGROUND_REMOVE)
                stopSelf()
                return START_NOT_STICKY
            }
        }

        acquireWakeLock()
        val title = intent?.getStringExtra(EXTRA_TITLE) ?: "MeetReady Trackside"
        val lastSplit = intent?.getStringExtra(EXTRA_LAST_SPLIT) ?: "Chronometer active"
        val startedAtMs = intent?.getLongExtra(EXTRA_STARTED_AT_MS, System.currentTimeMillis())
            ?: System.currentTimeMillis()
        val isPaused = intent?.getBooleanExtra(EXTRA_IS_PAUSED, false) ?: false

        val notification = buildNotification(title, lastSplit, startedAtMs, isPaused)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE
            )
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }
        return START_STICKY
    }

    override fun onDestroy() {
        releaseWakeLock()
        super.onDestroy()
    }

    private fun ensureChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val nm = getSystemService(NotificationManager::class.java) ?: return
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Trackside Stopwatch",
                NotificationManager.IMPORTANCE_LOW
            )
            channel.description = "Live trackside chronometer and split controls."
            nm.createNotificationChannel(channel)
        }
    }

    private fun buildNotification(
        title: String,
        lastSplit: String,
        startedAtMs: Long,
        isPaused: Boolean
    ): Notification {
        val openIntent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP)
        }
        val openPending = PendingIntent.getActivity(
            this,
            100,
            openIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val chuteIntent = Intent(this, TracksideForegroundService::class.java).apply {
            action = ACTION_CHUTE_TAP
        }
        val chutePending = PendingIntent.getService(
            this,
            101,
            chuteIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val pauseIntent = Intent(this, TracksideForegroundService::class.java).apply {
            action = ACTION_TOGGLE_PAUSE
        }
        val pausePending = PendingIntent.getService(
            this,
            102,
            pauseIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(android.R.drawable.ic_menu_recent_history)
            .setContentTitle(title)
            .setContentText(if (isPaused) "Paused · $lastSplit" else lastSplit)
            .setWhen(startedAtMs)
            .setUsesChronometer(!isPaused)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(openPending)
            .addAction(0, "CHUTE", chutePending)
            .addAction(0, if (isPaused) "RESUME" else "PAUSE", pausePending)
            .build()
    }

    private fun acquireWakeLock() {
        if (wakeLock?.isHeld == true) return
        val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "MeetReady:TracksideChrono").apply {
            setReferenceCounted(false)
            acquire(4 * 60 * 60 * 1000L)
        }
    }

    private fun releaseWakeLock() {
        try {
            if (wakeLock?.isHeld == true) {
                wakeLock?.release()
            }
        } catch (_: Exception) {
            // ignore
        }
        wakeLock = null
    }

    companion object {
        const val CHANNEL_ID = "meetready_trackside_chrono"
        const val NOTIFICATION_ID = 4401
        const val ACTION_START_OR_UPDATE = "app.meetready.mobile.TRACKSIDE_START_OR_UPDATE"
        const val ACTION_STOP = "app.meetready.mobile.TRACKSIDE_STOP"
        const val ACTION_CHUTE_TAP = "app.meetready.mobile.TRACKSIDE_CHUTE_TAP"
        const val ACTION_TOGGLE_PAUSE = "app.meetready.mobile.TRACKSIDE_TOGGLE_PAUSE"
        const val EXTRA_TITLE = "title"
        const val EXTRA_LAST_SPLIT = "lastSplit"
        const val EXTRA_STARTED_AT_MS = "startedAtMs"
        const val EXTRA_IS_PAUSED = "isPaused"
    }
}
