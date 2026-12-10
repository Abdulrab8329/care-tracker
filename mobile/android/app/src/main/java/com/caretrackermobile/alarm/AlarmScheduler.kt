package com.caretrackermobile.alarm

import android.app.AlarmManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import com.caretrackermobile.MainActivity

object AlarmScheduler {
    fun scheduleAlarm(context: Context, alarm: AlarmData): Boolean {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return false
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
        }
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
        val pendingIntent = PendingIntent.getBroadcast(context, alarm.notificationId, intent, flags)
        val triggerAt = maxOf(alarm.timestampMs, System.currentTimeMillis() + 3000L)

        try {
            val canExact = Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarmManager.canScheduleExactAlarms()
            if (canExact) {
                try {
                    val showIntent = Intent(context, MainActivity::class.java).apply {
                        this.flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                    }
                    val showPi = PendingIntent.getActivity(context, alarm.notificationId + 1000, showIntent, flags)
                    alarmManager.setAlarmClock(AlarmManager.AlarmClockInfo(triggerAt, showPi), pendingIntent)
                    AlarmStorage.saveAlarm(context, alarm)
                    return true
                } catch (_: SecurityException) {
                    // Fall through to inexact idle-safe alarm below
                }
            }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                alarmManager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pendingIntent)
            } else {
                alarmManager.set(AlarmManager.RTC_WAKEUP, triggerAt, pendingIntent)
            }
            AlarmStorage.saveAlarm(context, alarm)
            return canExact
        } catch (_: SecurityException) {
            return false
        }
    }

    fun cancelAlarm(context: Context, alarmId: String, notificationId: Int) {
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
        val intent = Intent(context, AlarmReceiver::class.java).apply {
            action = "com.caretrackermobile.ALARM_TRIGGER"
        }

        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_NO_CREATE or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_NO_CREATE
        }

        val pendingIntent = PendingIntent.getBroadcast(
            context,
            notificationId,
            intent,
            flags
        )
        if (pendingIntent != null) {
            alarmManager.cancel(pendingIntent)
            pendingIntent.cancel()
        }
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        nm?.cancel(notificationId)
        AlarmRinger.stop()
        AlarmStorage.removeAlarm(context, alarmId)
    }
}
