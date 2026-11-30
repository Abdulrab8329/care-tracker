# CareTracker — Authentication & Notification System Technical Specification

> **Target Stack:** React Native (Android) + Node.js/Express Backend + Firebase (Auth & FCM) + `@notifee/react-native` + `expo-location`  
> **Operating Cost:** ₹0 / month (Firebase Spark Plan + Local Android `AlarmManager` + Free SMTP)

---

## 1. Architecture Overview

| Module | Tool / Service | Cost | Purpose |
| :--- | :--- | :--- | :--- |
| **Primary Login** | Firebase Auth (`Google Sign-In`) | **₹0** | One-tap sign-in for patients and caretakers without SMS/DLT fees |
| **Backup Auth / OTP** | Node.js + `Nodemailer` | **₹0** | 6-digit email OTP verification & recovery (Gmail SMTP dev / Brevo free tier prod) |
| **Patient Alarms** | `@notifee/react-native` (`AlarmManager`) | **₹0** | Exact 5-min-before & due-time alarms that ring even when offline or app is closed |
| **Caretaker Alerts** | Firebase Cloud Messaging (`FCM`) | **₹0** | Instant cross-device push notifications when a patient skips or misses a dose |
| **Place Reminders** | `expo-location` (Geofencing) | **₹0** | On-device GPS radius check for offline alerts at Home or Clinic |

---

## 2. User Experience Flow: Google Sign-In

1. **Welcome Screen:** User opens CareTracker and taps **"Continue with Google"** (or sees an automatic Android Credential Manager bottom sheet).
2. **Native Gmail Account Picker:** Android slides up a system popup displaying all Google/Gmail accounts currently signed in on the device (with name, email, and avatar).
3. **One-Tap Selection:** User taps their preferred Gmail ID.
4. **First-Time Consent:** On first sign-in, Google displays *"Continue to CareTracker as [Name]?"* to confirm sharing name, email, and profile picture.
5. **Instant Entry & Persistent Session:**
   - No password or OTP typing required; Google verifies the account via `idToken`.
   - First-time users optionally provide a **Phone Number** (no OTP verification) so caretakers can call them.
   - JWT is stored locally (`AsyncStorage` / `SecureStore`) so users remain logged in permanently across app restarts unless they explicitly log out.

---

## 3. Online vs. Offline Notification Architecture

CareTracker uses a **hybrid notification architecture** so alerts work reliably whether the phone is online, offline, locked, or swiped away from recent apps:

### A. Online Cross-Device Alerts (`Firebase Cloud Messaging - FCM`)
* **Use Cases:** Alerting the **Caretaker** immediately when a **Patient** skips or misses a dose, or syncing newly added medicines remotely.
* **Mechanism:**
  1. Android maintains a persistent system-level connection to Google Play Services.
  2. When a trigger event occurs (`POST /doses/skip` or backend `node-cron` missed-dose check), Node.js uses `firebase-admin` to push a high-priority message to the caretaker's saved `fcmTokens`.
  3. Google Play Services wakes CareTracker's background handler (`messaging().setBackgroundMessageHandler`) even if the app was force-closed or rebooted.

### B. Offline Scheduled Alarms (`Notifee + Android AlarmManager`)
* **Use Cases:** Patient's **5-minute early reminder** (`07:55 AM`) and **exact dose-time alarm** (`08:00 AM`).
* **Mechanism:**
  1. When medicines are created or synced while online, CareTracker registers exact timestamps directly inside Android's system clock (`AlarmManager`) via `@notifee/react-native`.
  2. Because schedules live inside the Android OS rather than app memory, the device wakes at the exact minute and rings the custom alarm **with zero internet connection and even when swiped out of recent apps**.

### C. Preventing OEM Battery Killers (MIUI / HyperOS / ColorOS / FuntouchOS)
To prevent aggressive battery savers on Xiaomi, Oppo, Vivo, Realme, and OnePlus devices from silencing alarms:
1. **FCM Priority:** Always set `android: { priority: 'high' }` on backend push payloads to wake devices from Doze mode.
2. **Notifee Doze Bypass:** Set `alarmManager: { allowWhileIdle: true }` on all scheduled dose triggers.
3. **Onboarding Permissions:** Prompt for:
   - `POST_NOTIFICATIONS` (Android 13+ runtime permission)
   - `SCHEDULE_EXACT_ALARM` (exact alarm permission)
   - **Ignore Battery Optimization** (direct deep-link prompt to allow unrestricted background execution).

