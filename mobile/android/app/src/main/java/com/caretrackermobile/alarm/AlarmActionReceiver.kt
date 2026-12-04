package com.caretrackermobile.alarm

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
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
            val snoozeAlarm = AlarmData(
                id = if (alarmId.startsWith("snooze_")) alarmId else "snooze_$alarmId",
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
