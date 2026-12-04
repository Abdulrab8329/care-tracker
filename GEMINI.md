# MedTracker (CareTracker) — Codebase Index

Monorepo for **MedTracker**, a family medication reminder & caretaker tracking app (React Native Android + Node/Express/Prisma backend). Public branding is `MedTracker`; internal package/repo names remain `CareTracker` / `com.caretrackermobile`.

## Backend (`backend/`)
- `backend/prisma/schema.prisma`: PostgreSQL schema (`User`, `RefreshToken`, `Patient`, `PatientInvitation`, `PatientCaretaker`, `DevicePatientAlarm`, `Medicine`, `Schedule`, `DoseEvent`, `AuditLog`).
- `backend/src/app.ts`: Express app setup (Helmet, CORS, correlation ID, JSON limits, route mounting under `/v1/*` and `/privacy`, `/terms`).
- `backend/src/config/env.ts`: Zod-validated environment variables (`DATABASE_URL`, `JWT_SECRET`, `CLOUDINARY_*`, `FIREBASE_*`, `CRON_SECRET`).
- `backend/src/config/cloudinary.ts`: Signed Cloudinary upload parameters, verification, and asset deletion (`caretracker/medicines`).
- `backend/src/routes/health.ts`: Health check routes (`/health`, `/v1/health`).
- `backend/src/routes/legal.routes.ts`: Server-rendered HTML pages for `GET /privacy` and `GET /terms`.
- `backend/src/modules/auth/`: `auth.routes.ts`, `auth.controller.ts`, `auth.service.ts`, `auth.types.ts` — Google/Firebase ID token login, OTP/invite registration, JWT refresh rotation, `PATCH /v1/users/me`, `DELETE /v1/users/me`, and FCM token registration.
- `backend/src/modules/patient/`: `patient.routes.ts` — Patient CRUD, caretaker management, and per-device alarm preferences (`DevicePatientAlarm`).
- `backend/src/modules/medicine/`: `medicine.routes.ts` — Versioned medicines, schedules, and Cloudinary photo confirmation.
- `backend/src/modules/dose/`: `dose.routes.ts`, `doseCron.controller.ts` — Today's doses, take/skip/snooze/bulk confirm, and `GET|POST /v1/cron/check-missed-doses` (secured by `CRON_SECRET`).
- `backend/src/modules/invitation/`: `invitation.routes.ts`, `invitation.schema.ts` — Email-bound (`invitedEmail`) & code-based family invites (`GET /v1/invites/pending`, `POST /v1/invites/accept`).
- `backend/src/modules/notification/push.service.ts`: Firebase Admin FCM push alerts to family caretakers on skipped/missed doses.

## Mobile (`mobile/`)
- `mobile/index.js`: App entry; registers `notifee.onBackgroundEvent` (lock-screen Take/Skip/Snooze) and Firebase `setBackgroundMessageHandler`.
- `mobile/App.tsx`: Root component wrapping `SafeAreaProvider` and `RootNavigator`.
- `mobile/src/navigation/RootNavigator.tsx`: Auth/main tab shell, pending email invite banner, `AppState` offline queue flush, exact-alarm permission prompt, and auto-sync trigger.
- `mobile/src/store/useAuthStore.ts`: Auth state (`loginWithGoogle`, `logout`, `deleteAccount`, token/user persistence).
- `mobile/src/store/usePatientStore.ts`: Patients, medicines, `todayDoses` state, `PersistentStorage` offline cache (`offline_cached_patients_v1`, `offline_cached_today_doses_v1`), and offline dose action queueing.
- `mobile/src/services/api/`:
  - `apiClient.ts`: Axios instance (`DEFAULT_BASE_URL` on Vercel, `API_HOST`), Bearer auth & 401 refresh queue.
  - `authService.ts`, `patientService.ts`, `medicineService.ts`, `doseService.ts`, `invitationService.ts`, `tokenStorage.ts`.
- `mobile/src/services/notifications/`:
  - `notifeeAlarmService.ts`: `@notifee/react-native` alarm/pre-reminder channels (`IMPORTANCE_HIGH`, `VISIBILITY_PUBLIC`, `bypassDnd`, `loopSound`, `CATEGORY_ALARM`, `fullScreenAction`, `BIGTEXT`).
  - `alarmSyncEngine.ts`: Syncs eligible patient doses to Notifee triggers, guards against wiping alarms on empty/offline fetches, caches `offline_scheduled_alarms_v1`.
  - `alarmActionHandler.ts`: Handles lock-screen `TAKE_DOSE`, `SKIP_DOSE`, `SNOOZE_10M`, updates local store/cache immediately, and queues/flushes offline API calls (`offline_dose_action_queue_v1`).
  - `nativeAlarmService.ts`: JS bridge to Kotlin `AlarmBridgeModule` (permissions, ringtone stop, time picker).
  - `ringtonePickerService.ts`, `fcmService.ts`.
- `mobile/src/screens/`:
  - `auth/`: `PhoneLoginScreen.tsx`, `OtpVerificationScreen.tsx`, `InvitationLoginScreen.tsx`, `OnboardingScreen.tsx`.
  - `today/`: `TodayScreen.tsx`.
  - `medicines/`: `MedicinesScreen.tsx`.
  - `family/`: `FamilyScreen.tsx`.
  - `history/`: `HistoryScreen.tsx`.
  - `health/`: `AlarmHealthScreen.tsx` (exports `ProfileScreen` — ringtone, per-patient device alarm toggles, legal links, sign out, delete account).
- `mobile/src/components/`: `medicine/MedicineFormModal.tsx`, `patient/PatientFormModal.tsx`, `notifications/AlarmToneSetupModal.tsx`, `navigation/TopPatientBar.tsx`, `navigation/BottomTabBar.tsx`.

## Android Native (`mobile/android/`)
- `mobile/android/app/src/main/AndroidManifest.xml`: Permissions (`POST_NOTIFICATIONS`, `SCHEDULE_EXACT_ALARM`, `RECEIVE_BOOT_COMPLETED`, `USE_FULL_SCREEN_INTENT`, `REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`), `MainActivity` (`showWhenLocked`, `turnScreenOn`), and `BootReceiver`.
- `mobile/android/app/build.gradle`: Signing config (`signingConfigs.release` via Gradle properties), `com.caretrackermobile` namespace/appId.
- `mobile/android/app/src/main/java/com/caretrackermobile/`:
  - `MainActivity.kt`: Enables `setShowWhenLocked(true)` and `setTurnScreenOn(true)` for lock-screen alarm wakeups.
  - `alarm/AlarmBridgeModule.kt`, `AlarmBridgePackage.kt`, `AlarmScheduler.kt`, `AlarmStorage.kt`, `AlarmData.kt`, `BootReceiver.kt`, `RingtonePickerModule.kt`, `RingtonePickerPackage.kt`.
