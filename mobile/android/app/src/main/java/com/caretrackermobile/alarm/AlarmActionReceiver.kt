package com.caretrackermobile.alarm

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

class AlarmActionReceiver : BroadcastReceiver() {
    companion object {
        const val ACTION_TAKE = "com.caretrackermobile.ACTION_TAKE"
        const val ACTION_SKIP = "com.caretrackermobile.ACTION_SKIP"
        const val ACTION_SNOOZE = "com.caretrackermobile.ACTION_SNOOZE"
        const val ACTION_DISMISSED = "com.caretrackermobile.ACTION_DISMISSED"
        private const val MAX_SWIPE_RETRIES = 6
        private const val GRACE_WINDOW_MS = 15 * 60 * 1000L
        private const val RE_RING_DELAY_MS = 2 * 60 * 1000L
    }

    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        val alarmId = intent.getStringExtra("alarmId") ?: ""
        val notificationId = intent.getIntExtra("notificationId", 0)
        val patientId = intent.getStringExtra("patientId") ?: ""
        val patientName = intent.getStringExtra("patientName") ?: "Patient"
        val patientColor = intent.getStringExtra("patientColor") ?: "#2563EB"
        val title = intent.getStringExtra("title") ?: "MedTracker — Medicine Reminder"
        val body = intent.getStringExtra("body") ?: "Time to take your scheduled medicines"
        val medicinesJson = intent.getStringExtra("medicinesJson") ?: "[]"

        AlarmRinger.stop()

        if (action == ACTION_DISMISSED) {
            val retryCount = intent.getIntExtra("retryCount", 0)
            val firstTriggeredAt = intent.getLongExtra("firstTriggeredAt", System.currentTimeMillis())
            val elapsed = System.currentTimeMillis() - firstTriggeredAt
            val stillActive = alarmId.isBlank() || AlarmStorage.getAllAlarms(context).any { it.id == alarmId }
            if (!stillActive || retryCount >= MAX_SWIPE_RETRIES || elapsed > GRACE_WINDOW_MS) {
                return
            }

            // Re-post silently after 1.5s (respects Android 15 cooldown) and schedule a 2-min re-ring
            val pendingResult = goAsync()
            val appCtx = context.applicationContext
            Handler(Looper.getMainLooper()).postDelayed({
                try {
                    AlarmReceiver.postAlarmNotification(
                        context = appCtx,
                        alarmId = alarmId,
                        notificationId = notificationId,
                        patientId = patientId,
                        patientName = patientName,
                        patientColor = patientColor,
                        title = title,
                        body = body,
                        medicinesJson = medicinesJson,
                        retryCount = retryCount + 1,
                        firstTriggeredAt = firstTriggeredAt,
                        silentRepost = true
                    )
                    if (alarmId.isNotBlank()) {
                        val reRingAlarm = AlarmData(
                            id = alarmId,
                            notificationId = notificationId,
                            patientId = patientId,
                            patientName = patientName,
                            patientColor = patientColor,
                            title = title,
                            body = body,
                            timestampMs = System.currentTimeMillis() + RE_RING_DELAY_MS,
                            medicinesJson = medicinesJson
                        )
                        AlarmScheduler.scheduleAlarm(appCtx, reRingAlarm)
                    }
                } finally {
                    pendingResult.finish()
                }
            }, 1500L)
            return
        }

        if (notificationId != 0) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(notificationId)
        }

        val doseIds = parseDoseIds(medicinesJson)
        val mappedAction = when (action) {
            ACTION_TAKE -> "TAKEN"
            ACTION_SKIP -> "SKIPPED"
            ACTION_SNOOZE -> "SNOOZED"
            else -> return
        }

        if (action == ACTION_SNOOZE) {
            val snoozeAt = System.currentTimeMillis() + 10 * 60 * 1000L
            val targetAlarmId = alarmId.removePrefix("snooze_")
            val snoozeAlarm = AlarmData(
                id = targetAlarmId,
                notificationId = notificationId,
                patientId = patientId,
                patientName = patientName,
                patientColor = patientColor,
                title = if (title.startsWith("⏰")) title else "⏰ Snoozed: $title",
                body = body,
                timestampMs = snoozeAt,
                medicinesJson = medicinesJson
            )
            AlarmScheduler.scheduleAlarm(context, snoozeAlarm)
        } else if (alarmId.isNotBlank()) {
            AlarmStorage.removeAlarm(context, alarmId)
        }

        if (doseIds.isNotEmpty()) {
            val isoFormat = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US).apply {
                timeZone = TimeZone.getTimeZone("UTC")
            }
            val nowIso = isoFormat.format(Date())
            val tz = TimeZone.getDefault().id
            val events = doseIds.map { doseId ->
                JSONObject().apply {
                    put("eventId", "evt_${UUID.randomUUID()}")
                    put("doseId", doseId)
                    put("action", mappedAction)
                    put("actionAt", nowIso)
                    put("timezone", tz)
                }
            }
            AlarmStorage.enqueueOfflineActions(context, events)
            OfflineSyncJobService.schedule(context)
        }

        AlarmBridgeModule.emitEvent(
            "onNativeDoseAction",
            mapOf("alarmId" to alarmId, "action" to mappedAction, "medicinesJson" to medicinesJson)
        )
    }

    private fun parseDoseIds(medicinesJson: String): List<String> {
        val list = mutableListOf<String>()
        try {
            val arr = JSONArray(medicinesJson)
            for (i in 0 until arr.length()) {
                val id = arr.optJSONObject(i)?.optString("id", "") ?: ""
                if (id.isNotBlank()) list.add(id)
            }
        } catch (_: Exception) {
        }
        return list
    }
}