---

## 4. Rich Dose Notification & Action Buttons Specification

Notifications at medicine time must display the medicine photo, dosage, food instruction, and lock-screen **Take / Skip** action buttons so patients can log doses without opening the app.

### Notification Anatomy
* **Title:** Medicine name & strength (e.g., `Paracetamol 500mg`)
* **Body:** Dosage + food instruction + scheduled time (e.g., `1 Tablet • Take AFTER Food • 08:00 AM`)
* **Visuals:** `largeIcon` (collapsed thumbnail) + `AndroidStyle.BIGPICTURE` (expanded medicine strip photo)
* **Actions:** `✓ Take` (`TAKE_DOSE`) and `✕ Skip` (`SKIP_DOSE`), handled via `notifee.onBackgroundEvent` registered in `index.js` outside React components.

### Reference Implementation (`scheduleDoseAlarm`)

```ts
import notifee, {
  AndroidImportance,
  AndroidStyle,
  AndroidCategory,
  TriggerType,
} from '@notifee/react-native';

export async function scheduleDoseAlarm(dose: {
  id: string;
  name: string;
  dosage: string;
  instruction: string;
  timeText: string;
  imageUrl?: string;
  timestamp: number;
  channelId: string;
}) {
  await notifee.createTriggerNotification(
    {
      id: `dose_${dose.id}`,
      title: `${dose.name}`,
      body: `${dose.dosage} • ${dose.instruction} • ${dose.timeText}`,
      data: { doseId: dose.id, actionType: 'DOSE_ALARM' },
      android: {
        channelId: dose.channelId,
        importance: AndroidImportance.HIGH,
        category: AndroidCategory.ALARM,
        largeIcon: dose.imageUrl,
        style: dose.imageUrl
          ? { type: AndroidStyle.BIGPICTURE, picture: dose.imageUrl }
          : undefined,
        pressAction: { id: 'default' },
        actions: [
          { title: '✓ Take', pressAction: { id: 'TAKE_DOSE' } },
          { title: '✕ Skip', pressAction: { id: 'SKIP_DOSE' } },
        ],
      },
    },
    {
      type: TriggerType.TIMESTAMP,
      timestamp: dose.timestamp,
      alarmManager: { allowWhileIdle: true },
    }
  );
}
```

---

## 5. Custom Alarm Tunes & Notification Channel Best Practices

Because Android 8.0+ locks a Notification Channel's sound upon creation, updating a channel ID in place will not change its ringtone. Implement the following channel management pattern:

1. **Bundle Default Custom Sounds in `res/raw`:**
   - Place lowercase `.mp3` / `.wav` files in `android/app/src/main/res/raw/` (e.g., `caretracker_alarm.mp3` as the default medicine alarm tune, `loud_bell.mp3` for heavy sleepers, and `soft_chime.mp3` for 5-minute pre-reminders).
   - Reference filenames without extensions in Notifee (`sound: 'caretracker_alarm'`).
2. **Dynamic Channel Versioning on Sound Change:**
   - Persist the user's selected sound key in `AsyncStorage` (default: `'caretracker_alarm'`).
   - When changed in **Settings → Alarm & Sound**:
     1. Delete the previous channel: `await notifee.deleteChannel(oldChannelId)`
     2. Create a new channel keyed to the sound name: `dose_alarm_<soundKey>`
     3. Re-schedule active triggers with the new `channelId`.
3. **Separate Channels by Alert Urgency:**
   - `dose_alarm_<soundKey>` (`AndroidImportance.HIGH`, `AndroidCategory.ALARM`, custom alarm tune) → Exact medicine due time.
   - `dose_pre_reminder` (`AndroidImportance.DEFAULT`, gentle chime) → 5-minute early reminder.
   - `caretaker_alerts` (`AndroidImportance.HIGH`, urgent alert tone) → Skipped/missed dose pushes from Firebase FCM.
