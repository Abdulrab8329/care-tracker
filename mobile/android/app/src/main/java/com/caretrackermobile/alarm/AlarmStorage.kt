package com.caretrackermobile.alarm

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

object AlarmStorage {
    private const val PREFS_NAME = "caretracker_alarm_storage"
    private const val KEY_ALARMS = "active_alarms"
    private const val KEY_RINGTONE_URI = "alarm_ringtone_uri"
    private const val KEY_NATIVE_QUEUE = "native_offline_action_queue"

    private fun getPrefs(context: Context): SharedPreferences {
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }

    @Synchronized
    fun saveAlarm(context: Context, alarm: AlarmData) {
        val alarms = getAllAlarms(context).toMutableList()
        alarms.removeAll { it.id == alarm.id }
        alarms.add(alarm)
        saveAll(context, alarms)
    }

    @Synchronized
    fun removeAlarm(context: Context, alarmId: String) {
        val alarms = getAllAlarms(context).toMutableList()
        alarms.removeAll { it.id == alarmId }
        saveAll(context, alarms)
    }

    @Synchronized
    fun removeAlarmsByPatient(context: Context, patientId: String) {
        val alarms = getAllAlarms(context).toMutableList()
        alarms.removeAll { it.patientId == patientId }
        saveAll(context, alarms)
    }

    @Synchronized
    fun clearAll(context: Context) {
        getPrefs(context).edit().remove(KEY_ALARMS).apply()
    }

    @Synchronized
    fun getAllAlarms(context: Context): List<AlarmData> {
        val jsonStr = getPrefs(context).getString(KEY_ALARMS, null) ?: return emptyList()
        val list = mutableListOf<AlarmData>()
        try {
            val array = JSONArray(jsonStr)
            for (i in 0 until array.length()) {
                val obj = array.getJSONObject(i)
                list.add(AlarmData.fromJsonObject(obj))
            }
        } catch (e: Exception) {
            e.printStackTrace()
        }
        return list
    }

    private fun saveAll(context: Context, alarms: List<AlarmData>) {
        val array = JSONArray()
        for (alarm in alarms) {
            array.put(alarm.toJsonObject())
        }
        getPrefs(context).edit().putString(KEY_ALARMS, array.toString()).apply()
    }

    fun saveRingtoneUri(context: Context, uri: String?) {
        val editor = getPrefs(context).edit()
        if (uri.isNullOrBlank()) editor.remove(KEY_RINGTONE_URI) else editor.putString(KEY_RINGTONE_URI, uri)
        editor.apply()
    }

    fun getRingtoneUri(context: Context): String? =
        getPrefs(context).getString(KEY_RINGTONE_URI, null)

    @Synchronized
    fun enqueueOfflineActions(context: Context, items: List<JSONObject>) {
        val raw = getPrefs(context).getString(KEY_NATIVE_QUEUE, null)
        val array = try {
            if (raw != null) JSONArray(raw) else JSONArray()
        } catch (_: Exception) {
            JSONArray()
        }
        items.forEach { array.put(it) }
        getPrefs(context).edit().putString(KEY_NATIVE_QUEUE, array.toString()).apply()
    }

    @Synchronized
    fun drainOfflineActions(context: Context): JSONArray {
        val raw = getPrefs(context).getString(KEY_NATIVE_QUEUE, null) ?: return JSONArray()
        getPrefs(context).edit().remove(KEY_NATIVE_QUEUE).apply()
        return try {
            JSONArray(raw)
        } catch (_: Exception) {
            JSONArray()
        }
    }
}
