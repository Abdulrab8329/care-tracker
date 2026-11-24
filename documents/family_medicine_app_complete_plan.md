# Family Medicine Reminder App — Complete Product & Technical Plan

**Platform:** Android first · **Mobile:** bare React Native (React Native CLI)
**Backend:** Node.js + Express · **Database:** PostgreSQL + Prisma
**Login:** mobile number + OTP · **Price:** free for families
**First target:** works well for about 100 daily active users, then scale in separate phases

---

## 1. Product summary

A free Android app where a person can:

- Register with a mobile number and OTP.
- Create a profile for themselves, or for family members (parents, spouse, children, grandparents).
- Manage several patients from one account.
- Add medicines and schedules (daily, weekly, selected days, several times a day).
- Get one grouped reminder per patient per time ("Take these 3 now").
- Confirm each dose as Taken or Skipped.
- See history and today's progress for every family member.

The app is **independent of clinics and doctors**. Users type in medicines themselves. A medicine can have an optional "Prescribed by" note, so medicines from different clinics can sit together.

**The app only reminds. It never gives medical advice, never suggests doses, never recommends medicines or brands.**

### Guiding principles

1. Build the basic product first.
2. Prove the Android alarm on real phones before anything else.
3. Keep the backend simple. No infrastructure without a measured need.
4. Essential features stay free.
5. Protect patient privacy.
6. Scale only from real measurements.
7. Revenue features must never get in the way of reminders.

---

## 2. Frozen decisions

| Topic | Decision |
|---|---|
| Roles | Not account types. An account is linked to a patient profile as `self` or `caretaker` |
| Patients without a phone | Managed profile. Alarm rings on the caretaker's phone |
| Couple on one phone | One account, two profiles, separate alarms (never merged) |
| Multiple caretakers | Allowed. Each caretaker can switch "ring alarms on this phone" on or off per profile |
| Login | Mobile number + OTP only (no email, no Google) |
| Clinics | No clinic accounts, no clinic dashboard |
| Money | Free. Optional affiliate links later |
| Platform | Android first. iOS later |
| Framework | Bare React Native (no Expo) |
| Alarm grouping | One alarm per patient per scheduled time |
| Dose tracking | One record per scheduled dose |
| Missed-dose alerts to other caretakers | After MVP (Phase 10) |
| Photos, stock, affiliate | After MVP |
| Infrastructure | No Redis, no queues, no microservices |
| Time zone | Asia/Kolkata for now |

---

## 3. MVP scope

### In the MVP (Phases 0 to 9)

- OTP login and secure sessions
- Own profile and family profiles, switching between them
- Add another caretaker to a profile (by mobile number), and remove them
- Medicine add, edit, discontinue
- Schedules: daily, several times a day, weekly, selected weekdays, every N days
- Local grouped alarms on Android with a rolling window
- Taken, Skipped, Late, and Missed (shown when the app syncs)
- Offline confirmation with later sync
- Patient-wise history and daily progress
- Caretaker dashboard
- Permission and battery-optimisation help screen
- Privacy policy, consent, account deletion
- Backups, monitoring, rate limits

### Not in the MVP (added later)

- Server-side missed-dose detection and alerts to other caretakers
- Stock tracking and refill alerts
- Photo confirmation, prescription photos, OCR
- Shop & Refill, affiliate links, local business listings
- iOS, multiple languages
- Redis, BullMQ, workers, microservices

**Honest limit of the MVP:** without a server job, nobody is alerted remotely about a missed dose. The app only shows overdue doses when it next opens or syncs.

---

## 4. Architecture overview

```
┌─────────────────────────────┐          HTTPS / JSON          ┌──────────────────────────┐
│  Android app (React Native) │  ───────────────────────────▶  │  Node.js + Express API   │
│                             │                                │  (modular monolith)      │
│  • UI screens               │  ◀───────────────────────────  │                          │
│  • Local storage (cache +   │        access + refresh        │  auth · patients ·       │
│    offline queue)           │             tokens             │  medicines · schedules · │
│  • Local alarms (notify-kit)│                                │  doses · devices · audit │
└─────────────────────────────┘                                └────────────┬─────────────┘
                                                                            │ Prisma
                                                               ┌────────────▼─────────────┐
                                                               │       PostgreSQL         │
                                                               └──────────────────────────┘
        Later: Firebase FCM (remote alerts) · S3-compatible storage (photos) · cron job (missed doses)
```

**Key idea:** the server is the source of truth for medicines and dose records. The phone keeps a cached copy and sets **local alarms**, so reminders work even with no internet.

---

## 5. Technology stack

### Mobile

| Need | Choice |
|---|---|
| Framework | React Native CLI (bare), TypeScript |
| Navigation | React Navigation (bottom tabs + stack) |
| Local alarms | `react-native-notify-kit` (community fork of Notifee, which was archived in April 2026). Confirm the exact npm package name and its New Architecture requirement before installing |
| Server data | TanStack Query (caching, retries) |
| UI state | Zustand (small, simple) |
| Local storage | MMKV or AsyncStorage (pick one, keep behind a `storage` service). Move to SQLite only if lists grow large |
| Secure token storage | `react-native-keychain` |
| Forms | React Hook Form + Zod |
| Icons | `lucide-react-native` (with `react-native-svg`) |
| Dates | `date-fns` (plus `date-fns-tz` if needed) |
| Crash reporting | Sentry |

### Backend

