package com.caretrackermobile.alarm

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import androidx.core.app.NotificationCompat
import com.caretrackermobile.MainActivity
import com.caretrackermobile.R

class AlarmReceiver : BroadcastReceiver() {
    companion object {
        const val CHANNEL_NORMAL = "medtracker_native_alarm_normal"
        const val CHANNEL_VIBRATE = "medtracker_native_alarm_vibrate"
        const val CHANNEL_SILENT = "medtracker_native_alarm_silent"

        fun postAlarmNotification(
            context: Context,
            alarmId: String,
            notificationId: Int,
            patientId: String,
            patientName: String,
            patientColor: String,
            title: String,
            body: String,
            medicinesJson: String,
            retryCount: Int,
            firstTriggeredAt: Long,
            silentRepost: Boolean = false
        ) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            ensureChannels(nm)
            val mode = AlarmRinger.getRingerMode(context)
            val channelId = if (silentRepost || mode == "SILENT") {
                CHANNEL_SILENT
            } else if (mode == "VIBRATE") {
                CHANNEL_VIBRATE
            } else {
                CHANNEL_NORMAL
            }

            val fullScreenIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra("alarmId", alarmId)
            }
            val piFlags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            } else {
                PendingIntent.FLAG_UPDATE_CURRENT
            }
            val fullScreenPendingIntent =
                PendingIntent.getActivity(context, notificationId, fullScreenIntent, piFlags)

            fun buildActionPendingIntent(action: String, reqOffset: Int): PendingIntent {
                val actionIntent = Intent(context, AlarmActionReceiver::class.java).apply {
                    this.action = action
                    putExtra("alarmId", alarmId)
                    putExtra("notificationId", notificationId)
                    putExtra("patientId", patientId)
                    putExtra("patientName", patientName)
                    putExtra("patientColor", patientColor)
                    putExtra("title", title)
                    putExtra("body", body)
                    putExtra("medicinesJson", medicinesJson)
                    putExtra("retryCount", retryCount)
                    putExtra("firstTriggeredAt", firstTriggeredAt)
                }
                return PendingIntent.getBroadcast(
                    context,
                    notificationId + reqOffset,
                    actionIntent,
                    piFlags
                )
            }

            val accentColor = try {
                Color.parseColor(patientColor)
            } catch (_: Exception) {
                Color.parseColor("#2563EB")
            }

            val builder = NotificationCompat.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_notification)
                .setColor(accentColor)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setOngoing(true)
                .setAutoCancel(false)
                .setSilent(true)
                .setContentIntent(fullScreenPendingIntent)
                .setDeleteIntent(buildActionPendingIntent(AlarmActionReceiver.ACTION_DISMISSED, 4))
                .addAction(0, "✓ Take", buildActionPendingIntent(AlarmActionReceiver.ACTION_TAKE, 1))
                .addAction(0, "✕ Skip", buildActionPendingIntent(AlarmActionReceiver.ACTION_SKIP, 2))
                .addAction(0, "⏰ Snooze 10m", buildActionPendingIntent(AlarmActionReceiver.ACTION_SNOOZE, 3))

            if (!silentRepost) {
                builder.setFullScreenIntent(fullScreenPendingIntent, true)
            }

            nm.notify(notificationId, builder.build())
        }

        private fun ensureChannels(nm: NotificationManager) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            listOf(
                Triple(CHANNEL_NORMAL, "Medicine Alarms", true),
                Triple(CHANNEL_VIBRATE, "Medicine Alarms (Vibrate)", true),
                Triple(CHANNEL_SILENT, "Medicine Alarms (Silent)", false)
            ).forEach { (id, name, vibrate) ->
                if (nm.getNotificationChannel(id) == null) {
                    val ch = NotificationChannel(id, name, NotificationManager.IMPORTANCE_HIGH).apply {
                        lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
                        setBypassDnd(false)
                        setSound(null, null)
                        enableVibration(vibrate)
                    }
                    nm.createNotificationChannel(ch)
                }
            }
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        val alarmId = intent.getStringExtra("alarmId") ?: return
        val stored = AlarmStorage.getAllAlarms(context).find { it.id == alarmId }
        val notificationId = intent.getIntExtra("notificationId", stored?.notificationId ?: alarmId.hashCode())
        val patientId = intent.getStringExtra("patientId") ?: stored?.patientId ?: ""
        val patientName = intent.getStringExtra("patientName") ?: stored?.patientName ?: "Patient"
        val patientColor = intent.getStringExtra("patientColor") ?: stored?.patientColor ?: "#2563EB"
        val title = intent.getStringExtra("title") ?: stored?.title ?: "MedTracker — Medicine Reminder"
        val body = intent.getStringExtra("body") ?: stored?.body ?: "Time to take your scheduled medicines"
        val medicinesJson = intent.getStringExtra("medicinesJson") ?: stored?.medicinesJson ?: "[]"
        val retryCount = intent.getIntExtra("retryCount", 0)
        val firstTriggeredAt = intent.getLongExtra("firstTriggeredAt", System.currentTimeMillis())

        AlarmRinger.start(context, AlarmStorage.getRingtoneUri(context))

        postAlarmNotification(
            context = context,
            alarmId = alarmId,
            notificationId = notificationId,
            patientId = patientId,
            patientName = patientName,
            patientColor = patientColor,
            title = title,
            body = body,
            medicinesJson = medicinesJson,
            retryCount = retryCount,
            firstTriggeredAt = firstTriggeredAt,
            silentRepost = false
        )
    }
}
