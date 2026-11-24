package com.caretrackermobile.alarm

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.media.AudioAttributes
import android.media.Ringtone
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.caretrackermobile.MainActivity
import com.caretrackermobile.R

class AlarmReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "AlarmReceiver"
        const val CHANNEL_ID = "caretracker_medicine_alarms_v2"
        const val CHANNEL_NAME = "Medicine Alarms & Reminders"

        @Volatile
        private var activeRingtone: Ringtone? = null

        @JvmStatic
        @JvmOverloads
        fun stopRingtone(context: Context? = null) {
            try {
                activeRingtone?.let {
                    if (it.isPlaying) {
                        it.stop()
                    }
                }
                activeRingtone = null

                context?.let { ctx ->
                    val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        val vm = ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? android.os.VibratorManager
                        vm?.defaultVibrator
                    } else {
                        @Suppress("DEPRECATION")
                        ctx.getSystemService(Context.VIBRATOR_SERVICE) as? android.os.Vibrator
                    }
                    vibrator?.cancel()
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error stopping ringtone", e)
            }
        }

        fun triggerNow(context: Context, alarm: AlarmData) {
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
            AlarmReceiver().handleAlarmTrigger(context, intent)
        }
    }

    override fun onReceive(context: Context, intent: Intent?) {
        if (intent == null) return
        val action = intent.action ?: return

        Log.d(TAG, "onReceive action: $action")

        when (action) {
            "com.caretrackermobile.ALARM_TRIGGER" -> handleAlarmTrigger(context, intent)
            "com.caretrackermobile.ACTION_TAKEN" -> handleActionTaken(context, intent)
            "com.caretrackermobile.ACTION_SKIP" -> handleActionSkip(context, intent)
            "com.caretrackermobile.ACTION_SNOOZE" -> handleActionSnooze(context, intent)
        }
    }

    fun handleAlarmTrigger(context: Context, intent: Intent) {
        val alarmId = intent.getStringExtra("alarmId") ?: ""
        val notificationId = intent.getIntExtra("notificationId", (System.currentTimeMillis() % 100000).toInt())
        val patientId = intent.getStringExtra("patientId") ?: ""
        val patientName = intent.getStringExtra("patientName") ?: "Family Member"
        val patientColor = intent.getStringExtra("patientColor") ?: "#2563EB"
        val title = intent.getStringExtra("title") ?: "$patientName — Medicine Reminder"
        val body = intent.getStringExtra("body") ?: "Time to take your scheduled medicines"

        // WakeLock so device stays on while sounding alarm
        val powerManager = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
        val wakeLock = powerManager?.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK or PowerManager.ACQUIRE_CAUSES_WAKEUP,
            "caretracker:alarm_wakelock"
        )
        wakeLock?.acquire(15000L)

        try {
            createNotificationChannel(context)

            val parsedColor = try {
                Color.parseColor(patientColor)
            } catch (e: Exception) {
                Color.parseColor("#2563EB")
            }

            // Play loud alarm ringtone directly
            try {
                stopRingtone(context)
                val alarmSoundUri: Uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                    ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE)
                    ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

                val ringtone = RingtoneManager.getRingtone(context.applicationContext, alarmSoundUri)
                if (ringtone != null) {
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
                        ringtone.audioAttributes = AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
                    }
                    activeRingtone = ringtone
                    ringtone.play()
                    Log.d(TAG, "Playing alarm ringtone")
                }
            } catch (e: Exception) {
                Log.e(TAG, "Error playing audio ringtone", e)
            }

            // Direct device vibration
            try {
                val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    val vm = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? android.os.VibratorManager
                    vm?.defaultVibrator
                } else {
                    @Suppress("DEPRECATION")
                    context.getSystemService(Context.VIBRATOR_SERVICE) as? android.os.Vibrator
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    vibrator?.vibrate(android.os.VibrationEffect.createWaveform(longArrayOf(0, 600, 300, 600, 300, 600), -1))
                } else {
                    @Suppress("DEPRECATION")
                    vibrator?.vibrate(longArrayOf(0, 600, 300, 600, 300, 600), -1)
                }
            } catch (ve: Exception) {
                Log.e(TAG, "Error triggering vibrator", ve)
            }

            // Click body to open app
            val contentIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra("patientId", patientId)
                putExtra("alarmId", alarmId)
                putExtra("action", "OPEN")
            }
            val contentPendingIntent = PendingIntent.getActivity(
                context,
                notificationId,
                contentIntent,
                getPendingIntentFlags()
            )

            // Taken Action PendingIntent
            val takenIntent = Intent(context, AlarmReceiver::class.java).apply {
                this.action = "com.caretrackermobile.ACTION_TAKEN"
                putExtra("alarmId", alarmId)
                putExtra("notificationId", notificationId)
                putExtra("patientId", patientId)
            }
            val takenPendingIntent = PendingIntent.getBroadcast(
                context,
                notificationId * 10 + 1,
                takenIntent,
                getPendingIntentFlags()
            )

            // Skip Action PendingIntent
            val skipIntent = Intent(context, AlarmReceiver::class.java).apply {
                this.action = "com.caretrackermobile.ACTION_SKIP"
                putExtra("alarmId", alarmId)
                putExtra("notificationId", notificationId)
                putExtra("patientId", patientId)
            }
            val skipPendingIntent = PendingIntent.getBroadcast(
                context,
                notificationId * 10 + 2,
                skipIntent,
                getPendingIntentFlags()
            )

            // Snooze Action PendingIntent
            val snoozeIntent = Intent(context, AlarmReceiver::class.java).apply {
                this.action = "com.caretrackermobile.ACTION_SNOOZE"
                putExtra("alarmId", alarmId)
                putExtra("notificationId", notificationId)
                putExtra("patientId", patientId)
                putExtra("patientName", patientName)
                putExtra("patientColor", patientColor)
                putExtra("title", title)
                putExtra("body", body)
            }
            val snoozePendingIntent = PendingIntent.getBroadcast(
                context,
                notificationId * 10 + 3,
                snoozeIntent,
                getPendingIntentFlags()
            )

            val soundUri: Uri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

            val builder = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(R.mipmap.ic_launcher)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(NotificationCompat.BigTextStyle().bigText(body))
                .setColor(parsedColor)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setFullScreenIntent(contentPendingIntent, true) // Heads-up banner display!
                .setContentIntent(contentPendingIntent)
                .setSound(soundUri)
                .setVibrate(longArrayOf(0, 800, 400, 800, 400, 800))
                .setAutoCancel(false)
                .setOngoing(true)
                .addAction(0, "✓ Taken", takenPendingIntent)
                .addAction(0, "✕ Skip", skipPendingIntent)
                .addAction(0, "⏱ Snooze (10m)", snoozePendingIntent)

            val notificationManager = NotificationManagerCompat.from(context)
            try {
                notificationManager.notify(notificationId, builder.build())
                Log.d(TAG, "Notification posted: $notificationId for $patientName")

                // Notify React Native bridge if app is running
                AlarmBridgeModule.emitEvent("onAlarmFired", mapOf(
                    "alarmId" to alarmId,
                    "notificationId" to notificationId,
                    "patientId" to patientId,
                    "patientName" to patientName,
                    "timestamp" to System.currentTimeMillis()
                ))
            } catch (se: SecurityException) {
                Log.e(TAG, "SecurityException: POST_NOTIFICATIONS permission not granted", se)
            }
        } finally {
            if (wakeLock?.isHeld == true) {
                wakeLock.release()
            }
        }
    }

    private fun handleActionTaken(context: Context, intent: Intent) {
        stopRingtone(context)
        val alarmId = intent.getStringExtra("alarmId") ?: ""
        val notificationId = intent.getIntExtra("notificationId", 0)
        val patientId = intent.getStringExtra("patientId") ?: ""

        val notificationManager = NotificationManagerCompat.from(context)
        notificationManager.cancel(notificationId)
        AlarmStorage.removeAlarm(context, alarmId)

        Log.d(TAG, "Action TAKEN for alarmId: $alarmId (notifId: $notificationId)")
        AlarmBridgeModule.emitEvent("onAlarmActionTaken", mapOf(
            "alarmId" to alarmId,
            "notificationId" to notificationId,
            "patientId" to patientId,
            "timestamp" to System.currentTimeMillis()
        ))
    }

    private fun handleActionSkip(context: Context, intent: Intent) {
        stopRingtone(context)
        val alarmId = intent.getStringExtra("alarmId") ?: ""
        val notificationId = intent.getIntExtra("notificationId", 0)
        val patientId = intent.getStringExtra("patientId") ?: ""

        val notificationManager = NotificationManagerCompat.from(context)
        notificationManager.cancel(notificationId)
        AlarmStorage.removeAlarm(context, alarmId)

        Log.d(TAG, "Action SKIP for alarmId: $alarmId (notifId: $notificationId)")
        AlarmBridgeModule.emitEvent("onAlarmActionSkip", mapOf(
            "alarmId" to alarmId,
            "notificationId" to notificationId,
            "patientId" to patientId,
            "timestamp" to System.currentTimeMillis()
        ))
    }

    private fun handleActionSnooze(context: Context, intent: Intent) {
        stopRingtone(context)
        val alarmId = intent.getStringExtra("alarmId") ?: ""
        val notificationId = intent.getIntExtra("notificationId", 0)
        val patientId = intent.getStringExtra("patientId") ?: ""
        val patientName = intent.getStringExtra("patientName") ?: "Family Member"
        val patientColor = intent.getStringExtra("patientColor") ?: "#2563EB"
        val title = intent.getStringExtra("title") ?: "$patientName — Medicine Reminder"
        val body = intent.getStringExtra("body") ?: "Time to take your scheduled medicines"

        val notificationManager = NotificationManagerCompat.from(context)
        notificationManager.cancel(notificationId)

        // Reschedule alarm 10 minutes into the future
        val snoozeTime = System.currentTimeMillis() + 10 * 60 * 1000L
        val snoozedAlarm = AlarmData(
            id = "${alarmId}_snoozed",
            notificationId = notificationId,
            patientId = patientId,
            patientName = patientName,
            patientColor = patientColor,
            title = title,
            body = "$body (Snoozed)",
            timestampMs = snoozeTime
        )
        AlarmScheduler.scheduleAlarm(context, snoozedAlarm)

        Log.d(TAG, "Action SNOOZE for alarmId: $alarmId rescheduled to $snoozeTime")
        AlarmBridgeModule.emitEvent("onAlarmActionSnooze", mapOf(
            "alarmId" to alarmId,
            "notificationId" to notificationId,
            "patientId" to patientId,
            "snoozeTimestamp" to snoozeTime
        ))
    }

    private fun createNotificationChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val notificationManager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val existing = notificationManager.getNotificationChannel(CHANNEL_ID)
            if (existing == null) {
                val soundUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                    ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

                val channel = NotificationChannel(
                    CHANNEL_ID,
                    CHANNEL_NAME,
                    NotificationManager.IMPORTANCE_HIGH
                ).apply {
                    description = "High-priority alarms and reminders for scheduled family medicines"
                    enableLights(true)
                    lightColor = Color.BLUE
                    enableVibration(true)
                    vibrationPattern = longArrayOf(0, 800, 400, 800, 400, 800)
                    lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
                    setSound(soundUri, AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                        .build()
                    )
                }
                notificationManager.createNotificationChannel(channel)
            }
        }
    }

    private fun getPendingIntentFlags(): Int {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        } else {
            PendingIntent.FLAG_UPDATE_CURRENT
        }
    }
}
