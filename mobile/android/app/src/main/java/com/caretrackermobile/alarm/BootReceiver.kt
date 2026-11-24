package com.caretrackermobile.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log

class BootReceiver : BroadcastReceiver() {

    companion object {
        private const val TAG = "BootReceiver"
    }

    override fun onReceive(context: Context, intent: Intent?) {
        if (intent == null) return
        val action = intent.action ?: return

        Log.d(TAG, "Device rebooted, received action: $action. Restoring pending alarms...")

        if (action == Intent.ACTION_BOOT_COMPLETED ||
            action == "android.intent.action.QUICKBOOT_POWERON" ||
            action == "com.htc.intent.action.QUICKBOOT_POWERON"
        ) {
            val allAlarms = AlarmStorage.getAllAlarms(context)
            val now = System.currentTimeMillis()
            var restoredCount = 0

            for (alarm in allAlarms) {
                if (alarm.timestampMs > now) {
                    val scheduled = AlarmScheduler.scheduleAlarm(context, alarm)
                    if (scheduled) {
                        restoredCount++
                    }
                } else {
                    // Stale alarm that passed while phone was off
                    AlarmStorage.removeAlarm(context, alarm.id)
                }
            }

            Log.d(TAG, "Successfully restored $restoredCount pending alarms after phone reboot.")
        }
    }
}
