package com.caretrackermobile.alarm

import android.app.Activity
import android.content.Intent
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import com.facebook.react.bridge.*

class RingtonePickerModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext), ActivityEventListener {

    companion object {
        const val NAME = "RingtonePickerModule"
        private const val RINGTONE_PICKER_REQUEST_CODE = 9417
    }

    private var pendingPromise: Promise? = null

    init {
        reactContext.addActivityEventListener(this)
    }

    override fun getName(): String = NAME

    @ReactMethod
    fun getDefaultAlarmRingtone(promise: Promise) {
        try {
            val uri = RingtoneManager.getActualDefaultRingtoneUri(reactContext, RingtoneManager.TYPE_ALARM)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)
                ?: RingtoneManager.getActualDefaultRingtoneUri(reactContext, RingtoneManager.TYPE_NOTIFICATION)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

            val title = if (uri != null) {
                try {
                    RingtoneManager.getRingtone(reactContext, uri)?.getTitle(reactContext)
                        ?: "Default Alarm (System)"
                } catch (_: Exception) {
                    "Default Alarm (System)"
                }
            } else {
                "Default Alarm (System)"
            }

            val result = Arguments.createMap().apply {
                putString("uri", uri?.toString() ?: "")
                putString("title", title)
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("DEFAULT_RINGTONE_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun getDefaultNotificationSound(promise: Promise) {
        try {
            val uri = RingtoneManager.getActualDefaultRingtoneUri(reactContext, RingtoneManager.TYPE_NOTIFICATION)
                ?: RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)

            val title = if (uri != null) {
                try {
                    RingtoneManager.getRingtone(reactContext, uri)?.getTitle(reactContext)
                        ?: "Default Notification"
                } catch (_: Exception) {
                    "Default Notification"
                }
            } else {
                "Default Notification"
            }

            val result = Arguments.createMap().apply {
                putString("uri", uri?.toString() ?: "")
                putString("title", title)
            }
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("DEFAULT_NOTIF_ERROR", e.message, e)
        }
    }

    @ReactMethod
    fun pickAlarmRingtone(promise: Promise) {
        val activity = reactContext.currentActivity
        if (activity == null) {
            promise.reject("NO_ACTIVITY", "Current activity is unavailable")
            return
        }

        if (pendingPromise != null) {
            pendingPromise?.resolve(null)
            pendingPromise = null
        }
        pendingPromise = promise

        val intent = Intent(RingtoneManager.ACTION_RINGTONE_PICKER).apply {
            putExtra(RingtoneManager.EXTRA_RINGTONE_TYPE, RingtoneManager.TYPE_ALARM)
            putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_SILENT, false)
            putExtra(RingtoneManager.EXTRA_RINGTONE_SHOW_DEFAULT, true)
            putExtra(RingtoneManager.EXTRA_RINGTONE_TITLE, "Select Alarm Ringtone")
        }

        try {
            activity.startActivityForResult(intent, RINGTONE_PICKER_REQUEST_CODE)
        } catch (e: Exception) {
            pendingPromise = null
            promise.reject("PICKER_ERROR", e.message, e)
        }
    }

    override fun onActivityResult(
        activity: Activity,
        requestCode: Int,
        resultCode: Int,
        data: Intent?
    ) {
        if (requestCode != RINGTONE_PICKER_REQUEST_CODE) return

        val promise = pendingPromise ?: return
        pendingPromise = null

        if (resultCode != Activity.RESULT_OK || data == null) {
            promise.resolve(null)
            return
        }

        val uri: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI, Uri::class.java)
        } else {
            @Suppress("DEPRECATION")
            data.getParcelableExtra(RingtoneManager.EXTRA_RINGTONE_PICKED_URI)
        }

        if (uri == null) {
            promise.resolve(null)
            return
        }

        val title = try {
            RingtoneManager.getRingtone(reactContext, uri)?.getTitle(reactContext) ?: "Phone Ringtone"
        } catch (_: Exception) {
            "Phone Ringtone"
        }

        val result = Arguments.createMap().apply {
            putString("uri", uri.toString())
            putString("title", title)
        }
        promise.resolve(result)
    }

    override fun onNewIntent(intent: Intent) {}
}