4. **Settings Screen Controls:**
   - **Test Alarm Button:** Triggers `notifee.displayNotification(...)` immediately so users can verify volume and tone.
   - **System Sound Settings Shortcut:** Calls `await notifee.openNotificationSettings(currentChannelId)` so users can also pick custom ringtones from local phone storage.

---

## 6. Step-by-Step Implementation Plan

### Step 1: Firebase Project Setup
1. Create project `CareTracker` in **Firebase Console** and register the Android app (`com.caretracker.app`).
2. Place `google-services.json` inside `android/app/`.
3. Generate debug/release SHA-1 fingerprints (`cd android && ./gradlew signingReport`) and add them to Firebase Project Settings.
4. Enable **Authentication → Sign-in method → Google** (keep Phone SMS disabled).
5. Download the **Firebase Admin SDK Service Account JSON** (`Project Settings → Service Accounts`) for the Node.js backend.

### Step 2: Backend & Frontend Authentication
* **User Schema Fields:**
  * `email` (String, unique, required)
  * `authProvider` (`'google'` | `'email'`)
  * `phone` (String, optional — contact number only, no OTP)
  * `fcmTokens` (`String[]` — supports multi-device caretaker/patient logins)
  * `otpHash` & `otpExpiresAt` (for optional Nodemailer email OTP)
* **Frontend:** Install `@react-native-firebase/app`, `@react-native-firebase/auth`, and `@react-native-google-signin/google-signin`. Exchange Google `idToken` at `POST /api/auth/google` for an app JWT and sync the device `fcmToken`.
* **Backend:** Verify `idToken` via `admin.auth().verifyIdToken(idToken)`. Implement `POST /api/auth/send-otp` and `POST /api/auth/verify-otp` with `Nodemailer` as a secondary email login/recovery fallback.

### Step 3: Patient Local Alarms (`@notifee/react-native`)
* Add `SCHEDULE_EXACT_ALARM`, `USE_EXACT_ALARM`, and `VIBRATE` to `AndroidManifest.xml`.
* On medicine create/update/sync, schedule two `TimestampTrigger` alarms per daily dose:
  1. `scheduledTime - 5 minutes` on `dose_pre_reminder`.
  2. `scheduledTime` on `dose_alarm_<soundKey>` with `✓ Take` and `✕ Skip` actions.
* Handle `TAKE_DOSE` and `SKIP_DOSE` in `notifee.onBackgroundEvent` (in `index.js`) to call the API and dismiss the notification immediately.

### Step 4: Caretaker Skip & Missed-Dose Push Alerts (`FCM`)
* Install `@react-native-firebase/messaging`, register `messaging().getToken()` and `messaging().onTokenRefresh()` to `POST /api/users/fcm-token`.
* **Instant Skip Alert (`POST /api/doses/skip`):** Update dose to `SKIPPED` and call `admin.messaging().sendEachForMulticast(...)` (`priority: 'high'`) to all linked caretakers (`"Dose Skipped Alert: [Patient] skipped [Medicine] ([Time])."`).
* **Automated Missed Alert (`node-cron`):** Run every 5 minutes checking for `status === 'PENDING'` where `scheduledTime <= now - 15 mins` and `missedAlertSent === false`; set `missedAlertSent = true` and send a high-priority FCM alert to caretakers.

### Step 5: Place-Based Reminders (`Geofencing`)
* Install `expo-location` and `expo-task-manager`.
* Register saved locations (*Home*, *Clinic*) with a **150m radius** via `Location.startGeofencingAsync('MEDICINE_GEOFENCE', regions)`.
* Inside `TaskManager.defineTask('MEDICINE_GEOFENCE', ...)`, on `GeofencingEventType.Enter`, check local storage for pending doses linked to that location and fire an immediate Notifee notification.

---

## 7. Suggested 4-Day Build Sequence

1. **Day 1:** Firebase setup + Google Sign-In flow + Nodemailer OTP backend endpoints.
2. **Day 2:** Notifee channels, custom `res/raw` alarm sounds, 5-min-before & exact-time triggers, and background `Take`/`Skip` handlers.
3. **Day 3:** FCM device token sync + `firebase-admin` skip push alerts + `node-cron` 15-minute missed-dose detector.
4. **Day 4:** Geofencing task for place-based reminders + end-to-end testing on two physical Android devices (Patient + Caretaker).