| Need | Choice |
|---|---|
| Runtime | Node.js LTS, TypeScript |
| Framework | Express |
| Validation | Zod |
| ORM | Prisma |
| Database | PostgreSQL |
| Auth | JWT access token (short) + rotating refresh token |
| Security | helmet, cors, express-rate-limit |
| Logging | pino |
| Tests | Vitest or Jest + Supertest |
| OTP/SMS | Replaceable provider interface. Compare MSG91, Gupshup, Kaleyra |

### Tooling

- Git monorepo: `mobile/`, `backend/`, `docs/`
- ESLint + Prettier on both sides
- `.env` files per environment. Never commit secrets
- `CLAUDE.md` with project rules (see Appendix A)

---

## 6. Account and profile model

```
User (account, one mobile number)
  └── PatientCaretaker link (relation: self | caretaker, status, alarms_enabled)
        └── Patient (profile: name, colour, optional age)
              └── Medicines → Schedules → Dose events
```

- One user can link to many patients. One patient can link to many users.
- `self` means "this account holder is the patient".
- `caretaker` means "this account manages the profile".
- A patient with no account is just a profile created by a caretaker.
- **Invite flow:** the owner enters another person's mobile number. A pending link is created. When that person registers or logs in with that number, they see the invite and must **accept** it. The owner can remove them any time, and removal revokes access immediately.
- **Later (not MVP):** a patient can "claim" their own profile.

### Everyday scenarios

| Scenario | How it works |
|---|---|
| Self-use | Sign-up question "Who are these medicines for?" → "For me" creates a `self` profile |
| Caretaker | "For someone else" → add profiles for family |
| Couple, one phone | Two profiles on one account, two separate alarms at the same time, each with the person's name and colour |
| Two caretakers, one patient | Both see everything. Each chooses whether their phone rings |
| Patient without a phone | Alarm rings on the caretaker's phone. App advises a spare phone or a second caretaker at home |

---

## 7. Reminder engine design (the heart of the app)

### 7.1 How it works (MVP, no server job)

1. The phone asks the server to **sync doses** for the next N days (start with **4 days**, test up to 7).
2. The server creates any missing dose records for those days (idempotent) and returns all of them.
3. The phone saves them locally and sets **local alarms**.
4. Doses at the same time for the same patient become **one alarm**.
5. When the user taps Taken or Skipped, the app saves it locally first, then syncs.

### 7.2 Refresh triggers

- App opens or returns to the foreground
- After login
- After any medicine or schedule change
- After a permission change
- Pull-to-refresh
- A check that detects missing alarms and recreates them

### 7.3 Rules

- **Grouping key:** `patient_id + scheduled time (to the minute)`. Never group across patients.
- **Deterministic notification ID:** built from the grouping key. Rescheduling replaces the same alarm and can never create duplicates.
- **Rolling window:** the phone only holds alarms for the next N days. Refresh replaces the whole window.
- **Keep-alive reminder:** if the user does not open the app, alarms run out after N days. Schedule a notification near the end of the window: "Open the app to keep your medicine reminders running".
- **Alarms on/off per profile:** `alarms_enabled` on the link between user and patient.

### 7.4 Dose statuses

| Status | Meaning | Stored or derived |
|---|---|---|
| Upcoming | In the future | Derived |
| Due | Time reached, inside the grace period, not confirmed | Derived |
| Taken | Confirmed on time | Stored |
| Late | Confirmed after the grace period | Stored (`taken` + `is_late`) |
| Skipped | Explicitly skipped | Stored |
| Missed | Not confirmed after the grace period | MVP: derived when viewing. Phase 10: stored by a server job |

- Default grace period: **30 minutes** (configurable later).
- A late confirmation stays **Late**. It never becomes "Taken on time".
- A missed dose is not the same as a skipped dose.
- When a caretaker confirms for a patient, the caretaker's identity is saved.
- If two caretakers confirm the same dose, the **first one wins**. The second sees "Already marked by X".

### 7.5 Android realities (test in the spike)

- Notification permission is needed on Android 13 and above.
- Exact alarms need special access on Android 12 and above. It can be denied or revoked. Check the setting **before** scheduling. If denied, show a clear message and use the fallback.
- Do not assume `USE_EXACT_ALARM` is allowed for this app. Plan for `SCHEDULE_EXACT_ALARM` with a fallback, and check Google Play's current rules.
- Battery saver and manufacturer battery managers (Samsung, Xiaomi/Redmi, Oppo, Vivo, Realme and others) can delay or block alarms. Add an in-app help screen with steps per brand.
- Check that alarms survive a phone restart. Do not assume it.
- Silent mode and Do Not Disturb change how the alarm sounds. Test them.
- **Never promise guaranteed delivery.** Say honestly what can go wrong.

---

## 8. Frontend design

### 8.1 Folder structure

```
mobile/src/
  app/            navigation, providers, app entry
  screens/        Auth, Onboarding, Today, Medicines, AddMedicine,
                  MedicineDetail, History, Settings, Profiles,
                  PermissionHelp
  components/     Button, Card, Chip, Text, ProgressBar, ProfileChip,
                  DoseGroupCard, StatusBadge, EmptyState
  theme/          theme.ts (colours, spacing, radius, type scale)
  services/       api/, storage/, notifications/, sync/, auth/
  features/       auth, patients, medicines, doses (hooks + logic)
  store/          Zustand stores (active patient, UI state)
  utils/          date, schedule, id helpers
  types/          shared TypeScript types
```

**Rule:** screens never call storage or the API directly. They use hooks from `features/`, which use `services/`. Swapping local data for API data later should not change any screen.

