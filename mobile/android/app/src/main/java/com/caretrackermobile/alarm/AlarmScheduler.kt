package com.caretrackermobile.alarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log

object AlarmScheduler {
    private const val TAG = "AlarmScheduler"

    fun scheduleAlarm(context: Context, alarm: AlarmData): Boolean {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
        if (alarmManager == null) {
            Log.e(TAG, "AlarmManager not available")
            return false
        }

        // Save to persistent native storage for reboot recovery
        AlarmStorage.saveAlarm(context, alarm)

        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = "com.caretrackermobile.ALARM_TRIGGER"
            putExtra("alarmId", alarm.id)
            putExtra("notificationId", alarm.notificationId)
            putExtra("patientId", alarm.patientId)
            putExtra("patientName", alarm.patientName)
            putExtra("patientColor", alarm.patientColor)
            putExtra("title", alarm.title)
            putExtra("body", alarm.body)
            putExtra("medicinesJson", alarm.medicinesJson)
            putExtra("timestampMs", alarm.timestampMs)
        }

        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }

        val pendingIntent = PendingIntent.getBroadcast(
            context,
            alarm.notificationId,
            intent,
            flags
        )

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                // setExactAndAllowWhileIdle sounds alarm even in Doze Mode / Battery Saver
                alarmManager.setExactAndAllowWhileIdle(
                    AlarmManager.RTC_WAKEUP,
                    alarm.timestampMs,
                    pendingIntent
                )
            } else {
                alarmManager.setExact(
                    AlarmManager.RTC_WAKEUP,
                    alarm.timestampMs,
                    pendingIntent
                )
            }
            Log.d(TAG, "Scheduled alarm: ${alarm.id} (notifId: ${alarm.notificationId}) for ${alarm.patientName} at ${alarm.timestampMs}")
            return true
        } catch (e: SecurityException) {
            Log.e(TAG, "SecurityException: Exact alarm permission not granted", e)
            return false
        } catch (e: Exception) {
            Log.e(TAG, "Failed to schedule alarm", e)
            return false
        }
    }

    fun cancelAlarm(context: Context, alarmId: String, notificationId: Int) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = "com.caretrackermobile.ALARM_TRIGGER"
        }

        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }

        val pendingIntent = PendingIntent.getBroadcast(
            context,
            notificationId,
            intent,
            flags
        )

        alarmManager.cancel(pendingIntent)
        pendingIntent.cancel()
        AlarmStorage.removeAlarm(context, alarmId)
        Log.d(TAG, "Cancelled alarm: $alarmId (notifId: $notificationId)")
    }
}
