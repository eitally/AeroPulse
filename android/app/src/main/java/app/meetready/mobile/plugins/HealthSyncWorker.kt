package app.meetready.mobile.plugins

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.changes.UpsertionChange
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.request.ChangesTokenRequest
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters

class HealthSyncWorker(
    appContext: Context,
    params: WorkerParameters
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        if (HealthConnectClient.getSdkStatus(applicationContext) != HealthConnectClient.SDK_AVAILABLE) {
            return Result.success()
        }
        return try {
            val client = HealthConnectClient.getOrCreate(applicationContext)
            val prefs = applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            var token = prefs.getString(KEY_CHANGES_TOKEN, null)
            if (token == null) {
                token = client.getChangesToken(
                    ChangesTokenRequest(
                        recordTypes = setOf(
                            SleepSessionRecord::class,
                            RestingHeartRateRecord::class,
                            HeartRateVariabilityRmssdRecord::class
                        )
                    )
                )
                prefs.edit().putString(KEY_CHANGES_TOKEN, token).apply()
                return Result.success()
            }

            var hasMore = true
            var latestChanges = 0
            while (hasMore) {
                val resp = client.getChanges(token!!)
                for (change in resp.changes) {
                    if (change is UpsertionChange) {
                        latestChanges += 1
                    }
                }
                token = resp.nextChangesToken
                hasMore = resp.hasMore
            }
            prefs.edit()
                .putString(KEY_CHANGES_TOKEN, token)
                .putInt(KEY_PENDING_DELTA_COUNT, latestChanges)
                .apply()
            Result.success()
        } catch (_: Exception) {
            Result.retry()
        }
    }

    companion object {
        private const val PREFS_NAME = "meetready_health_sync_prefs"
        private const val KEY_CHANGES_TOKEN = "hc_changes_token"
        private const val KEY_PENDING_DELTA_COUNT = "hc_pending_delta_count"
    }
}
