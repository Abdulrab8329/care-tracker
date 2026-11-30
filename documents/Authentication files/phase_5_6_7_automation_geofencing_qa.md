# Phases 5, 6 & 7: Missed-Dose Cron, Geofencing & Multi-Device QA

> **Parent Index:** [phases.md](file:///c:/KrisanTec%20Mobile/CareTracker/documents/Authentication%20files/phases.md)  
> **Source Specification:** [caretracker_auth_notification_technical_spec.md](file:///c:/KrisanTec%20Mobile/CareTracker/documents/Authentication%20files/caretracker_auth_notification_technical_spec.md)  
> **Priority:** P1 (High: Phases 5 & 7) | P2 (Secondary: Phase 6)  
> **Status:** `Not Started`  

---

## Tracking Summary

| Phase | Title | Priority | Status |
| :--- | :--- | :--- | :--- |
| **Phase 5** | Automated 15-Minute Missed-Dose Detector (`cron-job.org` + Secured Endpoint) | P1 (High) | `Not Started` |
| **Phase 6** | Place-Based Geofencing Reminders (Home & Clinic Radius) | P2 (Secondary) | `Not Started` |
| **Phase 7** | End-to-End Multi-Device Verification & OEM Battery Hardening | P1 (High) | `Not Started` |

---

## Prisma Database Schema Updates (DoseEvent)

Apply these updates to `backend/prisma/schema.prisma` to track missed-dose alert dispatch and prevent duplicate alerts:

```prisma
// Update DoseEvent model to track missed alert dispatch
model DoseEvent {
  // Existing fields preserved...
  id                       String      @id @default(uuid())
  patientId                String      @map("patient_id")
  medicineId               String      @map("medicine_id")
  scheduleId               String      @map("schedule_id")
  scheduledAt              DateTime    @map("scheduled_at")
  status                   DoseStatus  @default(UPCOMING)
  
  // New: Prevents spamming caretakers multiple times for the same missed dose
  missedAlertSent          Boolean     @default(false) @map("missed_alert_sent")
  missedAlertSentAt        DateTime?   @map("missed_alert_sent_at")

  // Existing relations...
  patient                  Patient     @relation(fields: [patientId], references: [id], onDelete: Restrict)
  medicine                 Medicine    @relation(fields: [medicineId], references: [id], onDelete: Restrict)
  schedule                 Schedule    @relation(fields: [scheduleId], references: [id], onDelete: Restrict)

  @@unique([scheduleId, scheduledAt])
  @@index([patientId, scheduledAt])
  @@index([status, scheduledAt, missedAlertSent]) // Fast index for cron-job.org missed-dose scanner
  @@map("dose_events")
}
```

- [ ] Update `DoseEvent` in `backend/prisma/schema.prisma` and apply migration

---

## Phase 5: Automated 15-Minute Missed-Dose Detector (`cron-job.org` + Secured Endpoint)

**Objective:** Automatically detect when a scheduled dose has not been marked as taken within 15 minutes of the due time, update status to `MISSED`, and alert the family caretaker—without exceeding Vercel Hobby tier limits.

### Action Items

1. **Keep `vercel.json` Free of Sub-Daily Crons:**
   - [ ] Confirm `vercel.json` does **not** contain `"schedule": "*/5 * * * *"` (Vercel Hobby only allows daily crons).

2. **Secured Missed-Dose Scanner Endpoint (`GET` / `POST /v1/cron/check-missed-doses`):**
   - [ ] Implement `backend/src/modules/dose/doseCron.controller.ts` and register route.
   - [ ] Enforce authorization via `CRON_SECRET` environment variable on Vercel:
     ```ts
     const authHeader = req.headers.authorization;
     if (!process.env.CRON_SECRET || authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
       return res.status(401).json({ error: 'Unauthorized cron trigger' });
     }
     ```
   - [ ] Query unconfirmed doses:
     ```ts
     const fifteenMinsAgo = new Date(Date.now() - 15 * 60 * 1000);
     const overdueDoses = await prisma.doseEvent.findMany({
       where: {
         status: DoseStatus.UPCOMING,
         scheduledAt: { lte: fifteenMinsAgo },
         missedAlertSent: false,
       },
       include: {
         patient: { select: { id: true, name: true } },
         medicine: { select: { name: true, strengthText: true } },
       },
       take: 50, // Batch limit per cron tick
     });
     ```

3. **Execute Status Transition & Alerting:**
   - [ ] Update `status: MISSED`, `missedAlertSent: true`, and `missedAlertSentAt: new Date()`.
   - [ ] Dispatch high-priority FCM push to patient's active caretakers:
     - **Title:** `🚨 Missed Dose Alert: ${patient.name}`
     - **Body:** `${patient.name} has not taken ${medicine.name} (${medicine.strengthText}) scheduled at ${timeStr}.`

4. **Configure `cron-job.org` (Free Tier):**
   - [ ] Create a free account on [cron-job.org](https://cron-job.org).
   - [ ] Add a cron job targeting `https://care-tracker-ruddy.vercel.app/v1/cron/check-missed-doses` every **5 minutes** (`*/5 * * * *`).
   - [ ] Add custom HTTP header: `Authorization: Bearer <YOUR_CRON_SECRET>`.

5. **Audit Logging:**
   - [ ] Record missed-dose transitions in `AuditLog` table for clinical tracking and adherence reporting.

---

## Phase 6: Place-Based Geofencing Reminders (Home & Clinic Radius)

**Objective:** Remind patients to take medicines or carry prescriptions when they arrive Home or visit their Doctor's Clinic (using lightweight native Android geofencing / `react-native-geolocation-service` + Notifee, without Expo unimodules).

### Action Items

1. **Location Permission Flow:**
   - [ ] Request `ACCESS_FINE_LOCATION` and `ACCESS_BACKGROUND_LOCATION` with clear elder-friendly explanation modal.

2. **Geofence Registration:**
   - [ ] Allow users in **Settings → Saved Places** to save:
     - **Home Location** (Latitude, Longitude, Radius: 150m)
     - **Clinic / Hospital Location** (Latitude, Longitude, Radius: 200m)

3. **Geofence Trigger Service:**
   - [ ] When device enters the registered boundary:
     - Check local storage for any pending or due medicines.
     - If pending medicines exist: Fire heads-up Notifee reminder: *"You've arrived at Home. Don't forget your evening medicines!"*

---

## Phase 7: End-to-End Multi-Device Verification & OEM Battery Hardening

**Objective:** Validate that notifications, alarms, and push alerts fire reliably across two physical devices and survive OEM aggressive power management.

### Action Items

1. **OEM Battery Optimization Whitelist Guide:**
   - [ ] Provide in-app wizard to guide users on MIUI / HyperOS (Xiaomi), ColorOS (Oppo/Realme), FuntouchOS (Vivo), and OxygenOS (OnePlus) to:
     - Enable **Autostart / Background Autostart**.
     - Set Battery Saver to **No Restrictions** (`ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS`).
     - Allow **Display Pop-up Windows while running in the background**.

2. **Two-Device Real-World Test Scenario:**
   - [ ] **Device 1 (Patient Phone):** Logged in via Google. Phone in Airplane mode / screen locked. Verify single exact Notifee alarm rings at scheduled time (no duplicate Kotlin alarm) with custom tone and medicine photo. Tap `[Skip]`.
   - [ ] **Device 2 (Caretaker Phone):** Phone on mobile data/Wi-Fi. Verify instant FCM notification arrives: *"Patient skipped Medicine (Time)"*.

3. **Simulate 15-Minute Missed Dose:**
   - [ ] Leave a scheduled dose un-acted for 15 minutes.
   - [ ] Verify `cron-job.org` triggers `/v1/cron/check-missed-doses` and Caretaker receives Missed Dose Alert (once only, `missedAlertSent = true`).
