# Phase 3: Caretaker Real-Time Push Notification Engine (FCM)

> **Parent Index:** [phases.md](file:///c:/KrisanTec%20Mobile/CareTracker/documents/Authentication%20files/phases.md)  
> **Source Specification:** [caretracker_auth_notification_technical_spec.md](file:///c:/KrisanTec%20Mobile/CareTracker/documents/Authentication%20files/caretracker_auth_notification_technical_spec.md)  
> **Priority:** P0 (Mandatory)  
> **Status:** `Not Started`  
> **Depends On:** [Phases 1 & 2](file:///c:/KrisanTec%20Mobile/CareTracker/documents/Authentication%20files/phase_1_2_firebase_and_auth.md)  

---

## Objective

Immediately notify family caretakers on their personal devices whenever a patient skips or misses a medication dose, using Firebase Cloud Messaging (`FCM`) at ₹0/month.

---

## Action Items

1. **Mobile FCM Token Sync (`@react-native-firebase/messaging`):**
   - [ ] Install `@react-native-firebase/app` and `@react-native-firebase/messaging`.
   - [ ] Request notification permission on app startup (`POST_NOTIFICATIONS` on Android 13+).
   - [ ] Obtain device token via `messaging().getToken()`.
   - [ ] Send token to backend via `POST /v1/users/fcm-token` upon login and on `messaging().onTokenRefresh()`.
   - [ ] On user logout or account switch, revoke the device token from `fcmTokens` on the backend to prevent cross-account push leakage.

2. **Backend Push Dispatcher (`backend/src/modules/notification/push.service.ts`):**
   - [ ] Create helper `sendCaretakerAlert({ patientId, title, body, data })`:
     - Query all active `PatientCaretaker` records for the patient where `status: ACTIVE`.
     - Collect all valid `fcmTokens` belonging to linked caretaker `User` accounts.
     - Dispatch via `firebase-admin.messaging().sendEachForMulticast(...)` with high-priority Android config:
       ```json
       {
         "android": {
           "priority": "high",
           "notification": {
             "channelId": "caretaker_alerts",
             "sound": "caretracker_alert",
             "color": "#2563EB"
           }
         }
       }
       ```
     - Prune invalid/unregistered FCM tokens returned by Firebase response.

3. **Instant Dose Skip Trigger (`POST /v1/doses/:id/skip`):**
   - [ ] When a patient marks a dose as skipped (from app or lock-screen action):
     - Update dose status to `SKIPPED`.
     - Backend immediately fires FCM alert to all linked caretakers:
       - **Title:** `⚠️ Medicine Skipped: ${patientName}`
       - **Body:** `${patientName} skipped ${medicineName} (${timeText}). Reason: ${reason || 'Not specified'}`.

4. **Caretaker Background Push Handler:**
   - [ ] Register `messaging().setBackgroundMessageHandler` in `mobile/index.js` to show heads-up notification even if the caretaker's app is closed or killed.

---

## Privacy & Compliance Guardrails
- [ ] **Data Minimization:** Notification payloads sent over FCM contain only patient first name and medicine label (never embed sensitive diagnostic details or private notes).

---

## Verification Checklist
- [ ] Device FCM token is registered in `users.fcm_tokens` upon login.
- [ ] Token refresh updates the backend automatically.
- [ ] Skipping a dose on Patient device delivers a high-priority heads-up push to Caretaker device within seconds (foreground, background, and killed states).
- [ ] Logging out removes the current device token from `users.fcm_tokens`.