### 8.2 Navigation

```
Root
 ├─ AuthStack:  PhoneEntry → OtpVerify
 ├─ Onboarding: "Who are these medicines for?" → create profile
 └─ MainTabs:   Today · Medicines · History · Settings
       ├─ Medicines stack: MedicineList → AddMedicine / MedicineDetail
       └─ Settings stack:  Profiles · Caretakers · PermissionHelp · Privacy · Delete account
```

### 8.3 Screens

**Today (home)**
- Top: patient chips (initials + colour). Tap to switch.
- Progress card: "3 of 5 taken today".
- **Due now** card: grouped medicines, one big **Taken all** button, a small **Skip** link, and individual confirm per medicine.
- Upcoming list for the rest of the day.
- Banner if a permission is missing.

**Medicines**
- List per patient, optionally grouped by "Prescribed by".
- Big **+ Add medicine** button.

**Add medicine** (one simple form)
1. Name
2. Type (tablet, capsule, syrup, drops, other)
3. Dose (for example 1 tablet, 5 ml)
4. Times (Morning, Afternoon, Night, or custom)
5. Days (every day, selected days, every N days)
6. Optional: before or after food, doctor, clinic, notes, start and end date
7. Save

**History**
- Per patient and day: medicine, scheduled time, actual time, status, who marked it.

**Settings**
- Profiles and caretakers, alarm and notification permission status, battery help, privacy policy, delete account.

**Alarm notification**
- Patient name and colour, time, medicine list with doses.
- Buttons: **Taken**, **Snooze**, **Skip**.

**Onboarding**
- "Who are these medicines for?" → For me / For someone else / Both.
- Short honest note: "Reminders can be delayed by phone battery settings."
- "Not medical advice" notice.

### 8.4 UI style (clean and simple, Blinkit-like)

- White background, big rounded cards, big buttons, short text, one main action per screen.
- Elderly-friendly: body text at least 16 sp, key text 20 sp or more, touch targets at least 48 dp, high contrast.
- Never use colour alone for status. Always add an icon and a word.
- No ads or promotions on the alarm and dose screens.

**Colours**

| Role | Colour |
|---|---|
| Primary | `#0B7A4D` |
| Primary pressed | `#086340` |
| Primary soft | `#E7F6EE` |
| Highlight | `#F5B400` |
| Highlight soft | `#FFF6D6` |
| Background | `#FFFFFF` |
| Surface | `#F6F7F9` |
| Border | `#E6E8EB` |
| Text primary | `#1C1C1E` |
| Text secondary | `#5F6368` |
| Text muted | `#9AA0A6` |

**Status colours:** Taken `#16A34A` · Due `#F5B400` · Missed `#E5484D` · Skipped `#8A8F98` · Upcoming `#64748B`

**Patient colours** (kept away from green, yellow and red): `#6C5CE7`, `#FF7A59`, `#00A6A6`, `#E84393`, `#3B82F6`, `#8D6E63`

**Font:** Inter (Regular 400, Medium 500, SemiBold 600, Bold 700). Later add Noto Sans for Devanagari, Telugu and Arabic scripts.

**Type scale:** Hero 28 Bold · Title 20 SemiBold · Body 16 · Button 16 SemiBold · Caption 13

**Spacing:** 4-point grid (4, 8, 12, 16, 24, 32). Screen padding 16. Card radius 16. Button radius 12.

**Where to find UI references:** Figma Community, Behance, Dribbble, Mobbin. Take layout ideas only, never another app's logo, icons or brand colours.

### 8.5 Offline behaviour

- Cache patients, medicines, schedules and the next N days of doses locally.
- Taps on Taken or Skipped are saved to a local **queue** and sent when online. Each queued action has a unique ID, so retries are safe.
- If the server says the dose was already marked by someone else, show that message and keep the server's version.

---

## 9. Backend design

### 9.1 Folder structure

```
backend/src/
  app.ts, server.ts
  config/           env, constants
  common/           middleware (auth, errors, validate, rateLimit),
                    logger, utils, errors
  modules/
    auth/           otp, sessions, tokens
    users/
    patients/       profiles + caretaker links + invites
    medicines/
    schedules/
    doses/          generate, sync, confirm, history
    devices/        device tokens (for later FCM)
    audit/
  jobs/             (empty in MVP; cron job arrives in Phase 10)
prisma/
  schema.prisma, migrations/, seed.ts
tests/
```

Each module has: `routes → controller → service → repository (Prisma)`. Business rules live in the service. Controllers stay thin.

### 9.2 Auth flow

1. `POST /v1/auth/otp/request` with the phone number.
   - Normalise to E.164 (for example `+919876543210`).
   - Check cooldown, per-phone limit, per-IP limit and the **daily SMS cap**.
   - Create a 6-digit code, store only its **hash**, expiry 5 minutes.
   - Send through the SMS provider interface.
2. `POST /v1/auth/otp/verify` with phone, code, device info.
   - Max 5 attempts, then the code is dead.
   - Create the user if new. Issue an access token (about 15 minutes) and a refresh token (about 30 days, rotating).
3. `POST /v1/auth/refresh` rotates the refresh token. A reused old token revokes that session.
4. `POST /v1/auth/logout` revokes the refresh token.
5. In development, use a **fake SMS provider that prints the OTP to the console**, so there is no SMS cost while building.

### 9.3 Authorization

