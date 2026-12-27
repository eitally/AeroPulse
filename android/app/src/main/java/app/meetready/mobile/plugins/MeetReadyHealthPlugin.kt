package app.meetready.mobile.plugins

import android.app.Activity
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.ExerciseSessionRecord
import androidx.health.connect.client.records.HeartRateVariabilityRmssdRecord
import androidx.health.connect.client.records.RestingHeartRateRecord
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.concurrent.TimeUnit
import kotlin.math.roundToInt

@CapacitorPlugin(name = "MeetReadyHealth")
class MeetReadyHealthPlugin : Plugin() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

    private val requiredPermissions = setOf(
        HealthPermission.getReadPermission(SleepSessionRecord::class),
        HealthPermission.getReadPermission(RestingHeartRateRecord::class),
        HealthPermission.getReadPermission(HeartRateVariabilityRmssdRecord::class),
        HealthPermission.getReadPermission(ExerciseSessionRecord::class),
        HealthPermission.getWritePermission(ExerciseSessionRecord::class)
    )

    override fun handleOnDestroy() {
        scope.cancel()
        super.handleOnDestroy()
    }

    @PluginMethod
    fun isAvailable(call: PluginCall) {
        val status = HealthConnectClient.getSdkStatus(context)
        val res = JSObject().apply {
            put("available", status == HealthConnectClient.SDK_AVAILABLE)
        }
        call.resolve(res)
    }

    @PluginMethod
    fun requestAuthorization(call: PluginCall) {
        if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) {
            call.resolve(JSObject().put("granted", false))
            return
        }
        val client = HealthConnectClient.getOrCreate(context)
        scope.launch {
            try {
                val granted = client.permissionController.getGrantedPermissions()
                if (granted.containsAll(requiredPermissions)) {
                    call.resolve(JSObject().put("granted", true))
                    return@launch
                }
                val contract = PermissionController.createRequestPermissionResultContract()
                val intent = contract.createIntent(context, requiredPermissions)
                activity.runOnUiThread {
                    startActivityForResult(call, intent, "handleHealthPermissionsResult")
                }
            } catch (e: Exception) {
                call.reject(e.message ?: "Health Connect authorization failed")
            }
        }
    }

    @ActivityCallback
    private fun handleHealthPermissionsResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        if (result.resultCode != Activity.RESULT_OK) {
            call.resolve(JSObject().put("granted", false))
            return
        }
        val client = HealthConnectClient.getOrCreate(context)
        scope.launch {
            val granted = client.permissionController.getGrantedPermissions()
            call.resolve(JSObject().put("granted", granted.containsAll(requiredPermissions)))
        }
    }

    @PluginMethod
    fun queryRecoveryDays(call: PluginCall) {
        if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) {
            call.resolve(JSObject().put("samples", JSArray()))
            return
        }
        val days = (call.getInt("days") ?: 14).coerceIn(1, 30)
        val end = Instant.now()
        val start = end.minus(Duration.ofDays(days.toLong()))
        val range = TimeRangeFilter.between(start, end)
        val dayFmt = DateTimeFormatter.ISO_LOCAL_DATE.withZone(ZoneId.systemDefault())
        val client = HealthConnectClient.getOrCreate(context)

        scope.launch {
            try {
                val byDay = linkedMapOf<String, JSObject>()
                fun ensureDay(dateKey: String): JSObject =
                    byDay.getOrPut(dateKey) {
                        JSObject().apply {
                            put("date", dateKey)
                            put("source", "HEALTH_CONNECT")
                        }
                    }

                val rhrResp = client.readRecords(
                    ReadRecordsRequest(RestingHeartRateRecord::class, timeRangeFilter = range)
                )
                for (rec in rhrResp.records) {
                    val key = dayFmt.format(rec.time)
                    ensureDay(key).put("restingHR", rec.beatsPerMinute.toInt())
                }

                val hrvAcc = mutableMapOf<String, MutableList<Double>>()
                val hrvResp = client.readRecords(
                    ReadRecordsRequest(HeartRateVariabilityRmssdRecord::class, timeRangeFilter = range)
                )
                for (rec in hrvResp.records) {
                    val key = dayFmt.format(rec.time)
                    hrvAcc.getOrPut(key) { mutableListOf() }.add(rec.heartRateVariabilityMillis)
                }
                for ((key, vals) in hrvAcc) {
                    if (vals.isNotEmpty()) {
                        val avg = (vals.average() * 10.0).roundToInt() / 10.0
                        ensureDay(key).put("hrvRmssdMs", avg)
                    }
                }

                val sleepResp = client.readRecords(
                    ReadRecordsRequest(SleepSessionRecord::class, timeRangeFilter = range)
                )
                val sleepTotals = mutableMapOf<String, Long>()
                for (rec in sleepResp.records) {
                    val key = dayFmt.format(rec.endTime)
                    val secs = Duration.between(rec.startTime, rec.endTime).seconds.coerceAtLeast(0)
                    sleepTotals[key] = (sleepTotals[key] ?: 0L) + secs
                }
                for ((key, secs) in sleepTotals) {
                    ensureDay(key).put("sleepSecs", secs)
                }

                val arr = JSArray()
                for (key in byDay.keys.sorted()) {
                    arr.put(byDay[key])
                }
                call.resolve(JSObject().put("samples", arr))
            } catch (e: Exception) {
                call.reject(e.message ?: "Failed to query Health Connect recovery days")
            }
        }
    }

    @PluginMethod
    fun queryWorkouts(call: PluginCall) {
        if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) {
            call.resolve(JSObject().put("workouts", JSArray()))
            return
        }
        val days = (call.getInt("days") ?: 14).coerceIn(1, 90)
        val end = Instant.now()
        val start = end.minus(Duration.ofDays(days.toLong()))
        val client = HealthConnectClient.getOrCreate(context)

        scope.launch {
            try {
                val resp = client.readRecords(
                    ReadRecordsRequest(
                        ExerciseSessionRecord::class,
                        timeRangeFilter = TimeRangeFilter.between(start, end)
                    )
                )
                val arr = JSArray()
                for (rec in resp.records) {
                    val mappedType = when (rec.exerciseType) {
                        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING,
                        ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL -> "Run"
                        ExerciseSessionRecord.EXERCISE_TYPE_BIKING,
                        ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY -> "Ride"
                        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL,
                        ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_OPEN_WATER -> "Swim"
                        ExerciseSessionRecord.EXERCISE_TYPE_WALKING -> "Walk"
                        ExerciseSessionRecord.EXERCISE_TYPE_HIKING -> "Hike"
                        ExerciseSessionRecord.EXERCISE_TYPE_STRENGTH_TRAINING,
                        ExerciseSessionRecord.EXERCISE_TYPE_WEIGHTLIFTING,
                        ExerciseSessionRecord.EXERCISE_TYPE_CALISTHENICS,
                        ExerciseSessionRecord.EXERCISE_TYPE_HIGH_INTENSITY_INTERVAL_TRAINING -> "Strength"
                        ExerciseSessionRecord.EXERCISE_TYPE_ROWING,
                        ExerciseSessionRecord.EXERCISE_TYPE_ROWING_MACHINE -> "Row"
                        ExerciseSessionRecord.EXERCISE_TYPE_ELLIPTICAL -> "Elliptical"
                        else -> "Workout"
                    }
                    val isIndoor =
                        rec.exerciseType == ExerciseSessionRecord.EXERCISE_TYPE_RUNNING_TREADMILL ||
                        rec.exerciseType == ExerciseSessionRecord.EXERCISE_TYPE_BIKING_STATIONARY ||
                        rec.exerciseType == ExerciseSessionRecord.EXERCISE_TYPE_SWIMMING_POOL ||
                        rec.exerciseType == ExerciseSessionRecord.EXERCISE_TYPE_ROWING_MACHINE ||
                        rec.exerciseType == ExerciseSessionRecord.EXERCISE_TYPE_ELLIPTICAL
                    val item = JSObject().apply {
                        put("id", rec.metadata.id)
                        put("startDateIso", rec.startTime.toString())
                        put("endDateIso", rec.endTime.toString())
                        put("durationSecs", Duration.between(rec.startTime, rec.endTime).seconds)
                        put("workoutType", mappedType)
                        put("isIndoor", isIndoor)
                        put("sourceName", rec.metadata.dataOrigin.packageName)
                        put("sourceBundleId", rec.metadata.dataOrigin.packageName)
                        if (!rec.title.isNullOrBlank()) {
                            put("title", rec.title)
                        }
                    }
                    arr.put(item)
                }
                call.resolve(JSObject().put("workouts", arr))
            } catch (e: Exception) {
                call.reject(e.message ?: "Failed to query Health Connect workouts")
            }
        }
    }

    @PluginMethod
    fun saveWorkout(call: PluginCall) {
        if (HealthConnectClient.getSdkStatus(context) != HealthConnectClient.SDK_AVAILABLE) {
            call.resolve(JSObject().put("saved", false))
            return
        }
        val startStr = call.getString("startDateIso")
        val endStr = call.getString("endDateIso")
        if (startStr.isNullOrBlank() || endStr.isNullOrBlank()) {
            call.reject("Missing startDateIso or endDateIso")
            return
        }
        val title = call.getString("title") ?: "MeetReady Trackside Session"
        val client = HealthConnectClient.getOrCreate(context)

        scope.launch {
            try {
                val startInstant = Instant.parse(startStr)
                val endInstant = Instant.parse(endStr)
                val record = ExerciseSessionRecord(
                    startTime = startInstant,
                    startZoneOffset = ZoneId.systemDefault().rules.getOffset(startInstant),
                    endTime = endInstant,
                    endZoneOffset = ZoneId.systemDefault().rules.getOffset(endInstant),
                    exerciseType = ExerciseSessionRecord.EXERCISE_TYPE_RUNNING,
                    title = title,
                    metadata = Metadata.manualEntry()
                )
                val inserted = client.insertRecords(listOf(record))
                val res = JSObject().apply {
                    put("saved", true)
                    put("id", inserted.recordIdsList.firstOrNull() ?: "")
                }
                call.resolve(res)
            } catch (e: Exception) {
                call.reject(e.message ?: "Failed to save workout to Health Connect")
            }
        }
    }

    @PluginMethod
    fun enableBackgroundSync(call: PluginCall) {
        val workRequest = PeriodicWorkRequestBuilder<HealthSyncWorker>(6, TimeUnit.HOURS).build()
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            "meetready_health_sync",
            ExistingPeriodicWorkPolicy.KEEP,
            workRequest
        )
        call.resolve(JSObject().put("enabled", true))
    }
}
