# Phase 4: Offline Patient Alarms & Lock-Screen Action System (Notifee)

> **Parent Index:** [phases.md](file:///c:/KrisanTec%20Mobile/CareTracker/documents/Authentication%20files/phases.md)  
> **Source Specification:** [caretracker_auth_notification_technical_spec.md](file:///c:/KrisanTec%20Mobile/CareTracker/documents/Authentication%20files/caretracker_auth_notification_technical_spec.md)  
> **Priority:** P0 (Mandatory)  
> **Status:** `Not Started`  

---

## Objective

Cleanly replace the legacy Kotlin `AlarmScheduler`/`AlarmReceiver` with `@notifee/react-native` so there are **zero duplicate alarms**, while delivering loud custom audio, medicine photos (`BigPicture`), 5-minute pre-reminders, and 1-tap lock-screen logging—100% offline.

---

## Action Items

1. **Legacy Kotlin Alarm Removal (Prevent Duplicate Alarms):**
   - [ ] Remove/disable `AlarmReceiver` and `BootReceiver` alarm-triggering registrations from `mobile/android/app/src/main/AndroidManifest.xml`.
   - [ ] Cancel any previously scheduled native `AlarmManager` intents on first launch after upgrade.
   - [ ] Remove `AlarmScheduler.kt`, `AlarmReceiver.kt`, `AlarmStorage.kt`, and `BootReceiver.kt` alarm-firing logic so **only Notifee** schedules and triggers medicine alarms.
   - [ ] Retain `SharedPreferences` key-value storage (`setItem`/`getItem`/`removeItem`) and permission/battery optimization helpers (`checkExactAlarmPermission`, `requestExactAlarmPermission`, `checkBatteryOptimization`, `requestIgnoreBatteryOptimization`) in `AlarmBridgeModule.kt` (or a slimmed `NativeUtilsModule.kt`).

2. **Custom Alarm Sound Assets:**
   - [ ] Add audio files into `mobile/android/app/src/main/res/raw/`:
     - `caretracker_alarm.mp3` (Default melodic urgent tune)
     - `soft_chime.mp3` (5-minute pre-reminder sound)
     - `loud_siren.mp3` (Heavy sleeper option)

3. **Notifee Notification Channel Management:**
   - [ ] Install `@notifee/react-native`.
   - [ ] Define distinct notification channels with specific sound bindings:
     - `dose_alarm_caretracker_alarm` (`AndroidImportance.HIGH`, `AndroidCategory.ALARM`, sound: `'caretracker_alarm'`)
     - `dose_pre_reminder` (`AndroidImportance.DEFAULT`, sound: `'soft_chime'`)
     - `caretaker_alerts` (`AndroidImportance.HIGH`, sound: `'caretracker_alarm'`)
   - [ ] Implement channel switching in **Settings → Sounds**: delete old channel and recreate new channel to update ringtone reliably on Android 8.0+.

4. **Two-Stage Dose Scheduling (`schedulePatientDoseAlarms`):**
   - [ ] For every daily dose, use `notifee.createTriggerNotification` with `alarmManager: { allowWhileIdle: true }`:
     - **Alarm 1 (T-5 min):** Triggers gentle notification: *"Upcoming in 5 mins: Paracetamol 500mg. Take AFTER food."*
     - **Alarm 2 (Exact Due Time):** Full-screen / heads-up alarm with custom sound, vibration pattern, `AndroidStyle.BIGPICTURE` medicine strip photo (pointing to authenticated CDN asset), and action buttons:
       - `[✓ Take]` → Calls `PUT /v1/doses/:id/take` in background.
       - `[✕ Skip]` → Calls `PUT /v1/doses/:id/skip` in background.
       - `[⏰ Snooze 10m]` → Reschedules Notifee trigger 10 minutes forward.

5. **Background Action Handling (`notifee.onBackgroundEvent`):**
   - [ ] Register `notifee.onBackgroundEvent` in root `mobile/index.js` (outside React lifecycle).
   - [ ] Dismiss notification immediately upon action tap.
   - [ ] Flush the Take/Skip API call, with offline queuing if network is temporarily disconnected.

---

## Verification Checklist
- [ ] Legacy Kotlin `AlarmReceiver`/`BootReceiver` no longer fire duplicate alarms.
- [ ] `SharedPreferences` auth persistence and battery/exact-alarm permission helpers remain functional.
- [ ] 5-minute pre-reminder fires with `soft_chime.mp3`.
- [ ] Exact due-time alarm fires even in Airplane Mode / Doze mode with custom sound & BigPicture image.
- [ ] Lock-screen `[✓ Take]`, `[✕ Skip]`, and `[⏰ Snooze 10m]` buttons work when app is killed.