- Every patient route runs one shared middleware: the logged-in user must have an **active** link to that patient.
- Every medicine, schedule and dose belongs to a patient, so access always resolves through the patient.
- Write tests that try to read or change another family's data. They must all fail.

### 9.4 API list (REST, `/v1`)

**Auth and account**
- `POST /auth/otp/request`
- `POST /auth/otp/verify`
- `POST /auth/refresh`
- `POST /auth/logout`
- `GET /me`
- `PATCH /me`
- `DELETE /me` (account deletion)

**Patients and family**
- `GET /patients`
- `POST /patients`
- `GET /patients/:id`
- `PATCH /patients/:id`
- `DELETE /patients/:id`
- `GET /patients/:id/caretakers`
- `POST /patients/:id/caretakers` (invite by mobile number)
- `DELETE /patients/:id/caretakers/:linkId`
- `GET /invites`
- `POST /invites/:linkId/accept`
- `POST /invites/:linkId/decline`
- `PATCH /patients/:id/link` (alarms on or off for this account)

**Medicines and schedules**
- `GET /patients/:id/medicines`
- `POST /patients/:id/medicines` (with schedules in the body)
- `GET /medicines/:id`
- `PATCH /medicines/:id`
- `PUT /medicines/:id/schedules`
- `POST /medicines/:id/discontinue`

**Doses**
- `POST /patients/:id/doses/sync` (body: from, to; creates missing doses and returns them)
- `GET /patients/:id/doses?from=&to=`
- `PATCH /doses/:id` (taken or skipped, with `taken_at` and a client operation ID)
- `POST /doses/bulk-confirm`
- `GET /patients/:id/history?from=&to=`
- `GET /patients/:id/summary?date=`

**Devices (used when remote alerts arrive)**
- `POST /devices`
- `DELETE /devices/:id`

**System**
- `GET /health`

### 9.5 Dose generation (idempotent)

- For each active schedule of the patient and each date in the requested range:
  - Does the date match the rule (daily, weekday, every N days, inside start and end dates)?
  - Build `scheduled_at` = date + time of day in Asia/Kolkata, stored as UTC.
  - `INSERT ... ON CONFLICT (schedule_id, scheduled_at) DO NOTHING`.
- Running sync again and again can never create duplicates.
- **Editing a schedule:**
  - Past and confirmed dose records are never changed.
  - Future **pending** doses of the old schedule are removed.
  - The old schedule is closed (given an end date) and a new schedule row is created.
- Each dose record keeps a **snapshot** of the medicine name and dose, so history stays correct after later edits.
- **Discontinue** a medicine: close schedules, remove future pending doses, keep all history.

### 9.6 Validation and errors

- Zod validates every request body and query.
- One consistent error format: `{ error: { code, message, details? } }`.
- Never return raw database errors.
- Pagination on list endpoints (history in particular).

---

## 10. Database design

### 10.1 Tables

Start with these tables. (The earlier "8 tables" list had no place to store OTP codes and sessions, so those two are added.)

| Table | Purpose |
|---|---|
| `users` | Account, mobile number |
| `otp_codes` | OTP requests (hashed), attempts, expiry |
| `refresh_tokens` | Sessions (hashed), device, expiry, revoked |
| `patients` | Patient profiles |
| `patient_caretakers` | Links between users and patients |
| `medicines` | Medicine details (stock fields included, unused until Phase 11) |
| `schedules` | When and how much, one row per time of day |
| `dose_events` | Every scheduled dose and what happened |
| `device_tokens` | Devices for later push alerts |
| `audit_logs` | Who changed what |

### 10.2 Fields

**users**
- `id` (uuid), `phone_e164` (unique), `name`, `created_at`, `last_login_at`, `deleted_at`

**otp_codes**
- `id`, `phone_e164`, `code_hash`, `expires_at`, `attempts`, `consumed_at`, `ip`, `created_at`
- Index on `(phone_e164, created_at)`

**refresh_tokens**
- `id`, `user_id`, `token_hash`, `device_id`, `expires_at`, `revoked_at`, `replaced_by_id`, `created_at`

**patients**
- `id`, `name`, `birth_year` (optional), `colour`, `timezone` (default `Asia/Kolkata`), `created_by_user_id`, `created_at`, `deleted_at`

**patient_caretakers**
- `id`, `patient_id`, `user_id` (nullable while an invite is pending), `invited_phone_e164` (nullable), `relation` (`self` | `caretaker`), `status` (`pending` | `active` | `revoked`), `alarms_enabled` (boolean), `created_at`
- Unique `(patient_id, user_id)`

**medicines**
- `id`, `patient_id`, `name`, `type` (tablet, capsule, syrup, drops, injection, other)
- `strength_text` (optional), `food_instruction` (none, before, after, with)
- `prescribed_by` (optional text), `clinic_name` (optional text), `notes`
- `start_date`, `end_date`, `status` (`active` | `discontinued`), `discontinued_at`
- Stock (unused until Phase 11): `stock_enabled`, `stock_quantity`, `stock_unit`, `refill_threshold`
- `created_by_user_id`, `created_at`, `updated_at`

**schedules** (one row per time of day)
- `id`, `medicine_id`, `time_of_day` (HH:MM), `dose_amount`, `dose_unit`
- `repeat_type` (`daily` | `weekdays` | `every_n_days`), `weekdays` (list of 0 to 6), `every_n_days`, `anchor_date`
- `starts_on`, `ends_on` (null while active)
- Example: "Metformin 1 tablet at 8 AM and 1 tablet at 8 PM" = 2 rows.

