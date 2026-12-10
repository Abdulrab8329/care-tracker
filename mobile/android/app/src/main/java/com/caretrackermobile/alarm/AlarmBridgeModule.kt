package com.caretrackermobile.alarm

import android.app.AlarmManager
import android.app.NotificationManager
import android.app.TimePickerDialog
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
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

    private var ringerReceiver: BroadcastReceiver? = null

    init {
        staticReactContext = reactContext
        registerNetworkCallback()
        registerRingerModeReceiver()
        OfflineSyncJobService.schedulePeriodic(reactContext)
    }

    private fun registerRingerModeReceiver() {
        try {
            val filter = IntentFilter().apply {
                addAction(AudioManager.RINGER_MODE_CHANGED_ACTION)
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    addAction(NotificationManager.ACTION_INTERRUPTION_FILTER_CHANGED)
                }
            }
            val receiver = object : BroadcastReceiver() {
                override fun onReceive(context: Context?, intent: Intent?) {
                    emitEvent("onRingerModeChanged", emptyMap())
                }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                reactContext.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
            } else {
                reactContext.registerReceiver(receiver, filter)
            }
            ringerReceiver = receiver
        } catch (_: Exception) {
        }
    }

    override fun invalidate() {
        super.invalidate()
        try {
            ringerReceiver?.let { reactContext.unregisterReceiver(it) }
            ringerReceiver = null
        } catch (_: Exception) {
        }
    }

    private fun registerNetworkCallback() {
        try {
            val cm = reactContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return
            val activeCaps = cm.getNetworkCapabilities(cm.activeNetwork)
            val initiallyOnline = activeCaps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true

            cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
                private var wasLost = !initiallyOnline

                override fun onAvailable(network: Network) {
                    if (wasLost) {
                        wasLost = false
                        emitEvent("onNetworkReconnected", emptyMap())
                    }
                }

                override fun onLost(network: Network) {
                    wasLost = true
                }
            })
        } catch (_: Exception) {
        }
    }

    override fun getName(): String = NAME

    @ReactMethod
    fun scheduleAlarm(readableMap: ReadableMap, promise: Promise) {
        try {
            val alarm = AlarmData(
                id = readableMap.getString("id") ?: "",
                notificationId = if (readableMap.hasKey("notificationId")) readableMap.getInt("notificationId") else 0,
                patientId = readableMap.getString("patientId") ?: "",
                patientName = readableMap.getString("patientName") ?: "Patient",
                patientColor = readableMap.getString("patientColor") ?: "#2563EB",
                title = readableMap.getString("title") ?: "MedTracker — Medicine Reminder",
                body = readableMap.getString("body") ?: "Time to take your scheduled medicines",
                timestampMs = readableMap.getDouble("timestampMs").toLong(),
                medicinesJson = readableMap.getString("medicinesJson") ?: "[]"
            )
            promise.resolve(AlarmScheduler.scheduleAlarm(reactContext, alarm))
        } catch (e: Exception) {
            promise.reject("SCHEDULE_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun setAlarmRingtoneUri(uri: String?, promise: Promise) {
        AlarmStorage.saveRingtoneUri(reactContext, uri)
        promise.resolve(true)
    }

    @ReactMethod
    fun drainNativeQueuedActions(promise: Promise) {
        try {
            val arr = AlarmStorage.drainOfflineActions(reactContext)
            val result = Arguments.createArray()
            for (i in 0 until arr.length()) {
                val obj = arr.optJSONObject(i) ?: continue
                val map = Arguments.createMap().apply {
                    putString("eventId", obj.optString("eventId", ""))
                    putString("doseId", obj.optString("doseId", ""))
                    putString("action", obj.optString("action", "TAKEN"))
                    putString("actionAt", obj.optString("actionAt", ""))
                    if (obj.has("timezone")) putString("timezone", obj.optString("timezone"))
                }
                result.pushMap(map)
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("DRAIN_FAILED", e.message, e)
        }
    }

    @ReactMethod
    fun scheduleBackgroundSync(promise: Promise) {
        OfflineSyncJobService.schedule(reactContext)
        promise.resolve(true)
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
    fun getDeviceRingerMode(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val nm = reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                val filter = nm?.currentInterruptionFilter
                if (
                    filter == NotificationManager.INTERRUPTION_FILTER_NONE ||
                    filter == NotificationManager.INTERRUPTION_FILTER_PRIORITY ||
                    filter == NotificationManager.INTERRUPTION_FILTER_ALARMS
                ) {
                    promise.resolve("SILENT")
                    return
                }
            }

            val am = reactContext.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
            when (am?.ringerMode) {
                AudioManager.RINGER_MODE_SILENT -> promise.resolve("SILENT")
                AudioManager.RINGER_MODE_VIBRATE -> promise.resolve("VIBRATE")
                else -> promise.resolve("NORMAL")
            }
        } catch (e: Exception) {
            promise.resolve("NORMAL")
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
    fun checkFullScreenIntentPermission(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                val nm = reactContext.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
                promise.resolve(nm?.canUseFullScreenIntent() ?: true)
            } else {
                promise.resolve(true)
            }
        } catch (e: Exception) {
            promise.resolve(true)
        }
    }

    @ReactMethod
    fun requestFullScreenIntentPermission(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                val intent = Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT).apply {
                    data = Uri.parse("package:${reactContext.packageName}")
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                reactContext.startActivity(intent)
            }
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("FULL_SCREEN_INTENT_ERROR", e.message, e)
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
    fun triggerInstantAlarm(_readableMap: ReadableMap, promise: Promise) {
        // Handled by @notifee/react-native in JS
        promise.resolve(true)
    }

    @ReactMethod
    fun stopAlarmSound(promise: Promise) {
        AlarmRinger.stop()
        promise.resolve(true)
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
    fun openTimePicker(initialHour: Int, initialMinute: Int, promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "Current activity is unavailable")
            return
        }

        activity.runOnUiThread {
            var settled = false
            val dialog = TimePickerDialog(
                activity,
                { _, selectedHour, selectedMinute ->
                    if (!settled) {
                        settled = true
                        val map = Arguments.createMap().apply {
                            putInt("hour", selectedHour)
                            putInt("minute", selectedMinute)
                        }
                        promise.resolve(map)
                    }
                },
                initialHour.coerceIn(0, 23),
                initialMinute.coerceIn(0, 59),
                false
            )
            dialog.setOnCancelListener {
                if (!settled) {
                    settled = true
                    promise.resolve(null)
                }
            }
            dialog.show()
        }
    }

    @ReactMethod
    fun addListener(eventName: String) {}

    @ReactMethod
    fun removeListeners(count: Int) {}
}
