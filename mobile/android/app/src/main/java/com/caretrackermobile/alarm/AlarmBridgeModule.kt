package com.caretrackermobile.alarm

import android.app.AlarmManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.NotificationManagerCompat
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.json.JSONArray
import org.json.JSONObject

class AlarmBridgeModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    companion object {
        const val NAME = "AlarmBridgeModule"
        private var staticReactContext: ReactApplicationContext? = null

        fun emitEvent(eventName: String, params: Map<String, Any>) {
            val context = staticReactContext ?: return
            if (!context.hasActiveReactInstance()) return

            val map = Arguments.createMap()
            for ((key, value) in params) {
                when (value) {
                    is String -> map.putString(key, value)
                    is Int -> map.putInt(key, value)
                    is Long -> map.putDouble(key, value.toDouble())
                    is Double -> map.putDouble(key, value)
                    is Boolean -> map.putBoolean(key, value)
                }
            }

            try {
                context
                    .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                    ?.emit(eventName, map)
            } catch (e: Exception) {
                e.printStackTrace()
            }
        }
    }

    init {
        staticReactContext = reactContext
    }

    override fun getName(): String = NAME

    @ReactMethod
    fun scheduleAlarm(readableMap: ReadableMap, promise: Promise) {
        try {
            val id = readableMap.getString("id") ?: run {
                promise.reject("INVALID_ID", "Alarm id must not be null")
                return
            }
            val notificationId = if (readableMap.hasKey("notificationId")) {
                readableMap.getInt("notificationId")
            } else {
                id.hashCode()
            }
            val patientId = readableMap.getString("patientId") ?: ""
            val patientName = readableMap.getString("patientName") ?: "Family Member"
            val patientColor = readableMap.getString("patientColor") ?: "#2563EB"
            val title = readableMap.getString("title") ?: "$patientName — Medicine Reminder"
            val body = readableMap.getString("body") ?: "Time to take your scheduled medicines"
            val timestampMs = readableMap.getDouble("timestampMs").toLong()
            val medicinesJson = if (readableMap.hasKey("medicinesJson")) {
                readableMap.getString("medicinesJson") ?: "[]"
            } else {
                "[]"
            }

            val alarm = AlarmData(
                id = id,
                notificationId = notificationId,
                patientId = patientId,
                patientName = patientName,
                patientColor = patientColor,
                title = title,
                body = body,
                timestampMs = timestampMs,
                medicinesJson = medicinesJson
            )

            val success = AlarmScheduler.scheduleAlarm(reactContext, alarm)
            if (success) {
                promise.resolve(true)
            } else {
                promise.reject("SCHEDULE_FAILED", "Failed to schedule alarm. Check exact alarm permission.")
            }
        } catch (e: Exception) {
            promise.reject("ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun cancelAlarm(alarmId: String, notificationId: Int, promise: Promise) {
        try {
            AlarmScheduler.cancelAlarm(reactContext, alarmId, notificationId)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("CANCEL_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun getScheduledAlarms(promise: Promise) {
        try {
            val alarms = AlarmStorage.getAllAlarms(reactContext)
            val array = Arguments.createArray()
            for (alarm in alarms) {
                val map = Arguments.createMap().apply {
                    putString("id", alarm.id)
                    putInt("notificationId", alarm.notificationId)
                    putString("patientId", alarm.patientId)
                    putString("patientName", alarm.patientName)
                    putString("patientColor", alarm.patientColor)
                    putString("title", alarm.title)
                    putString("body", alarm.body)
                    putDouble("timestampMs", alarm.timestampMs.toDouble())
                    putString("medicinesJson", alarm.medicinesJson)
                }
                array.pushMap(map)
            }
            promise.resolve(array)
        } catch (e: Exception) {
            promise.reject("GET_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun clearAllAlarms(promise: Promise) {
        try {
            val alarms = AlarmStorage.getAllAlarms(reactContext)
            for (alarm in alarms) {
                AlarmScheduler.cancelAlarm(reactContext, alarm.id, alarm.notificationId)
            }
            AlarmStorage.clearAll(reactContext)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("CLEAR_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun checkNotificationPermission(promise: Promise) {
        try {
            val manager = NotificationManagerCompat.from(reactContext)
            val areEnabled = manager.areNotificationsEnabled()
            promise.resolve(areEnabled)
        } catch (e: Exception) {
            promise.reject("PERMISSION_CHECK_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun checkExactAlarmPermission(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val alarmManager = reactContext.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
                val canSchedule = alarmManager?.canScheduleExactAlarms() ?: false
                promise.resolve(canSchedule)
            } else {
                promise.resolve(true)
            }
        } catch (e: Exception) {
            promise.reject("PERMISSION_CHECK_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun requestExactAlarmPermission(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                    data = Uri.parse("package:${reactContext.packageName}")
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                reactContext.startActivity(intent)
                promise.resolve(true)
            } else {
                promise.resolve(true)
            }
        } catch (e: Exception) {
            promise.reject("REQUEST_PERMISSION_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun checkBatteryOptimization(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val powerManager = reactContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
                val isIgnoring = powerManager?.isIgnoringBatteryOptimizations(reactContext.packageName) ?: false
                promise.resolve(isIgnoring)
            } else {
                promise.resolve(true)
            }
        } catch (e: Exception) {
            promise.reject("BATTERY_CHECK_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun requestIgnoreBatteryOptimization(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:${reactContext.packageName}")
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                reactContext.startActivity(intent)
                promise.resolve(true)
            } else {
                promise.resolve(true)
            }
        } catch (e: Exception) {
            promise.reject("REQUEST_BATTERY_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun isModuleAvailable(promise: Promise) {
        promise.resolve(true)
    }

    @ReactMethod
    fun triggerInstantAlarm(readableMap: ReadableMap, promise: Promise) {
        try {
            val id = if (readableMap.hasKey("id")) readableMap.getString("id") ?: "instant_${System.currentTimeMillis()}" else "instant_${System.currentTimeMillis()}"
            val notificationId = if (readableMap.hasKey("notificationId")) {
                readableMap.getInt("notificationId")
            } else {
                (System.currentTimeMillis() % 100000).toInt()
            }
            val patientId = if (readableMap.hasKey("patientId")) readableMap.getString("patientId") ?: "patient_kamala" else "patient_kamala"
            val patientName = if (readableMap.hasKey("patientName")) readableMap.getString("patientName") ?: "Kamala (Mother)" else "Kamala (Mother)"
            val patientColor = if (readableMap.hasKey("patientColor")) readableMap.getString("patientColor") ?: "#FF7A59" else "#FF7A59"
            val title = if (readableMap.hasKey("title")) readableMap.getString("title") ?: "$patientName — Medicine Reminder" else "$patientName — Medicine Reminder"
            val body = if (readableMap.hasKey("body")) readableMap.getString("body") ?: "Time to take your scheduled medicines" else "Time to take your scheduled medicines"
            val medicinesJson = if (readableMap.hasKey("medicinesJson")) readableMap.getString("medicinesJson") ?: "[]" else "[]"

            val alarm = AlarmData(
                id = id,
                notificationId = notificationId,
                patientId = patientId,
                patientName = patientName,
                patientColor = patientColor,
                title = title,
                body = body,
                timestampMs = System.currentTimeMillis(),
                medicinesJson = medicinesJson
            )

            AlarmReceiver.triggerNow(reactContext, alarm)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("INSTANT_ALARM_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun stopAlarmSound(promise: Promise) {
        try {
            AlarmReceiver.stopRingtone(reactContext)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("STOP_SOUND_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun openNotificationSettings(promise: Promise) {
        try {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, reactContext.packageName)
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
            } else {
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.parse("package:${reactContext.packageName}")
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
            }
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("OPEN_SETTINGS_ERROR", e.message, e)
        }
    }

    // =========================================================================
    // Persistent Storage (Android SharedPreferences)
    // Allows persisting auth tokens and session data without external packages
    // =========================================================================

    private val authPrefs by lazy {
        reactContext.getSharedPreferences("caretracker_auth_storage", Context.MODE_PRIVATE)
    }

    @ReactMethod
    fun setItem(key: String, value: String, promise: Promise) {
        try {
            authPrefs.edit().putString(key, value).apply()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("STORAGE_SET_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getItem(key: String, promise: Promise) {
        try {
            val value = authPrefs.getString(key, null)
            promise.resolve(value)
        } catch (e: Exception) {
            promise.reject("STORAGE_GET_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun removeItem(key: String, promise: Promise) {
        try {
            authPrefs.edit().remove(key).apply()
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("STORAGE_REMOVE_ERROR", e.message, e)
        }
    }

    // Required for React Native event emitters
    @ReactMethod
    fun addListener(eventName: String) {}

    @ReactMethod
    fun removeListeners(count: Int) {}
}
