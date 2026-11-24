package com.caretrackermobile.alarm

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject

object AlarmStorage {
    private const val PREFS_NAME = "caretracker_alarm_storage"
    private const val KEY_ALARMS = "active_alarms"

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
}