**dose_events**
- `id`, `patient_id`, `medicine_id`, `schedule_id`
- `scheduled_at` (timestamptz, UTC)
- `status` (`pending` | `taken` | `skipped` | `missed`)
- `acted_at` (when the user confirmed), `is_late` (boolean), `marked_by_user_id`
- `medicine_name_snapshot`, `dose_snapshot`
- `last_client_op_id` (for safe retries), `note`
- `created_at`, `updated_at`
- Later: `photo_url`
- **Unique `(schedule_id, scheduled_at)`**

**device_tokens**
- `id`, `user_id`, `fcm_token` (unique), `platform`, `device_label`, `last_seen_at`

**audit_logs**
- `id`, `user_id`, `patient_id`, `action`, `entity_type`, `entity_id`, `changes` (JSON), `created_at`

### 10.3 Indexes

- `dose_events (patient_id, scheduled_at)` for Today and History
- `dose_events (schedule_id, scheduled_at)` unique, for duplicate prevention
- `patient_caretakers (user_id, status)` and `(patient_id, status)`
- `medicines (patient_id, status)`
- `schedules (medicine_id)` where `ends_on` is null
- `otp_codes (phone_e164, created_at)`
- `audit_logs (patient_id, created_at)`

### 10.4 Rules

- Every medicine belongs to a patient. Every schedule belongs to a medicine. Every dose belongs to a patient, medicine and schedule.
- Use **soft deletes** (`deleted_at`) for users and patients, so deletion can be handled safely and then purged.
- Past dose events are **never** deleted when a medicine is edited or discontinued.
- Use `timestamptz` everywhere. Store UTC. Convert to Asia/Kolkata for display.
- Use database transactions for sync and for confirmations.
- Keep migrations in version control. Never edit the production database by hand.

### 10.5 Data volume (why Postgres handles this easily)

- Example: 100 daily users × 2 profiles × 5 medicines × 3 doses = about **3,000 dose records a day**, about 1.1 million a year.
- That is small for PostgreSQL with the indexes above.

---

## 11. Security and privacy (from day one)

- HTTPS only.
- Tokens in the Android Keystore (via `react-native-keychain`). Rotate refresh tokens.
- Hash OTP codes and refresh tokens in the database.
- Rate limits on auth and on the heavy sync endpoint.
- Patient-level authorization on every request, with tests.
- Audit log for medicine, schedule and caretaker changes.
- Never send health data to affiliate or ad networks.
- Caretaker invites need acceptance and can be revoked.
- Safeguards for children's profiles (a guardian-managed profile, no child accounts).
- Privacy policy, consent screen, and **account and data deletion** (in the app and on the web). India's DPDP Act applies, so get a legal review before public launch.
- Show "Not medical advice" at onboarding and in Settings.
- Regular PostgreSQL backups, and **test restoring** them.
- Dependency updates and basic vulnerability checks.

---

## 12. Hosting, deployment and operations

