package com.caretrackermobile.alarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (
            action == Intent.ACTION_BOOT_COMPLETED ||
            action == "android.intent.action.QUICKBOOT_POWERON" ||
            action == Intent.ACTION_MY_PACKAGE_REPLACED
        ) {
            val now = System.currentTimeMillis()
            val alarms = AlarmStorage.getAllAlarms(context)
            for (alarm in alarms) {
                if (alarm.timestampMs > now - 15 * 60 * 1000) {
                    AlarmScheduler.scheduleAlarm(context, alarm)
                }
            }
        }
    }
}
