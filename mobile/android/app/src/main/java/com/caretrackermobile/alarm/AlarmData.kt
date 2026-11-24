package com.caretrackermobile.alarm

import org.json.JSONArray
import org.json.JSONObject

data class AlarmData(
    val id: String,
    val notificationId: Int,
    val patientId: String,
    val patientName: String,
    val patientColor: String,
    val title: String,
    val body: String,
    val timestampMs: Long,
    val medicinesJson: String = "[]"
) {
    fun toJsonObject(): JSONObject {
        val json = JSONObject()
        json.put("id", id)
        json.put("notificationId", notificationId)
        json.put("patientId", patientId)
        json.put("patientName", patientName)
        json.put("patientColor", patientColor)
        json.put("title", title)
        json.put("body", body)
        json.put("timestampMs", timestampMs)
        json.put("medicinesJson", medicinesJson)
        return json
    }

    companion object {
        fun fromJsonObject(json: JSONObject): AlarmData {
            return AlarmData(
                id = json.optString("id", ""),
                notificationId = json.optInt("notificationId", 0),
                patientId = json.optString("patientId", ""),
                patientName = json.optString("patientName", ""),
                patientColor = json.optString("patientColor", "#2563EB"),
                title = json.optString("title", "Medicine Reminder"),
                body = json.optString("body", "Time to take your medicines"),
                timestampMs = json.optLong("timestampMs", 0L),
                medicinesJson = json.optString("medicinesJson", "[]")
            )
        }
    }
}
