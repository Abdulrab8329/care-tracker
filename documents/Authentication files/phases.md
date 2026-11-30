# CareTracker — Authentication & Notification System Master Plan

> **Document Name:** `phases.md` (Master Index, Architecture & Progress Tracker)  
> **Source Specification:** [caretracker_auth_notification_technical_spec.md](file:///c:/KrisanTec%20Mobile/CareTracker/documents/Authentication%20files/caretracker_auth_notification_technical_spec.md)  
> **Target Stack:** React Native CLI 0.88.1 (React 19, Android First) + Node.js/Express (Vercel Serverless) + Neon PostgreSQL (Prisma) + Firebase (Auth & FCM) + `@notifee/react-native`  
> **Operating Cost:** **₹0 / month** (100% Free Tier: Firebase Spark + Notifee / Android `AlarmManager` + `cron-job.org`)  

---

## Phase Files (Track Progress Here)

This roadmap is split into focused phase documents for clear tracking:

| File | Phases Covered | Priority | Est. Effort | Status |
| :--- | :--- | :--- | :--- | :--- |
| [phase_1_2_firebase_and_auth.md](file:///c:/KrisanTec%20Mobile/CareTracker/documents/Authentication%20files/phase_1_2_firebase_and_auth.md) | **Phase 1:** Firebase & Android Credentials<br>**Phase 2:** Google Sign-In + Optional Contact Phone | P0 (Mandatory) | 1.5 Days | `Not Started` |
| [phase_3_caretaker_fcm_push.md](file:///c:/KrisanTec%20Mobile/CareTracker/documents/Authentication%20files/phase_3_caretaker_fcm_push.md) | **Phase 3:** Caretaker Real-Time Push Alerts (FCM) | P0 (Mandatory) | 1 Day | `Not Started` |
| [phase_4_offline_patient_alarms.md](file:///c:/KrisanTec%20Mobile/CareTracker/documents/Authentication%20files/phase_4_offline_patient_alarms.md) | **Phase 4:** Offline Patient Alarms & Lock-Screen Actions (Notifee) | P0 (Mandatory) | 1–1.5 Days | `Not Started` |
| [phase_5_6_7_automation_geofencing_qa.md](file:///c:/KrisanTec%20Mobile/CareTracker/documents/Authentication%20files/phase_5_6_7_automation_geofencing_qa.md) | **Phase 5:** 15-Min Missed-Dose Cron (`cron-job.org`)<br>**Phase 6:** Place-Based Geofencing Reminders<br>**Phase 7:** Multi-Device QA & OEM Battery Hardening | P1 (High: 5, 7)<br>P2 (Secondary: 6) | 2–3 Days | `Not Started` |

> **Total Estimated Production-Ready Implementation:** ~6 Days at ₹0 Ongoing Infrastructure Cost.

---

## 1. Executive Summary & Stack Compatibility

CareTracker is an elderly-centric, multi-patient medication management and family adherence application. To achieve **100% notification reliability** without ongoing monthly SaaS overhead, this plan implements a zero-cost hybrid architecture:

| System Component | Technology | Target Cost | Core Responsibility |
| :--- | :--- | :--- | :--- |
| **Primary Authentication** | `@react-native-google-signin/google-signin` + `firebase-admin` | **₹0 / mo** | One-tap native Android Google Sign-In + optional contact phone number (no SMS/DLT or email OTP needed). |
| **Patient Exact Alarms** | `@notifee/react-native` (using Android `AlarmManager`) | **₹0 / mo** | Cleanly replaces legacy Kotlin `AlarmScheduler`/`AlarmReceiver` to prevent duplicate alarms; handles offline alarms, 5-min pre-reminders, custom `res/raw` sounds, BigPicture medicine photos, and lock-screen Take/Skip buttons. |
| **Caretaker Push Alerts** | Firebase Cloud Messaging (`FCM` via `@react-native-firebase/messaging` & `firebase-admin`) | **₹0 / mo** | Cross-device instant push to caretakers when a patient skips or misses a dose. |
| **Missed-Dose Scanner** | `cron-job.org` (every 5 mins) → Secured `/v1/cron/check-missed-doses` + PostgreSQL | **₹0 / mo** | Serverless-compatible 5-minute external cron trigger (bypassing Vercel Hobby's daily cron limit) to flag unconfirmed doses and alert family members. |
| **Geofenced Reminders** | Native Android Geofencing / Location Provider | **₹0 / mo** | On-device GPS perimeter triggers when arriving Home or at Clinic. |

---

## 2. Architectural Decisions & Trade-offs

### 2.1 Google Sign-In + Optional Contact Phone vs. SMS/Email OTP
* **Problem with SMS:** In India, SMS requires TRAI DLT registration (₹2,500–₹5,000 upfront + per-SMS fees) and suffers 30–60s delivery delays.
* **Best Solution:** One-tap Google Sign-In (`@react-native-google-signin/google-signin`) with zero OTP friction for elderly users, plus an optional unverified `phoneE164` contact field in profile/onboarding.

### 2.2 Replacing Old Kotlin AlarmScheduler/AlarmReceiver with Notifee
* **Problem:** Running legacy Kotlin `AlarmScheduler`/`AlarmReceiver`/`BootReceiver` alongside Notifee causes duplicate alarms for the same dose.
* **Best Solution:** Remove/disable legacy Kotlin alarm firing and route all dose scheduling through `@notifee/react-native`. Retain `AlarmBridgeModule`'s `SharedPreferences` (`setItem`, `getItem`, `removeItem`) and permission/battery optimization helpers.

### 2.3 External Free Cron (`cron-job.org`) vs. Vercel Cron / `node-cron`
* **Constraints:** In-memory `node-cron` does not survive Vercel Serverless spindown, and Vercel Hobby only permits daily crons (not `*/5 * * * *`).
* **Best Solution:** Expose `GET`/`POST /v1/cron/check-missed-doses` protected by `Authorization: Bearer ${CRON_SECRET}` and trigger it every 5 minutes via `cron-job.org` (free).

### 2.4 Geofencing: Expo Modules vs. Native Android Geofencing in Bare RN
* **Constraint:** CareTracker is a Bare React Native CLI 0.88.1 (React 19) app; installing Expo unimodules adds unnecessary Gradle complexity.
* **Best Solution:** Complete Phases 1–5 first; for Phase 6, use `react-native-geolocation-service` or lightweight native Android `GeofencingClient` + Notifee.

---

## 3. Component Architecture & Data Flow

```
                                      ┌──────────────────────────────────────────────┐
                                      │           GOOGLE IDENTITY SERVICES           │
                                      │       (OAuth 2.0 / Native Google Play)       │
                                      └──────────────────────┬───────────────────────┘
                                                             │ 1. User taps "Google Login"
                                                             │    Returns idToken
                                                             ▼
┌────────────────────────────────────────────────────────────────────────────────────┐
│                             CARETRACKER MOBILE APP                                 │
│                                                                                    │
│  ┌─────────────────────────┐  2. POST /v1/auth/google   ┌────────────────────────┐ │
│  │     Authentication      ├───────────────────────────►│  Backend API Server   │ │
│  │ (Google Sign-In +       │◄───────────────────────────┤  (Express on Vercel)   │ │
│  │  Optional Phone)        │ 3. Issues JWT & User      └───────────┬────────────┘ │
│  └───────────┬─────────────┘                                        │              │
│              │                                                      │              │
│  4. Saves FCM Token via                                             │ 5. Dispatches│
│     POST /v1/users/fcm-token                                        │    FCM Push  │
│              │                                                      ▼              │
│              ▼                                        ┌──────────────────────────┐ │
│  ┌─────────────────────────┐                          │ Firebase Cloud Messaging │ │
│  │  @notifee/react-native  │                          │          (FCM)           │ │
│  │   (Single Alarm Engine  │                          └─────────────┬────────────┘ │
│  │    via AlarmManager)    │                                        │              │
│  └───────────┬─────────────┘                                        │ 6. High-Pri  │
│              │ (Offline / Zero Data)                                │    Alert     │
│              ▼                                                      ▼              │
│  ┌─────────────────────────┐                          ┌──────────────────────────┐ │
│  │  Patient Local Alarms   │                          │ Caretaker Real-Time Push │ │
│  │ • 5-min pre-reminder    │                          │ • "Azeem skipped Pyrimol"│ │
│  │ • Exact alarm with tune │                          │ • "Azeem missed morning  │ │
│  │ • BigPicture photo      │                          │    Paracetamol dose"     │ │
│  │ • Lock-screen Take/Skip │                          └──────────────────────────┘ │
│  └─────────────────────────┘                                                       │
└────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Security, Privacy & Health Compliance Checklist

- **Zero Plaintext Tokens:** All refresh tokens stored hashed with SHA-256; Google `idToken` validated cryptographically via Google/Firebase public certs.
- **HIPAA & DPDP Data Minimization:** Notification payloads sent over FCM contain only patient first name and medicine label. Sensitive diagnostic details or notes are never embedded in push payloads.
- **Image URL Security:** Medicine photo URLs in notifications point to authenticated Cloudinary / S3 CDN assets.
- **FCM Token Hygiene:** On user logout or account switch, device tokens are revoked from `fcmTokens` array on the backend to prevent cross-account push leakage.
- **Cron Endpoint Protection:** `/v1/cron/check-missed-doses` rejects all requests lacking a valid `Authorization: Bearer ${CRON_SECRET}` header.