- **Environments:** development, staging, production. Separate databases and secrets.
- **For about 100 users:** one small server running the Node API (PM2 or Docker) with PostgreSQL, behind HTTPS (Caddy or Nginx with Let's Encrypt). A managed PostgreSQL service with one small app host is an alternative.
- Pick hosting in Phase 3, after comparing current prices. A free app has to keep costs low, but backups must not be skipped.
- **Backups:** daily `pg_dump` to storage on a different machine or provider. Test a restore before launch.
- **Monitoring:** Sentry (app and API), uptime check on `/health`, server CPU, memory and disk alerts.
- **Logs:** pino to files, with rotation. Never log OTP codes in production or any health details.
- **Deployment:** Git-based, with migrations run on release, and a written rollback step.
- **SMS cost control:** daily cap, spending alert, cooldowns, per-phone and per-IP limits. Review SMS spending weekly.
- India SMS usually needs sender and template registration (DLT) through the provider. Start this early because it can take time.

---

## 13. Testing strategy

| Area | How |
|---|---|
| Schedule and dose generation | Unit tests (the most important tests). Cover daily, weekdays, every N days, several times a day, start and end dates, edits |
| Duplicate prevention | Run sync many times, in parallel. Count must not grow |
| Authorization | Try cross-family access on every route |
| Auth | Expired, wrong and reused OTPs. Rate limits. Token rotation |
| API | Supertest on the main flows |
| Offline queue | Confirm with no network, reconnect, check results and duplicates |
| Alarms | Physical devices. See the checklist in Phase 1 |
| Load | A simple script that simulates 100 users syncing and confirming |
| Backup restore | Restore to a clean database and check the data |

---

# PART A — MVP PHASES (works for about 100 users)

Sizes are relative effort: **S** small, **M** medium, **L** large.

---

## Phase 0 — Foundation `S`

**Goal:** a clean base to build on.

**Mobile**
- Create the React Native CLI project (TypeScript). Install Android Studio, JDK and SDK.
- Run on a real Android phone.
- Add navigation, folder structure and `theme.ts`.

**Backend and DB**
- Not started yet in this phase.

**Project**
- Git repo with `mobile/`, `backend/`, `docs/`.
- Add `docs/PLAN.md` (this file) and `CLAUDE.md`.
- ESLint and Prettier.

**Done when**
- The app runs on a real phone.
- The repo is clean and documented.

---

## Phase 1 — Android alarm feasibility spike `M`

**Goal:** prove local alarms work acceptably on real phones. **Do this before building the rest.**

**Mobile**
- Install the notification library and add the required permissions to the Android manifest.
- One test screen: "Ring in 2 minutes".
- Create 10 test medicines for 2 fake patients across 4 times.
- Group by patient and time. Keep separate alarms for separate patients.
- Use deterministic notification IDs. Use a rolling window.
- Check notification permission and exact-alarm access. Show a clear message if denied.

**Device checklist**
- App open, in background, and closed from recent apps
- Battery saver on
- Phone restarted
- Notification permission revoked
- Exact-alarm access revoked
- Silent mode and Do Not Disturb
- At least two phone brands if possible

**Deliverables**
- Working prototype
- Results table: phone model, Android version, what worked, what failed
- A list of the permissions and settings users must change
- A decision: keep this library or change approach

**Done when**
- Grouped alarms work without mixing patients.
- Refreshing does not create duplicate alarms.
- Permission problems are detected and explained.
- You know which conditions delay or block alarms.

**If this fails badly, stop and rethink before going further.**

---

## Phase 2 — Local-first app: Today, Add medicine, alarms, history `L`

**Goal:** a usable single-phone app with no backend yet.

**Mobile**
- Build the shared components (Button, Card, Chip, Text, ProgressBar, ProfileChip).
- Today screen, Medicines list, Add medicine form, Medicine detail, History, basic Settings.
- Local profile(s) with a profile switcher.
- Local storage behind a `storage` service, and a `medicineService` for all data access.
- Schedule generation on the phone (daily, selected weekdays, several times a day).
- Real local alarms from this data, grouped per patient.
- Taken, Skipped, Late, Snooze from the notification and from the app.
- Basic history and daily progress.

**Backend and DB**
- Not needed yet.

**Done when**
- You can add a medicine and get a real alarm on a real phone.
- You can confirm doses and see history.
- Two profiles on one phone ring separate alarms.

---

## Phase 3 — Backend and database foundation `M`

**Goal:** a running API connected to PostgreSQL.

**Backend**
- Express + TypeScript project with the folder structure above.
- Config per environment, pino logging, error handler, request validation, `GET /health`.
- Helmet, CORS, rate-limit middleware.

**Database**
- Prisma schema for all tables in section 10.
- First migration. Seed script with test data.
- Local Postgres for development.

**Operations**
- Choose hosting. Deploy a **staging** server with HTTPS.
- Automated daily backup script (even for staging).

**Done when**
- The mobile app can call `/health` on staging.
- The backend reads and writes PostgreSQL.
- Dev, staging and production secrets are separate.

---

## Phase 4 — Authentication (OTP and sessions) `M`

**Goal:** safe mobile-number login.

**Backend and DB**
- OTP request and verify endpoints, refresh, logout, `GET /me`.
- Phone normalisation (E.164), hashed codes, expiry, attempt limits.
- Per-phone and per-IP limits, resend cooldown, daily SMS cap.
- Fake SMS provider for development. Real provider behind an interface for staging and production.
- Refresh-token rotation and reuse detection.

**Mobile**
- Phone entry and OTP screens. Resend timer. Clear error messages.
- Secure token storage. Automatic refresh. Logout.
- Connect auth to the navigation (logged-out users see only the Auth stack).

**Done when**
- New and existing users can log in.
- Wrong or expired OTPs are rejected.
- Limits stop uncontrolled SMS sending.
- Logout ends the session.

---

## Phase 5 — Profiles and family `M`

**Goal:** one account manages one or many patients.

**Backend and DB**
- Patient CRUD with the self/caretaker link.
- Invite by mobile number, accept, decline, remove.
- `alarms_enabled` per link.
- Shared patient-access middleware, and tests for cross-family access.

**Mobile**
- Onboarding question: For me / For someone else / Both.
- Create, edit and list profiles. Colour and initials.
- Profile switcher on Today.
- Caretaker list, invite flow, accept screen.
- "Ring alarms on this phone" toggle per profile.

**Done when**
- One account manages several profiles.
- A profile can be shared with another account, and sharing can be removed.
- A user cannot reach profiles they are not linked to.

---

## Phase 6 — Medicines and schedules (connected) `L`

**Goal:** medicines and schedules saved on the server.

**Backend and DB**
- Medicine and schedule endpoints, with validation.
- The schedule edit rule: close old schedule, create new, remove future pending doses, keep history.
- Discontinue medicine.
- Audit log entries for changes.

**Mobile**
- Replace local data with API data in `medicineService`.
- Move existing local-only test data to the server (or reset it before the pilot).
- Optimistic updates, loading and error states.

**Done when**
- A patient can have 10 or more medicines, with several daily times.
- Medicines from different clinics sit together.
- Editing or discontinuing never erases history.

---

## Phase 7 — Dose events, sync and reminder refresh `L`

**Goal:** server-confirmed doses and reliable alarm refresh.

**Backend and DB**
- `POST /patients/:id/doses/sync` (idempotent, transactional).
- Confirm and bulk-confirm endpoints with first-writer-wins.
- Snapshot of medicine name and dose on each dose.
- History and summary endpoints.

**Mobile**
- Fetch the next N days, cache locally, rebuild alarms from the cache.
- Refresh on open, foreground, login, edits, and pull-to-refresh.
- Offline queue for confirmations with client operation IDs.
- Keep-alive reminder at the end of the alarm window.
- Show Due, Late and Missed from the rules in section 7.4.
- Detect and fix missing or outdated local alarms.

**Done when**
- No duplicate doses for the same schedule time, even with repeated or parallel syncs.
- No alarm mixes patients.
- Schedule changes update future alarms.
- Offline confirmations sync correctly, with no duplicates.

---

## Phase 8 — Caretaker dashboard and polish `M`

**Goal:** a clear view of the whole family.

**Mobile**
- Today overview for all profiles: "Mother 4/5 · Father 3/3 · Grandmother 2/4".
- Overdue and unconfirmed doses (shown after sync).
- Patient-wise history with who confirmed each dose.
- Alarm health screen: notification permission, exact-alarm access, battery-optimisation steps per phone brand.
- Empty states, loading states, friendly errors.
- Accessibility pass: text size, contrast, touch targets.

**Done when**
- A caretaker can see all patients' status quickly.
- Users can tell when their phone settings may block alarms, and know how to fix it.

---

## Phase 9 — Hardening and 100-user pilot release `L`

**Goal:** safe, stable, ready for real families.

**Backend**
- Rate-limit review. Authorization test pass.
- Production deployment, HTTPS, restore-tested backups, monitoring and alerts.
- Index and slow-query review.
- Real SMS provider live, with spending alerts.

**Mobile**
- Release build, signing, ProGuard/R8 checks.
- Privacy policy, consent screen, in-app account deletion.
- Sentry crash reporting.
- Device testing on several phone brands.

**Store**
- Prepare the Play Store listing and data-safety form. Check the current health-app declarations and exact-alarm permission rules.
- Check Play Console testing requirements for new developer accounts (some need a closed test with a minimum number of testers for some weeks).
- Internal test → closed test → production.

**Load and pilot test**
- Simulate 100 accounts with several profiles, many medicines, repeated syncs, parallel confirmations, offline and online switches.
- Run a real pilot with families and watch: API response times, error rates, database CPU, memory and connections, duplicate-dose attempts, alarm complaints, and OTP spend.

**MVP done when**
- Families can register, manage profiles, add medicines, get grouped alarms, confirm doses and see history.
- Data is isolated between families.
- Backups restore correctly and monitoring works.
- The app is stable for about 100 daily users **without** extra infrastructure.

**This is the first public release.**

---

# PART B — AFTER THE MVP

Each phase starts only when the MVP is stable.

---

## Phase 10 — Server-side missed-dose alerts `L`

**Goal:** tell other caretakers when a dose is not confirmed, even if nobody opens the app.

- Add a simple Node cron job (or a PostgreSQL-backed scheduler) inside the same backend.
- Add Firebase Cloud Messaging. Store device tokens.
- Mark doses `missed` after the grace period. Keep late confirmations as Late.
- Alert **other** caretakers first. Alert the original caretaker later if still unresolved.
- Profiles with no other caretaker: repeat local reminders at 10 and 20 minutes, then mark missed.
- Prevent duplicate alerts and double processing (database lock or `UPDATE ... WHERE` checks).
- Caretaker action buttons: view medicines, confirm with attribution.
- Monitor the cron job.

---

## Phase 11 — Stock management `M`

- Turn stock on per medicine, with quantity, unit and refill threshold.
- Reduce stock when a dose is confirmed Taken (never twice for the same dose).
- Manual stock correction. Low-stock warnings. Refill status.
- Expiry tracking only if users ask for it.

---

## Phase 12 — Photo confirmation `L`

- Caretaker turns on "photo required" per medicine.
- Camera, compression on the phone, upload to private S3-compatible storage.
- Photo URL on the dose event. Short-lived secure viewing links.
- Auto-delete photos after 30 to 60 days. Keep the dose record.
- Manual caretaker confirmation (with their name) as a fallback.
- Wording: a photo is supporting evidence, not proof the medicine was swallowed.
- Prescription photo as a plain attachment. OCR only later, always with human confirmation.

---

## Phase 13 — "My pharmacy" and Shop & Refill `M`

- **My pharmacy:** save a local shop's number. One tap to call or send a WhatsApp refill message. No commission.
- **Shop & Refill:** apply to affiliate networks or pharmacy partners directly. Confirm mobile-app traffic is allowed. Add partner links shown only when stock is low or when the user asks.
- Clear affiliate disclosure. Neutral list, never ranked by commission.
- Never send patient or medicine lists to any partner.
- No payments or delivery handled by the app. Do not sell medicines yourself.
- Check Google Play's pharmacy and health policies first.
- Partner availability, commission and rules change often, so verify before building.

---

## Phase 14 — Quality of life and reach `M`

- Profile claiming (a patient takes over their own profile with their own OTP).
- Languages: Hindi, Telugu, Urdu (add fonts and translations).
- Dose reports to share (PDF) with a doctor.
- Optional nearby medical stores and diagnostics (only if useful, clearly labelled, no ads on dose screens).

---

## Phase 15 — iOS (optional) `L`

- Apple developer account, iOS notification implementation, device testing, App Store review.
- Remember iOS limits how many local notifications can be pending, so the rolling window matters even more.

---

# PART C — SCALING PHASES (only when measurements justify them)

Do not build for millions of users before the product is proven. These numbers are planning thresholds, not guarantees. Real capacity depends on traffic, server size and database design.

---

## Scale A — about 100 to 1,000 daily users

**Triggers:** API slowdowns, rising database CPU, more support requests.

- Find slow endpoints with logs and `EXPLAIN`. Add missing indexes.
- Tune PostgreSQL connection pooling.
- Paginate all lists. Limit sync ranges.
- Better error monitoring and alerts.
- Faster, tested backup restore. Write a recovery runbook.
- Review SMS and hosting costs monthly.
- Watch cron execution and duplicate prevention (after Phase 10).
- Move to a bigger server size if needed.

**Keep the modular monolith.**

---

## Scale B — about 1,000 to 10,000 daily users

**Triggers:** a single server is regularly busy, cron jobs take too long, notification failures appear.

- Run a second API instance behind a load balancer if needed.
- Database-based locks so the cron job runs only once across instances.
- Move background work into a separate process **only if** it hurts API speed. Consider a PostgreSQL job queue such as pg-boss.
- Better FCM token cleanup. Notification retry and failure tracking.
- Query optimisation. Archive old dose events if the table grows large.
- Storage lifecycle rules for photos.
- Stronger operations alerts and a status page.

**Redis and BullMQ are still not automatic requirements.**

---

## Scale C — 10,000+ daily users

**Evaluate only from measured bottlenecks:**

- Horizontal API scaling and managed load balancing.
- Read replicas if reads dominate.
- Table partitioning for dose events by month.
- Dedicated worker process or queue.
- Central logging, tracing and dashboards.
- Disaster-recovery plan and automatic failover.
- Automated performance tests in the release process.
- Stronger abuse, OTP-fraud and referral-fraud protection.
- Dedicated support and moderation tooling.

Consider microservices only if team size, deployment needs or scaling boundaries clearly justify the added complexity.

---

# PART D — CAPACITY, RISKS AND CHECKLISTS

## 14. What 100 users actually needs

- The server is not the hard part at this size. One small server with PostgreSQL is enough if queries are indexed.
- The real risks are:
  1. **Android alarm reliability** (phone brands, battery managers, permissions)
  2. **OTP cost** and SMS delivery
  3. **Duplicate or wrong doses** from sync bugs
  4. **Privacy and security mistakes**
- Test with real phones and real families before adding features.

## 15. Main risks and how to handle them

| Risk | What to do |
|---|---|
| Alarms delayed or blocked | Spike test, in-app help, honest wording, keep-alive reminder |
| Alarms stop if the app is never opened | Keep-alive notification, longer window if tests allow |
| Patient has no phone and caretaker is away | Tell families clearly. Suggest a spare phone or second caretaker |
| SMS cost grows | Daily cap, rate limits, spending alerts, swappable provider |
| Duplicate dose records | Unique constraint, idempotent sync, parallel-sync tests |
| Notification library is not maintained | The original Notifee is archived. Use the maintained fork and keep it behind a `notifications` service |
| Store rejection | Read health-app and exact-alarm rules early. Prepare the data-safety form |
| Data leak across families | Central access middleware and cross-family tests |
| Free app costs more than expected | Track monthly cost. Plan donations, grants or optional partnerships before the cost grows |
| Wrong medical impression | No advice, no dose suggestions. Show disclaimers |

## 16. Open decisions to settle early

1. Hosting provider and server size (Phase 3).
2. OTP provider and sender or template registration (before Phase 4 goes live).
3. Exact notification package name and its behaviour after restart (Phase 1).
4. Alarm window length: 4 days or up to 7 (Phase 1 and 7).
5. Grace period for Missed (default 30 minutes).
6. Local storage choice: MMKV or AsyncStorage (Phase 2).
7. Whether to include profile photos later, or stay with initials and colours.
8. Legal review for privacy policy and DPDP Act (before Phase 9).

## 17. MVP final checklist

- [ ] Alarms tested on several real phones, results documented
- [ ] Grouped alarms never mix patients
- [ ] No duplicate dose records under repeated or parallel sync
- [ ] OTP login works with rate limits and daily cap
- [ ] Cross-family access tests all fail as expected
- [ ] Late, Skipped and Missed stay separate in history
- [ ] Offline confirmations sync correctly
- [ ] Alarm-health help screen is clear
- [ ] Privacy policy, consent and account deletion work
- [ ] Backups run and a restore was tested
- [ ] Monitoring and crash reporting are live
- [ ] 100-user load test passed
- [ ] Pilot families completed a full week of use
- [ ] Play Store listing and declarations are ready

---

# APPENDIX A — Rules for CLAUDE.md

```
Project: Family Medicine Reminder App (Android, bare React Native, Node/Express, Postgres/Prisma)

Rules
- Never merge two patients' medicines into one alarm.
- One dose_events row per scheduled dose. Unique (schedule_id, scheduled_at).
- Sync is idempotent. Use INSERT ... ON CONFLICT DO NOTHING.
- A late confirmation stays Late. Missed is not Skipped.
- Never delete past dose events when editing or discontinuing a medicine.
- Notification IDs are deterministic: patient_id + scheduled time.
- Screens never call the API or storage directly. Use features/ hooks and services/.
- Every patient route must pass the patient-access middleware.
- No Redis, no queues, no microservices.
- No medical advice, no dose suggestions, no brand recommendations.
- Do not claim alarms are guaranteed. Do not claim a photo proves a dose was taken.
- Never send health data to affiliate or ad networks.
- Never log OTP codes or health details in production.
- Time zone: Asia/Kolkata for now. Store UTC.
- Keep changes small and targeted. No big rewrites unless asked.
- One phase at a time. Finish DB -> API -> screen for each feature.
```

# APPENDIX B — First task

Create the React Native CLI project, run it on a real Android phone, and build the one-button alarm test: **"Ring in 2 minutes"**.
Test with the app closed, with battery saver on, and after a restart.
Write down the result per phone model. Do not build the rest until this is clear.
