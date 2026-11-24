# CareTracker — Complete Development & Launch Phases Plan (100 DAU Production Release)

**Document Name:** `phases.md`  
**Target Release:** Production Android Application with Integrated Real Backend  
**Target Pilot Scale:** ~100 Daily Active Users (DAU) (~10–20 Peak Concurrent Users)  
**Mobile Stack:** Bare React Native CLI v0.88.1, React 19, TypeScript, Android First  
**Backend Stack:** Node.js, Express.js, TypeScript, PostgreSQL 16, Prisma ORM, Modular Monolith  
**Authentication:** Mobile Number (E.164) + OTP, JWT Access Token (15m) + Rotating Refresh Token (30d)  
**Status:** Approved Master Roadmap — Planning & Architecture Specification  

---

## Table of Contents
1. [Architectural Principles & Core Decisions](#1-architectural-principles--core-decisions)
2. [Design System & UI Standards](#2-design-system--ui-standards)
3. [Database Architecture, Relationships & Data Ownership](#3-database-architecture-relationships--data-ownership)
4. [Recurrence Engine Specification](#4-recurrence-engine-specification)
5. [Dose Status Transitions & Lazy Reconciliation](#5-dose-status-transitions--lazy-reconciliation)
6. [Offline Idempotency & Conflict Resolution](#6-offline-idempotency--conflict-resolution)
7. [Device-Specific Alarm Preferences](#7-device-specific-alarm-preferences)
8. [Account Deletion, Shared Ownership & Retention Rules](#8-account-deletion-shared-ownership--retention-rules)
9. [Android Alarm Testing & OS Boundary Realities](#9-android-alarm-testing--os-boundary-realities)
10. [Standardized API Specifications](#10-standardized-api-specifications)
11. [Complete Phased Roadmap (Phases 0 to 10)](#11-complete-phased-roadmap)
12. [Realistic Load Testing & Performance Targets](#12-realistic-load-testing--performance-targets)
13. [Timeline & Parallel Execution Mapping](#13-timeline--parallel-execution-mapping)
14. [Pre-Launch Production Readiness Checklist](#14-pre-launch-production-readiness-checklist)

---

## 1. Architectural Principles & Core Decisions

1. **Mandatory Real Backend from Launch:** The production pilot runs against a live Node.js/Express modular monolith, PostgreSQL database via Prisma ORM, and authenticated REST APIs. Mock data is permitted strictly as an internal developer harness during early screen wiring and is never a launch dependency.
2. **Alarm Isolation (Never Merge Patients):** An account can manage multiple patients, but medicine schedules belonging to different patients **never** merge into a single reminder. If Patient A and Patient B both have medicines at 8:00 AM, the device fires two distinct notifications displaying the respective patient's name, avatar color, and specific medicines.
3. **Local-First Reliability:** The backend is the central source of truth for medicines and schedules. The mobile app synchronizes a **4-day rolling window** of doses into local storage (MMKV) and schedules native Android alarms. Reminders fire even if the device is offline, in Airplane Mode, or if the server is temporarily unreachable.
4. **Historical Data Preservation:** Historical dose events are medical records. Schedule edits, medicine discontinuations, and profile deletions **never** delete past or confirmed dose records. Foreign keys referencing historical dose events use `ON DELETE RESTRICT` (or `NO ACTION`), preventing cascading deletions.
5. **No Medical Advice:** The app only reminds and tracks. It never suggests dosages, drug alternatives, or diagnoses. Disclaimers are prominent throughout onboarding and settings.
6. **No Unnecessary Infrastructure:** Designed efficiently for 100 Daily Active Users. No Redis, BullMQ, complex microservices, or external queue clusters. Lazy reconciliation on sync/query handles missed doses without requiring background worker daemons.

---

## 2. Design System & UI Standards

CareTracker enforces a clean, highly accessible, elderly-friendly design language with touch targets $\ge 48\,\text{dp}$ and typography $\ge 16\,\text{sp}$ for primary body elements.

### 2.1 Color Tokens
- **Primary Blue:** `#2563EB` (Action buttons, active tabs, brand headers)
- **Primary Pressed:** `#1D4ED8`
- **Light Blue / Surface Soft:** `#EFF6FF` (Selected chips, soft badges)
- **Background:** `#F8FAFC` (App scaffold background)
- **Card Background:** `#FFFFFF` (Surface elevation)
- **Border:** `#E2E8F0` (Card borders, dividers)
- **Main Text:** `#1E293B` (Headings, primary labels)
- **Secondary Text:** `#64748B` (Subtitles, metadata, timestamps)
- **Muted Text:** `#94A3B8` (Placeholders, disabled text)

### 2.2 Status Indicators (Paired Color + Icon + Label)
Never rely on color alone to convey dose status:
- **Taken (On Time):** `#16A34A` (Green) + Checkmark Icon
- **Due Now:** `#2563EB` (Primary Blue) / `#D97706` (Amber) + Clock Icon
- **Taken (Late):** `#D97706` (Amber) + Alert Circle Icon + "Taken (Late)" label
- **Missed:** `#DC2626` (Red) + X Circle Icon + "Missed" label
- **Skipped:** `#64748B` (Muted Slate) + Minus Circle Icon + "Skipped" label
- **Upcoming:** `#64748B` (Slate) + Calendar Icon

### 2.3 Distinct Patient Avatars (Safe From Status Colors)
Used to identify family members across the top profile switcher and dose cards:
- `#6C5CE7` (Purple) · `#FF7A59` (Coral) · `#00A6A6` (Teal) · `#E84393` (Pink) · `#0284C7` (Sky Blue) · `#8D6E63` (Warm Brown)

---

## 3. Database Architecture, Relationships & Data Ownership

The PostgreSQL database uses Prisma ORM. Foreign key constraints strictly preserve historical integrity. Cascading deletes are forbidden on medical history.

```mermaid
erDiagram
    users ||--o{ patient_caretakers : "links"
    users ||--o{ patient_invitations : "issues"
    users ||--o{ patient_invitations : "redeems"
    patients ||--o{ patient_invitations : "targets"
    patients ||--o{ patient_caretakers : "has"
    patients ||--o{ medicines : "owns (RESTRICT)"
    medicines ||--o{ schedules : "has (RESTRICT)"
    patients ||--o{ dose_events : "tracks (RESTRICT)"
    medicines ||--o{ dose_events : "references (RESTRICT)"
    schedules ||--o{ dose_events : "generates (RESTRICT)"
    users ||--o{ device_tokens : "registers"
    device_tokens ||--o{ device_patient_alarms : "configures"
    patients ||--o{ device_patient_alarms : "targets"
    users ||--o{ audit_logs : "records"
```

### 3.1 Relational Schema & Integrity Rules

#### 1. `users`
Represents an individual with a verified or pilot-registered mobile number.
- `id`: UUID (Primary Key)
- `phone_e164`: VARCHAR(20) UNIQUE NOT NULL (e.g. `+919876543210`)
- `name`: VARCHAR(100) NULL
- `is_phone_verified`: BOOLEAN NOT NULL DEFAULT FALSE (True for OTP-verified users, False for invitation-code onboarded users)
- `phone_verified_at`: TIMESTAMPTZ NULL
- `created_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()
- `last_login_at`: TIMESTAMPTZ NULL
- `deleted_at`: TIMESTAMPTZ NULL (Soft delete)

#### 2. `patients`
Represents an individual receiving care.
- `id`: UUID (Primary Key)
- `name`: VARCHAR(100) NOT NULL
- `birth_year`: INT NULL
- `colour`: VARCHAR(10) NOT NULL (Avatar badge color)
- `timezone`: VARCHAR(50) NOT NULL DEFAULT 'Asia/Kolkata'
- `created_by_user_id`: UUID NOT NULL REFERENCES `users(id)` ON DELETE RESTRICT
- `created_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()
- `deleted_at`: TIMESTAMPTZ NULL (Soft delete)

#### 3. `patient_caretakers`
Governs active and historic access rights between user accounts and patient profiles.
- `id`: UUID (Primary Key)
- `patient_id`: UUID NOT NULL REFERENCES `patients(id)` ON DELETE RESTRICT
- `user_id`: UUID NULL REFERENCES `users(id)` ON DELETE SET NULL (Null while legacy invite is pending or if user deleted)
- `invited_phone_e164`: VARCHAR(20) NULL
- `relation`: VARCHAR(20) NOT NULL CHECK (`relation` IN ('self', 'mother', 'father', 'spouse', 'child', 'sibling', 'caregiver', 'other'))
- `status`: VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (`status` IN ('pending', 'active', 'revoked'))
- `created_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()
- `updated_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()
- **Constraint:** UNIQUE (`patient_id`, `user_id`)

#### 3b. `patient_invitations` (Phase 3B - Dedicated Invitation Model)
Manages the lifecycle of single-use, time-bounded invitation codes completely separated from active caretaker links.
- `id`: UUID (Primary Key)
- `patient_id`: UUID NOT NULL REFERENCES `patients(id)` ON DELETE RESTRICT
- `inviter_user_id`: UUID NOT NULL REFERENCES `users(id)` ON DELETE RESTRICT (Caretaker who generated code)
- `invite_code_hash`: VARCHAR(64) UNIQUE NOT NULL (SHA-256 hash of uppercase alphanumeric code, e.g. `CT-8K4P-92MX`)
- `invited_phone_e164`: VARCHAR(20) NULL (If set, strictly enforces exact phone match on redemption)
- `relation`: VARCHAR(20) NOT NULL DEFAULT 'other' (Relation granted to invitee upon acceptance)
- `status`: VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (`status` IN ('pending', 'accepted', 'expired', 'revoked'))
- `expires_at`: TIMESTAMPTZ NOT NULL (NOW() + 24 Hours)
- `accepted_by_user_id`: UUID NULL REFERENCES `users(id)` ON DELETE SET NULL
- `accepted_at`: TIMESTAMPTZ NULL
- `failed_attempts`: INT NOT NULL DEFAULT 0 (Anti-brute-force defense)
- `created_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()
- `updated_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()
- **Index:** `invite_code_hash` (Unique), (`patient_id`, `status`), `expires_at`

#### 4. `medicines`
- `id`: UUID (Primary Key)
- `patient_id`: UUID NOT NULL REFERENCES `patients(id)` ON DELETE RESTRICT
- `name`: VARCHAR(150) NOT NULL (e.g., "Metformin 500mg")
- `type`: VARCHAR(20) NOT NULL CHECK (`type` IN ('tablet', 'capsule', 'syrup', 'drops', 'injection', 'other'))
- `strength_text`: VARCHAR(50) NULL (e.g., "500 mg")
- `food_instruction`: VARCHAR(20) NOT NULL DEFAULT 'none' CHECK (`food_instruction` IN ('none', 'before', 'after', 'with'))
- `prescribed_by`: VARCHAR(100) NULL (Doctor name)
- `clinic_name`: VARCHAR(100) NULL (Clinic name)
- `notes`: TEXT NULL
- `start_date`: DATE NOT NULL
- `end_date`: DATE NULL
- `status`: VARCHAR(20) NOT NULL DEFAULT 'active' CHECK (`status` IN ('active', 'discontinued'))
- `discontinued_at`: TIMESTAMPTZ NULL
- `created_by_user_id`: UUID NOT NULL REFERENCES `users(id)` ON DELETE RESTRICT
- `created_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()
- `updated_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()

#### 5. `schedules`
- `id`: UUID (Primary Key)
- `medicine_id`: UUID NOT NULL REFERENCES `medicines(id)` ON DELETE RESTRICT
- `time_of_day`: VARCHAR(5) NOT NULL (HH:mm format, e.g. "08:00")
- `dose_amount`: DECIMAL(5,2) NOT NULL (e.g. 1.0, 0.5, 5.0)
- `dose_unit`: VARCHAR(20) NOT NULL (e.g. "tablet", "capsule", "ml")
- `repeat_type`: VARCHAR(20) NOT NULL DEFAULT 'daily' CHECK (`repeat_type` IN ('daily', 'weekdays', 'every_n_days'))
- `weekdays`: INT[] NULL (Array of integers 0..6 where 0=Sunday)
- `every_n_days`: INT NULL (e.g., 2 for alternate days)
- `anchor_date`: DATE NULL (Required starting anchor for interval calculations)
- `starts_on`: DATE NOT NULL
- `ends_on`: DATE NULL (Closed schedules have `ends_on <= CURRENT_DATE`)
- `created_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()

#### 6. `dose_events`
The historical and upcoming ledger of every scheduled dose instance.
- `id`: UUID (Primary Key)
- `patient_id`: UUID NOT NULL REFERENCES `patients(id)` ON DELETE RESTRICT
- `medicine_id`: UUID NOT NULL REFERENCES `medicines(id)` ON DELETE RESTRICT
- `schedule_id`: UUID NOT NULL REFERENCES `schedules(id)` ON DELETE RESTRICT
- `scheduled_at`: TIMESTAMPTZ NOT NULL (UTC timestamp of scheduled dose)
- `status`: VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (`status` IN ('pending', 'taken', 'skipped', 'missed', 'cancelled'))
- `acted_at`: TIMESTAMPTZ NULL (When user tapped Taken or Skipped)
- `is_late`: BOOLEAN NOT NULL DEFAULT FALSE (True if confirmed after grace period)
- `marked_by_user_id`: UUID NULL REFERENCES `users(id)` ON DELETE SET NULL
- `marked_by_name_snapshot`: VARCHAR(100) NULL (Preserves actor name even if account is later deleted)
- `medicine_name_snapshot`: VARCHAR(150) NOT NULL (Preserved historical prescription)
- `dose_snapshot`: VARCHAR(50) NOT NULL (e.g., "1 tablet")
- `last_client_op_id`: UUID NULL (For offline idempotency)
- `created_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()
- `updated_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()
- **Constraint:** UNIQUE (`schedule_id`, `scheduled_at`) — **Guarantees zero duplicate doses.**

#### 7. `device_tokens` & `device_patient_alarms`
Enforces device-level ringing preferences independently of account access.
- `device_tokens`:
  - `id`: UUID (Primary Key)
  - `user_id`: UUID NOT NULL REFERENCES `users(id)` ON DELETE CASCADE
  - `device_id`: VARCHAR(100) NOT NULL (Unique hardware/app instance UUID)
  - `platform`: VARCHAR(20) NOT NULL DEFAULT 'android'
  - `device_label`: VARCHAR(100) NULL
  - `last_seen_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()
  - **Constraint:** UNIQUE (`user_id`, `device_id`)
- `device_patient_alarms`:
  - `id`: UUID (Primary Key)
  - `device_id`: VARCHAR(100) NOT NULL
  - `patient_id`: UUID NOT NULL REFERENCES `patients(id)` ON DELETE CASCADE
  - `alarms_enabled`: BOOLEAN NOT NULL DEFAULT TRUE
  - `updated_at`: TIMESTAMPTZ NOT NULL DEFAULT NOW()
  - **Constraint:** UNIQUE (`device_id`, `patient_id`)

#### 8. `audit_logs`, `otp_codes`, `refresh_tokens`
- `audit_logs`: `id`, `user_id`, `patient_id`, `action`, `entity_type`, `entity_id`, `changes` (JSONB), `created_at`.
- `otp_codes`: `id`, `phone_e164`, `code_hash`, `expires_at`, `attempts`, `consumed_at`, `created_at`.
- `refresh_tokens`: `id`, `user_id`, `token_hash`, `device_id`, `expires_at`, `revoked_at`, `replaced_by_id`, `created_at`.

### 3.2 Historical Preservation Execution Rules
1. **Never Hard Delete Medical Entities:** `patients` and `medicines` use soft deletion (`deleted_at` or `status = 'discontinued'`).
2. **Schedule Edit Lifecycle:**
   - When a user modifies timings or doses:
     1. Existing schedule row is closed: `UPDATE schedules SET ends_on = CURRENT_DATE WHERE id = $oldScheduleId;`
     2. New schedule row is inserted with `starts_on = CURRENT_DATE`.
     3. Future *pending* doses are safely cancelled/purged:
        `DELETE FROM dose_events WHERE schedule_id = $oldScheduleId AND status = 'pending' AND scheduled_at > NOW();`
     4. Past records (`status IN ('taken', 'skipped', 'missed')` or `scheduled_at <= NOW()`) are **never touched**.
3. **Medicine Discontinuation:**
   - Sets `medicines.status = 'discontinued'`, sets `schedules.ends_on = CURRENT_DATE`, cancels future pending doses, and preserves complete history for doctor reviews.

---

## 4. Recurrence Engine Specification

The frontend form and backend calculation engine strictly share the exact same recurrence rules:

| Recurrence Type | Schema Parameters | Matching Algorithm | Clinical Use Case |
|---|---|---|---|
| **Daily** | `repeat_type: 'daily'` | Matches every date between `starts_on` and `ends_on`. | Standard daily chronic maintenance (e.g. Metformin, Amlodipine). |
| **Weekly** | `repeat_type: 'weekdays'`, `weekdays: [N]` (Single day array, e.g. `[0]` = Sunday) | Matches if `dayOfWeek(date) == weekdays[0]`. | Weekly medications (e.g. Methotrexate, Vitamin D3). |
| **Selected Weekdays** | `repeat_type: 'weekdays'`, `weekdays: [1, 3, 5]` (0=Sun, 6=Sat) | Matches if `dayOfWeek(date)` is in `weekdays` array. | Dialysis/rehabilitation meds (e.g. Mon, Wed, Fri). |
| **Alternate Days** | `repeat_type: 'every_n_days'`, `every_n_days: 2`, `anchor_date: YYYY-MM-DD` | Matches if `(date - anchor_date) % 2 == 0`. | Alternate-day regimens (e.g. Alternate steroid doses). |
| **Custom Interval** | `repeat_type: 'every_n_days'`, `every_n_days: N`, `anchor_date: YYYY-MM-DD` | Matches if `(date - anchor_date) % N == 0`. | Every 3 days, every 5 days, etc. |
| **Multiple Times / Day**| Represented as **separate rows** in `schedules` linked to same `medicine_id`. | Each row possesses its own `time_of_day`, `dose_amount`, and `dose_unit`. | Morning 1 tab (08:00) + Night 2 tabs (20:00). |
| **Fixed Duration** | Configured via `starts_on` and `ends_on` on `schedules` and `medicines`. | Doses only generated while `starts_on <= date <= ends_on`. | 5-day antibiotic courses, 14-day acute treatments. |

### Exclusion Boundary
Arbitrary cron expressions (e.g., "last Friday of every month" or "3 weeks on, 1 week off chemotherapy cycles") are **explicitly excluded** from the initial launch. The frontend form will only expose the options documented above.

---

## 5. Dose Status Transitions & Lazy Reconciliation

### 5.1 Status Definitions & Storage Representation

```mermaid
stateDiagram-v2
    [*] --> Upcoming: Dose generated (> now)
    Upcoming --> Due: now >= scheduled_at
    Due --> Taken: Confirmed within grace period (status: taken, is_late: false)
    Due --> Skipped: User tapped Skip (status: skipped)
    Due --> Missed: now > scheduled_at + grace (unconfirmed)
    Missed --> TakenLate: Confirmed after grace (status: taken, is_late: true)
    Missed --> SkippedLate: Skipped after grace (status: skipped)
    Upcoming --> Cancelled: Schedule edited / discontinued
```

1. **Upcoming (Derived):** `status == 'pending'` AND `now() < scheduled_at`.
2. **Due (Derived):** `status == 'pending'` AND `scheduled_at <= now() <= scheduled_at + GRACE_PERIOD`.
3. **Taken (Stored):** User confirmed on time. Stored as `status = 'taken'`, `is_late = false`, `acted_at = timestamp`.
4. **Taken (Late) (Stored):** Confirmed after grace period. Stored as `status = 'taken'`, `is_late = true`, `acted_at = timestamp`.
   *Retains the fact that it was taken! UI displays Amber badge: "Taken (Late)".*
5. **Skipped (Stored):** User explicitly chose to skip. Stored as `status = 'skipped'`, `acted_at = timestamp`.
6. **Missed (Derived & Reconciled):** Dose unconfirmed after grace period expires (`now() > scheduled_at + GRACE_PERIOD`).
7. **Cancelled (Stored):** Future pending doses removed due to medicine discontinuation or schedule changes.

### 5.2 Lazy Missed-Dose Reconciliation (No Background Daemon Required)
To keep the pilot architecture simple without Redis or background cron daemons:
- **Mobile Client:** Evaluates status on-the-fly when rendering the UI. Any dose where `status == 'pending'` and `now() > scheduled_at + grace_period` renders as **Missed** (Red `#DC2626`).
- **Server-Side Lazy Update:** Whenever `POST /v1/patients/:id/doses/sync`, `GET /v1/patients/:id/doses`, or `GET /v1/patients/:id/history` executes, the backend runs a fast SQL reconciliation within the transaction:
  ```sql
  UPDATE dose_events
  SET status = 'missed'
  WHERE patient_id = $1
    AND status = 'pending'
    AND scheduled_at + (interval '1 minute' * $gracePeriodMinutes) < NOW();
  ```
  This permanently sets `missed` status in PostgreSQL during ordinary app usage.

---

## 6. Offline Idempotency & Conflict Resolution

### 6.1 Individual Confirmation Idempotency (`PATCH /v1/doses/:id`)
1. Client generates UUID `client_op_id` upon user confirmation tap and enqueues mutation in local persistent queue (MMKV).
2. Request sends: `{ status: 'taken'|'skipped', acted_at: ISOString, client_op_id: UUID }`.
3. Backend checks `dose_events`:
   - **Case 1 (Exact Retry):** If `dose_events.last_client_op_id == incoming.client_op_id`, the server recognizes a network retry of an already processed action. It returns `200 OK` with the existing dose record without modifying data or audit logs.
   - **Case 2 (Fresh Pending Confirmation):** If `status == 'pending'` or `status == 'missed'`:
     - Updates `status = incoming.status`.
     - Calculates `is_late = (incoming.acted_at > scheduled_at + GRACE_PERIOD)`.
     - Sets `marked_by_user_id = req.user.id`, `marked_by_name_snapshot = req.user.name`.
     - Sets `last_client_op_id = incoming.client_op_id`.
     - Returns `200 OK`.
   - **Case 3 (Concurrent Conflict — First-Writer-Wins):** If `status IN ('taken', 'skipped')` AND `dose_events.last_client_op_id != incoming.client_op_id`:
     - Another caretaker has already confirmed this dose.
     - Server returns `409 Conflict` with body:
       `{ error: { code: 'ALREADY_CONFIRMED', message: "Already marked by Priya at 08:02 AM", dose: DoseEvent } }`.
     - Client updates local state with the server's record and displays friendly attribution notice.

### 6.2 Bulk Confirmation Idempotency (`POST /v1/doses/bulk-confirm`)
- Client sends `{ confirmations: [{ dose_id, client_op_id, status, acted_at }] }`.
- Processed inside a single database transaction (`prisma.$transaction`).
- Each dose follows the identical idempotency and first-writer-wins logic above.

---

## 7. Device-Specific Alarm Preferences

To support users with multiple devices (e.g. phone + tablet) or shared family tablets:
1. **Separation of Permissions:**
   - Account-level patient access is governed by `patient_caretakers` (grants viewing and editing rights).
   - Device-level audio alarm ringing is governed by `device_patient_alarms` (targets a physical phone).
2. **Behavior on Multi-Device Accounts:**
   - User logs in on Phone 1 and Tablet 2.
   - Each device has its own unique, stable `device_id` generated on first run and stored in Keychain.
   - On Phone 1, user toggles "Ring alarms on this device" for Kamala = ON.
   - On Tablet 2, user toggles "Ring alarms on this device" for Kamala = OFF.
   - When Tablet 2 syncs, it downloads Kamala's doses so they are visible on the screen, but Tablet 2 **does not schedule local Android alarms**. Only Phone 1 rings with audio and vibration.
   - Both devices see live confirmation updates when online.

---

## 8. Account Deletion, Shared Ownership & Retention Rules

When a user triggers "Delete Account" (`DELETE /v1/me`):
1. **Case A: Deleting user is the SOLE caretaker for Patient X:**
   - Patient X is soft-deleted: `UPDATE patients SET deleted_at = NOW() WHERE id = $patientId;`.
   - Future pending doses are deleted: `DELETE FROM dose_events WHERE patient_id = $patientId AND status = 'pending' AND scheduled_at > NOW();`.
   - Historical records (`taken`, `skipped`, `missed`) are retained in an anonymized state for 90 days (DPDP compliance) before permanent hard purge.
2. **Case B: Other active caretakers exist for Patient X:**
   - Patient X and medical history are **strictly NOT deleted**!
   - The deleting user's link is revoked: `UPDATE patient_caretakers SET status = 'revoked', user_id = NULL WHERE user_id = $userId AND patient_id = $patientId;`.
   - If deleting user was `created_by_user_id`, ownership transfers automatically to the oldest active remaining caretaker.
   - Historical doses marked by deleting user retain `marked_by_name_snapshot = "Former Caretaker"`, ensuring historical adherence logs remain intact for doctors.
3. **User Account Scrambling:**
   - User row is anonymized: `phone_e164 = 'DELETED_' || id`, `name = 'Deleted User'`, `deleted_at = NOW()`.
   - All active refresh tokens and device tokens are permanently revoked.

---

## 9. Android Alarm Testing & OS Boundary Realities

### 9.1 Android Execution State Testing Matrix
Alarms must be tested and understood across distinct Android OS states:

| OS State | What Happens Under the Hood | Alarm Reliability Expectation |
|---|---|---|
| **App in Foreground** | UI visible, React Native runtime running. | **100% Reliable.** Sounds alarm or displays in-app banner. |
| **App in Background** | App minimized, process cached in RAM. | **100% Reliable.** Exact alarm wakes device via `AlarmManager`. |
| **App Swiped Away (Recents)** | Task removed, UI killed, app process ended. | **Reliable.** Native Android `AlarmManager` broadcasts to `BroadcastReceiver`, which posts notification. |
| **Device Rebooted** | Device power cycled, memory cleared. | **Reliable after Boot.** Native `RECEIVE_BOOT_COMPLETED` receiver runs on boot and reschedules rolling window. |
| **Battery Saver / Doze Mode** | Android restricts background wake locks. | **Reliable with Exact Alarm.** Requires `setExactAndAllowWhileIdle()` under `SCHEDULE_EXACT_ALARM`. |
| **Force-Stopped by User** | User opened Settings $\to$ Apps $\to$ Force Stop. | **NO ALARM WILL FIRE.** Android OS enters `FLAG_EXCLUDE_STOPPED_PACKAGES`. No broadcasts run until user manually re-opens app. *App must state this limitation honestly.* |
| **Aggressive OEM Task Killers** | Xiaomi MIUI/HyperOS, Samsung OneUI sleep lists. | **Delayed or Dropped without user settings.** Solved via in-app `AlarmHealthScreen` guiding users to disable battery restrictions. |

### 9.2 New Architecture Compatibility Gate
React Native 0.88.1 runs the New Architecture (TurboModules) by default. In **Phase 1**:
- We test `react-native-notify-kit` (Notifee fork).
- If native TurboModule compilation issues occur, we deploy a clean, zero-dependency native Java/Kotlin module directly inside `android/app/src/main/java/.../` using Android's standard `AlarmManager` and `NotificationCompat.Builder`.

---

## 10. Standardized API Specifications

All endpoints use JSON bodies, standard error envelopes, and consistent date parameters:
- **Date Format:** Strictly `YYYY-MM-DD` (ISO 8601).
- **Date Range Query:** Standardized to `from` and `to` (max 7 days span).
- **Response Format:**
  - Success: `{ "success": true, "data": T }`
  - Error: `{ "success": false, "error": { "code": string, "message": string, "details"?: any } }`

### Standard Endpoints Summary
- `POST /v1/auth/otp/request` — Body: `{ phone_e164: string }`
- `POST /v1/auth/otp/verify` — Body: `{ phone_e164: string, code: string, device_id: string }`
- `POST /v1/auth/register-with-invite` — Body: `{ code: string, name: string, phone_e164: string, device_id?: string }` (Phase 3B pilot onboarding)
- `POST /v1/auth/refresh` — Body: `{ refresh_token: string }`
- `POST /v1/auth/logout` — Header: `Authorization: Bearer <token>`
- `GET /v1/me` / `DELETE /v1/me`
- `GET /v1/patients` / `POST /v1/patients`
- `GET /v1/patients/:patientId` / `PATCH /v1/patients/:patientId` / `DELETE /v1/patients/:patientId`
- `POST /v1/patients/:patientId/invitations` — Body: `{ relation: string, invited_phone?: string }` (Generate 24h code)
- `GET /v1/patients/:patientId/invitations` — List pending invitations for patient
- `DELETE /v1/patients/:patientId/invitations/:invitationId` — Revoke unused invitation
- `POST /v1/invitations/validate` — Body: `{ code: string }` (Public pre-flight code validation)
- `POST /v1/invitations/accept` — Body: `{ code: string }` or `{ invitation_id: string }` (Existing user account linking)
- `GET /v1/patients/:patientId/caretakers` / `POST /v1/patients/:patientId/caretakers` (SMS flow preserved)
- `DELETE /v1/patients/:patientId/caretakers/:linkId`
- `GET /v1/invites` / `POST /v1/invites/:linkId/accept` / `POST /v1/invites/:linkId/decline`
- `PATCH /v1/devices/:deviceId/patients/:patientId/alarms` — Body: `{ alarms_enabled: boolean }`
- `GET /v1/patients/:patientId/medicines` / `POST /v1/patients/:patientId/medicines`
- `PATCH /v1/medicines/:medicineId` / `PUT /v1/medicines/:medicineId/schedules`
- `POST /v1/medicines/:medicineId/discontinue`
- `POST /v1/patients/:patientId/doses/sync` — Body: `{ from: "YYYY-MM-DD", to: "YYYY-MM-DD" }`
- `GET /v1/patients/:patientId/doses?from=YYYY-MM-DD&to=YYYY-MM-DD`
- `PATCH /v1/doses/:doseId` — Body: `{ status: "taken"|"skipped", acted_at: ISOString, client_op_id: UUID }`
- `POST /v1/doses/bulk-confirm` — Body: `{ confirmations: [{ dose_id, client_op_id, status, acted_at }] }`
- `GET /v1/patients/:patientId/history?from=YYYY-MM-DD&to=YYYY-MM-DD&limit=50`
- `GET /v1/patients/:patientId/summary?date=YYYY-MM-DD`
- `GET /v1/health`

---

## 11. Complete Phased Roadmap

```mermaid
flowchart TD
    P0["Phase 0: Project Setup, Tooling & Foundations"] --> P1["Phase 1: Android Alarm Spike & Device Tokens"]
    P0 --> P2["Phase 2: Authentication & Session Management"]
    P1 --> P3["Phase 3: Profiles, Caretakers & Device Alarms"]
    P2 --> P3
    P3 --> P3B["Phase 3B: Pilot Invitation-Code Onboarding"]
    P3B --> P4["Phase 4: Medicines, Schedules & Recurrence Engine"]
    P4 --> P5["Phase 5: Idempotent Sync, Doses & Alarm Engine"]
    P5 --> P6["Phase 6: Today Dashboard & Offline Idempotency"]
    P6 --> P7["Phase 7: Adherence History & Caretaker Overview"]
    P7 --> P8["Phase 8: Alarm Health, Diagnostics & Compliance"]
    P8 --> P9["Phase 9: 100 DAU Load Testing & Release Build"]
    P9 --> P10["Phase 10: Production Deployment & Pilot Rollout"]
```

---

### Phase 0: Project Setup, Tooling & Foundations
- **Objective:** Establish clean monorepo architecture, TypeScript configs, PostgreSQL via Prisma, and React Native 0.88.1 mobile skeleton with Primary Blue tokens.
- **Mobile Tasks:** Initialize `mobile/src/`, configure React Navigation stacks (AuthStack + MainTabs), safe area provider, Inter font scale, Primary Blue (`#2563EB`) design system tokens, and base UI kit.
- **Backend Tasks:** Initialize `backend/src/` (Express + TypeScript), Pino structured logging, standard response envelope, error handler, Helmet, CORS, and `GET /health` route.
- **Database Tasks:** Setup PostgreSQL, Prisma schema initialization, `.env` management.
- **Testing:** Backend Supertest for `GET /health`; Mobile Jest snapshot tests for base components.
- **Effort:** **4 Days** (Parallel).

---

### Phase 1: Android Alarm Feasibility Spike & Device Tokens
- **Objective:** Verify native exact alarms, heads-up notifications, and boot recovery on physical hardware; establish device registration.
- **Mobile Tasks:** Add Android Manifest permissions (`SCHEDULE_EXACT_ALARM`, `RECEIVE_BOOT_COMPLETED`, `POST_NOTIFICATIONS`). Evaluate `react-native-notify-kit` for RN 0.88 New Architecture (or build native AlarmManager fallback bridge). Implement deterministic ID calculation: `hash(patient_id + scheduled_time)`. Implement BootReceiver for restart recovery. Test notification action callbacks (Taken, Skip, Snooze).
- **Backend Tasks:** Implement `POST /v1/devices` and `DELETE /v1/devices/:id`.
- **Database Tasks:** Create `device_tokens` table.
- **Testing:** Test across 4 Android phone brands: Foreground, Background, Swiped Away (Recents), Reboot, Battery Saver.
- **Effort:** **5 Days** (Parallel).

---

### Phase 2: Authentication, OTP Engine & Session Management
- **Objective:** Implement secure phone-number login with 6-digit OTP verification, session persistence, and token rotation.
- **Mobile Tasks:** Phone entry screen (`+91` mask, regex validation), OTP screen (6-box auto-focus input, 30s countdown timer), `react-native-keychain` storage, Axios response interceptor for 401 automatic token refresh.
- **Backend Tasks:** `POST /v1/auth/otp/request` (rate limits: 60s cooldown, max 5 OTPs/day/phone, daily budget cap), `POST /v1/auth/otp/verify` (max 5 failed attempts, issues 15m access + 30d rotating refresh token), `POST /v1/auth/refresh`, `POST /v1/auth/logout`. Pluggable SMS interface (`ConsoleSmsProvider` in dev).
- **Database Tasks:** Create `users`, `otp_codes`, and `refresh_tokens` tables.
- **Testing:** Test OTP expiry, brute force lockouts, token rotation reuse detection, and session restore.
- **Effort:** **5 Days** (Parallel).

---

### Phase 3: Patient Profiles, Caretakers & Device Alarms
- **Objective:** Enable multi-patient management, caretaker invitations, device-specific alarm toggles, and enforce cross-family access boundaries.
- **Mobile Tasks:** Onboarding questionnaire ("For Myself", "For Someone Else", "Both"), top patient switcher bar, Profile management modal (name, birth year, avatar color picker), Caretakers screen (invite mobile number, pending invites list), "Ring alarms on this device" toggle.
- **Backend Tasks:** CRUD `/v1/patients`, Caretaker invite routes (`/v1/patients/:id/caretakers`, `/v1/invites`), Device alarm preference endpoint (`PATCH /v1/devices/:id/patients/:id/alarms`). Central `requirePatientAccess` middleware.
- **Database Tasks:** Create `patients`, `patient_caretakers`, `device_patient_alarms`. Enforce `ON DELETE RESTRICT` on patient links.
- **Testing:** Automated security tests verifying User A cannot access Patient B without active caretaker link.
- **Effort:** **5 Days** (Parallel).

---

### Phase 3B: Pilot Invitation-Code Onboarding & Family Linking (Dual-Auth Model)
- **Objective:** Provide a zero-cost, frictionless onboarding mechanism for the 100 DAU pilot using 8-character invitation codes (e.g. `CT-8K4P-92MX`), completely decoupled from SMS vendors, while strictly preserving the backend OTP engine, JWT sessions, and existing phone-based caretaker invitation APIs for future public launch.
- **Architectural Rules & Invariants:**
  1. **Model Separation:** A dedicated `patient_invitations` table handles code generation, SHA-256 storage, 24-hour expiration, and consumption. Active permissions reside strictly in `patient_caretakers`.
  2. **Phone Verification Tracking:** Users onboarded via invitation codes are marked `is_phone_verified = FALSE` and `phone_verified_at = NULL`. Accounts verified via OTP are permanently marked `is_phone_verified = TRUE`. Existing user records are safely backfilled as verified.
  3. **Revocation Safeguard:** If an invitation is accepted by a user whose relationship with that patient was previously `REVOKED`, the system rejects the acceptance with `CARETAKER_PREVIOUSLY_REVOKED` rather than silently reactivating it.
  4. **Targeted Phone Enforcement:** If an invitation was generated with a specific `invited_phone_e164`, redemption strictly requires the redeeming account's phone number to match after E.164 normalization.
  5. **Transactional Atomicity:** User creation/lookup, invitation status transition (`PENDING` -> `ACCEPTED`), `patient_caretakers` relationship creation, device registration, and refresh-token creation execute within a single atomic `prisma.$transaction`.
  6. **Concurrency Safety:** Acceptance uses conditional SQL updates (`WHERE id = $id AND status = 'PENDING' AND expires_at > NOW()`) so concurrent race conditions receive `409 Conflict`.
  7. **Dual-Path User Support:** Supports both new-user self-registration (`POST /v1/auth/register-with-invite`) and existing-user profile linking (`POST /v1/invitations/accept`).
- **Mobile Deliverables:**
  - PhoneLoginScreen: Add "Have an Invitation Code?" primary action.
  - Invitation Registration Screen: Enter Code + Name + Mobile number with pre-flight patient profile preview.
  - FamilyScreen: Add "Invite Caretaker / Family" modal generating shareable invitation codes with expiration countdown.
- **Backend Deliverables:**
  - Dedicated invitation service, controller, and routes under `/v1/invitations` and `/v1/patients/:id/invitations`.
  - Rate limiting: Max 5 failed attempts per 15 minutes per IP.
- **Testing:** Unit tests verifying code entropy, SHA-256 hashing, 24h expiry, race condition lockout, and unverified phone status.
- **Effort:** **3 Days** (Parallel).

---

### Phase 4: Medicines, Schedules & Recurrence Engine
- **Objective:** Configure medicines and schedules with strict recurrence rules and historical preservation.
- **Mobile Tasks:** Medicines screen (active vs discontinued filter), Add/Edit Medicine form (React Hook Form + Zod), Schedule builder (Daily, Specific Weekdays, Alternate Days / Every N Days with anchor date, Start/End dates), Discontinue medicine flow.
- **Backend Tasks:** CRUD `/v1/patients/:id/medicines`, `PUT /v1/medicines/:id/schedules`, `POST /v1/medicines/:id/discontinue`. Enforce schedule editing rules (close old schedule with `ends_on = CURRENT_DATE`, purge future pending doses, preserve all past history).
- **Database Tasks:** Create `medicines`, `schedules`, `audit_logs` with `ON DELETE RESTRICT` constraints.
- **Testing:** Unit tests verifying schedule date math across alternate-day and weekday patterns; verify schedule edits never delete past dose records.
- **Effort:** **5 Days** (Parallel).

---

### Phase 5: Idempotent Sync, Doses & Local Alarm Engine
- **Objective:** Implement idempotent dose generation, 4-day rolling window synchronization, lazy missed reconciliation, and patient-isolated local alarms.
- **Mobile Tasks:** `syncService`: fetches next 4 days for active patients where device alarms are enabled. Persists in MMKV. Schedules native grouped alarms per patient and minute. Keep-alive reminder scheduled at Day 4. Sync triggers: app launch, foreground resume, schedule modifications.
- **Backend Tasks:** `POST /v1/patients/:id/doses/sync` (idempotent bulk insert: `ON CONFLICT (schedule_id, scheduled_at) DO NOTHING`). Executes lazy missed reconciliation update during sync. Captures `medicine_name_snapshot` and `dose_snapshot`.
- **Database Tasks:** Create `dose_events` table with UNIQUE (`schedule_id`, `scheduled_at`) and `ON DELETE RESTRICT`.
- **Testing:** 50 parallel sync requests must not create duplicate records; Asia/Kolkata timezone verification.
- **Effort:** **6 Days** (Parallel).

---

### Phase 6: Today Dashboard, Offline Idempotency & Conflict Resolution
- **Objective:** Deliver the home screen with "Due Now" card, "Take All" action, offline mutation queue with UUID `client_op_id`, and first-writer-wins resolution.
- **Mobile Tasks:** Today screen with patient adherence progress bar ("3 of 5 taken"), "Due Now" card with "Take All", "Skip", itemized checkboxes. Offline mutation queue in MMKV. Optimistic UI updates. Cancel pending alarm on confirmation.
- **Backend Tasks:** `PATCH /v1/doses/:id` and `POST /v1/doses/bulk-confirm`. Evaluate `client_op_id` for idempotent retry. Calculate `is_late = true` if `acted_at > scheduled_at + GRACE_PERIOD`. Handle concurrent caretaker conflict with 409 Conflict.
- **Database Tasks:** Verify `dose_events` status and tracking columns.
- **Testing:** Airplane Mode test: mark doses offline $\to$ reconnect $\to$ verify queue drains cleanly; concurrent caretaker confirmation test.
- **Effort:** **6 Days** (Parallel).

---

### Phase 7: Adherence History & Caretaker Overview
- **Objective:** Provide patient historical logs with caretaker attribution, multi-patient family adherence summaries, and doctor review cards.
- **Mobile Tasks:** History screen with calendar day picker, dose cards with badges (Taken, Late, Skipped, Missed) and actor tags ("Marked by Ramesh (Self)"). Multi-patient family overview card in dashboard. Clean 7-day doctor summary screen.
- **Backend Tasks:** `GET /v1/patients/:id/history` (with cursor pagination), `GET /v1/patients/:id/summary`, `GET /v1/patients/summary/family`.
- **Database Tasks:** Optimize index on `dose_events (patient_id, scheduled_at DESC)`.
- **Testing:** Verify accurate status derivation and pagination performance over 1,000 historical records.
- **Effort:** **4 Days** (Parallel).

---

### Phase 8: Alarm Health, Diagnostics & Compliance
- **Objective:** Provide self-serve OEM battery guides to eliminate dropped alarms; implement account deletion and compliance screens.
- **Mobile Tasks:** `AlarmHealthScreen` diagnosing notification, exact alarm, and battery optimization permissions. OEM guides with system settings deep links (Samsung, Xiaomi, Oppo, Vivo, OnePlus). "Not medical advice" disclaimers. In-app account deletion flow.
- **Backend Tasks:** Account deletion `DELETE /v1/me` (handles sole vs shared caretaker retention rules). Security review: rate limits, Zod validation, Helmet.
- **Database Tasks:** Enforce soft-deletion cascade rules.
- **Testing:** Test OEM intent deep links; verify shared patients are NOT deleted when one caretaker deletes their account.
- **Effort:** **4 Days** (Parallel).

---

### Phase 9: 100 DAU Load Testing, Hardening & Release Build
- **Objective:** Validate performance under realistic pilot traffic, conduct database backup restoration drills, setup Sentry, and sign production APK/AAB.
- **Mobile Tasks:** Integrate Sentry crash reporting (sanitizing health data). Configure release keystore signing in `android/app/build.gradle`. Configure ProGuard/R8 rules to protect native alarm callbacks and New Architecture TurboModules.
- **Backend Tasks:** Deploy staging backend. Automated daily `pg_dump` backups with tested restore script. Execute automated load simulation script (`simulate_pilot_traffic.ts`).
- **Database Tasks:** Review query plans via `EXPLAIN ANALYZE` under simulated data volume; tune connection limits.
- **Testing:** Load test simulating 100 DAU traffic profile (see Section 12); full database drop and restore drill.
- **Effort:** **5 Days** (Parallel).

---

### Phase 10: Production Deployment & Pilot Rollout
- **Objective:** Deploy production backend, launch closed pilot for 100 real families, and monitor health.
- **Mobile Tasks:** Google Play Console Data Safety and Exact Alarm declarations. Distribute build via Closed Testing Track / Firebase to 100 pilot families. Provide battery setup guide to pilot caretakers.
- **Backend Tasks:** Deploy production backend with PM2/Docker behind HTTPS (Caddy/Nginx). Connect live SMS provider with DLT templates and daily spend alert. Setup uptime monitoring on `/health`.
- **Testing & Monitoring:** Smoke test live production registration; active 2-week monitoring of error logs, crash rates, and alarm delivery feedback.
- **Effort:** **5 Days** (Coordinated).

---

## 12. Realistic Load Testing & Performance Targets

### 12.1 100 DAU Traffic Profile & Peak Concurrency
- **100 Daily Active Users (DAU):** Represents ~100 distinct accounts managing ~150 patient profiles with ~500 active medicine schedules.
- **Daily Volume:** ~100 accounts $\times$ 1.5 profiles $\times$ 4 medicines $\times$ 2.5 doses/day $\approx$ **1,500 to 2,000 dose events/day**.
- **Peak Concurrency Window:** Medication usage in India clusters heavily around:
  - Morning Window: 07:00 AM – 08:30 AM IST (Breakfast medications)
  - Night Window: 07:30 PM – 09:00 PM IST (Dinner medications)
- **Peak Concurrent Connections:** Estimated at **10 to 20 concurrent active devices** during peak windows, generating bursts of ~15 to 30 requests/second (sync requests and dose confirmations).

### 12.2 Empirical Performance Targets (Proposed Targets to Validate)
- **API Response Latency Target:** p95 latency $< 150\,\text{ms}$ under 30 req/sec peak burst.
- **Database Connection Target:** Active PostgreSQL connections $< 15$.
- **Server Resource Target:** Single Node.js instance CPU $< 15\%$, RAM $< 250\,\text{MB}$.
- **Sync Reliability Target:** 100% duplicate prevention under 25 parallel sync requests.

### 12.3 Validation Methodology in Phase 9
An automated test script (`scripts/simulate_pilot_traffic.ts`) will execute three realistic scenarios against staging:
1. **Morning Rush Hour:** 100 virtual users syncing 4-day windows within a simulated 15-minute window.
2. **Burst Confirmations:** 25 simultaneous users submitting "Take All" dose confirmations at 08:00 AM.
3. **Reconnection Storm:** 15 devices going offline, queuing 5 dose actions each, and reconnecting simultaneously to flush their offline queues.
*Metrics will be logged and verified before authorizing production release.*

---

## 13. Timeline & Parallel Execution Mapping

| Phase | Milestone Name | Mobile Focus | Backend Focus | Execution Mode | Calendar Days |
|---|---|---|---|---|---|
| **Phase 0** | Foundations & Tooling | Navigation, Blue Theme, UI kit | Express, Prisma, Pino, Health | Parallel | 4 Days |
| **Phase 1** | Alarm Spike & Devices | AlarmManager, BootReceiver | Device registration API | Parallel | 5 Days |
| **Phase 2** | Auth & Session | Phone, OTP screens, Keychain | OTP service, Token rotation | Parallel | 5 Days |
| **Phase 3** | Profiles & Caretakers | Profile switcher, Invites UI | Multi-profile CRUD, Auth middleware| Parallel | 5 Days |
| **Phase 4** | Medicines & Schedules | Medicine form, Recurrence builder| Recurrence engine, Audit log | Parallel | 5 Days |
| **Phase 5** | Dose Sync & Alarms | Rolling window sync, Alarms | Idempotent dose generator | Parallel | 6 Days |
| **Phase 6** | Today & Offline Queue | Due Now card, Offline queue | Dose confirmation, Concurrency | Parallel | 6 Days |
| **Phase 7** | History & Dashboard | Adherence views, Doctor view | History & Summary queries | Parallel | 4 Days |
| **Phase 8** | Alarm Health & Compliance | OEM battery guides, Legal UI | Deletion API, Retention logic | Parallel | 4 Days |
| **Phase 9** | 100 DAU Load & Hardening| Signed APK, ProGuard, Sentry | Staging load test, Backup drill| Parallel | 5 Days |
| **Phase 10**| Production Pilot Rollout| Play Console closed test | Production deploy, Monitoring | Coordinated | 5 Days |

**Total Estimated Implementation Window:** **7 to 9 Weeks** of coordinated engineering effort.

---

## 14. Pre-Launch Production Readiness Checklist

### Backend & Database
- [ ] Database schema enforces `ON DELETE RESTRICT` on all historical medical relationships.
- [ ] Schedule editing and medicine discontinuation verified to preserve 100% of past dose records.
- [ ] Database migrations automated via `prisma migrate deploy`.
- [ ] Automated daily `pg_dump` backup configured and verified via full drop-and-restore drill.
- [ ] Strict rate limits active on `/v1/auth/otp/*` and `/v1/patients/:id/doses/sync`.
- [ ] Central authorization middleware blocks unauthorized cross-family access.
- [ ] Sensitive health details and OTP codes excluded from production logs.
- [ ] 100 DAU traffic simulation passed with p95 response time $< 150\,\text{ms}$.
- [ ] Account deletion verified: Soft deletes sole-managed patients; retains shared patients for remaining caretakers.

### Mobile & Android
- [ ] Alarms verified on real physical devices across 4 phone brands (Samsung, Xiaomi, Vivo, Oppo).
- [ ] Alarms verified in Background, Swiped Away (Recents), and after Phone Reboot.
- [ ] Grouped alarms verified: Alarms never combine different patients into one reminder.
- [ ] Device-specific alarm preference verified: Disabling alarms on Tablet does not disable alarms on Phone.
- [ ] Offline dose confirmation verified: Actions queue locally with UUID `client_op_id` and sync cleanly without duplicate side-effects.
- [ ] Late confirmations retain Taken status (`status = 'taken', is_late = true`) and display Amber badge.
- [ ] Interactive touch targets are all $\ge 48\,\text{dp}$ and body text is $\ge 16\,\text{sp}$.
- [ ] Alarm Health diagnostics guide users through OEM battery saver settings.
- [ ] "Not medical advice" disclaimer shown in onboarding and settings.
- [ ] ProGuard / R8 minification verified without stripping native alarm or Sentry callbacks.
- [ ] Signed release Android App Bundle (AAB) / APK generated with production keystore.
- [ ] Google Play Health App and Exact Alarm declarations completed.
