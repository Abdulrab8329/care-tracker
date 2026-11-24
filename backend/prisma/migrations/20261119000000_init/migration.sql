-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "CaretakerRelation" AS ENUM ('SELF', 'MOTHER', 'FATHER', 'SPOUSE', 'CHILD', 'SIBLING', 'CAREGIVER', 'OTHER');

-- CreateEnum
CREATE TYPE "CaretakerStatus" AS ENUM ('PENDING', 'ACTIVE', 'REVOKED');

-- CreateEnum
CREATE TYPE "MedicineType" AS ENUM ('TABLET', 'CAPSULE', 'SYRUP', 'DROPS', 'INJECTION', 'INHALER', 'OTHER');

-- CreateEnum
CREATE TYPE "FoodInstruction" AS ENUM ('NONE', 'BEFORE', 'AFTER', 'WITH');

-- CreateEnum
CREATE TYPE "RecurrenceType" AS ENUM ('DAILY', 'WEEKDAYS', 'EVERY_N_DAYS', 'SPECIFIC_WEEKDAYS');

-- CreateEnum
CREATE TYPE "DoseStatus" AS ENUM ('UPCOMING', 'DUE', 'TAKEN', 'SKIPPED', 'MISSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ScheduleStatus" AS ENUM ('ACTIVE', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "MedicineStatus" AS ENUM ('ACTIVE', 'DISCONTINUED');

-- CreateTable: users
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "phone_e164" TEXT NOT NULL,
    "name" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_login_at" TIMESTAMP(3),
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable: otp_codes
CREATE TABLE "otp_codes" (
    "id" TEXT NOT NULL,
    "phone_e164" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "consumed_at" TIMESTAMP(3),
    "ip_address" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "otp_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable: refresh_tokens
CREATE TABLE "refresh_tokens" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "family_id" TEXT NOT NULL,
    "device_id" TEXT,
    "is_revoked" BOOLEAN NOT NULL DEFAULT false,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable: patients
CREATE TABLE "patients" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "birth_year" INTEGER,
    "colour" TEXT NOT NULL DEFAULT '#2563EB',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Kolkata',
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable: patient_caretakers
CREATE TABLE "patient_caretakers" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "user_id" TEXT,
    "invited_phone_e164" TEXT,
    "relation" "CaretakerRelation" NOT NULL DEFAULT 'OTHER',
    "status" "CaretakerStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_caretakers_pkey" PRIMARY KEY ("id")
);

-- CreateTable: device_patient_alarms
CREATE TABLE "device_patient_alarms" (
    "id" TEXT NOT NULL,
    "device_id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "alarms_enabled" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "device_patient_alarms_pkey" PRIMARY KEY ("id")
);

-- CreateTable: medicines
CREATE TABLE "medicines" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "MedicineType" NOT NULL DEFAULT 'TABLET',
    "strength_text" TEXT NOT NULL,
    "food_instruction" "FoodInstruction" NOT NULL DEFAULT 'NONE',
    "prescribed_by" TEXT,
    "clinic_name" TEXT,
    "notes" TEXT,
    "status" "MedicineStatus" NOT NULL DEFAULT 'ACTIVE',
    "discontinued_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "medicines_pkey" PRIMARY KEY ("id")
);

-- CreateTable: schedules
CREATE TABLE "schedules" (
    "id" TEXT NOT NULL,
    "medicine_id" TEXT NOT NULL,
    "status" "ScheduleStatus" NOT NULL DEFAULT 'ACTIVE',
    "recurrence_type" "RecurrenceType" NOT NULL,
    "interval_days" INTEGER,
    "selected_weekdays" INTEGER[],
    "time_of_day" TEXT NOT NULL,
    "dose_amount" TEXT NOT NULL DEFAULT '1 dose',
    "slot_label" TEXT,
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "anchor_date" DATE,
    "archived_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "schedules_pkey" PRIMARY KEY ("id")
);

-- CreateTable: dose_events
CREATE TABLE "dose_events" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "medicine_id" TEXT NOT NULL,
    "schedule_id" TEXT NOT NULL,
    "scheduled_at" TIMESTAMP(3) NOT NULL,
    "status" "DoseStatus" NOT NULL DEFAULT 'UPCOMING',
    "is_late" BOOLEAN NOT NULL DEFAULT false,
    "snoozed_until" TIMESTAMP(3),
    "acted_at" TIMESTAMP(3),
    "marked_by_user_id" TEXT,
    "marked_by_name_snapshot" TEXT,
    "medicine_name_snapshot" TEXT NOT NULL,
    "medicine_strength_snapshot" TEXT NOT NULL,
    "dose_snapshot" TEXT NOT NULL,
    "food_snapshot" TEXT,
    "note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dose_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable: audit_logs
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "user_id" TEXT,
    "patient_id" TEXT,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: users
CREATE UNIQUE INDEX "users_phone_e164_key" ON "users"("phone_e164");

-- CreateIndex: otp_codes
CREATE INDEX "otp_codes_phone_e164_created_at_idx" ON "otp_codes"("phone_e164", "created_at");

-- CreateIndex: refresh_tokens
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");

-- CreateIndex: patient_caretakers
CREATE INDEX "patient_caretakers_patient_id_status_idx" ON "patient_caretakers"("patient_id", "status");
CREATE INDEX "patient_caretakers_invited_phone_e164_status_idx" ON "patient_caretakers"("invited_phone_e164", "status");
CREATE INDEX "patient_caretakers_user_id_status_idx" ON "patient_caretakers"("user_id", "status");

-- CreateIndex: device_patient_alarms
CREATE UNIQUE INDEX "device_patient_alarms_device_id_patient_id_key" ON "device_patient_alarms"("device_id", "patient_id");

-- CreateIndex: medicines
CREATE INDEX "medicines_patient_id_status_idx" ON "medicines"("patient_id", "status");
CREATE UNIQUE INDEX "medicines_id_patient_id_key" ON "medicines"("id", "patient_id");

-- CreateIndex: schedules
CREATE INDEX "schedules_medicine_id_status_idx" ON "schedules"("medicine_id", "status");
CREATE UNIQUE INDEX "schedules_id_medicine_id_key" ON "schedules"("id", "medicine_id");

-- CreateIndex: dose_events
CREATE INDEX "dose_events_patient_id_scheduled_at_idx" ON "dose_events"("patient_id", "scheduled_at");
CREATE INDEX "dose_events_marked_by_user_id_idx" ON "dose_events"("marked_by_user_id");
CREATE UNIQUE INDEX "dose_events_schedule_id_scheduled_at_key" ON "dose_events"("schedule_id", "scheduled_at");

-- CreateIndex: audit_logs
CREATE INDEX "audit_logs_patient_id_created_at_idx" ON "audit_logs"("patient_id", "created_at");

-- AddForeignKey: refresh_tokens -> users
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey: patients -> users (Patient Creator)
ALTER TABLE "patients" ADD CONSTRAINT "patients_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: patient_caretakers -> patients
ALTER TABLE "patient_caretakers" ADD CONSTRAINT "patient_caretakers_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: patient_caretakers -> users
ALTER TABLE "patient_caretakers" ADD CONSTRAINT "patient_caretakers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey: device_patient_alarms -> patients
ALTER TABLE "device_patient_alarms" ADD CONSTRAINT "device_patient_alarms_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: medicines -> patients
ALTER TABLE "medicines" ADD CONSTRAINT "medicines_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: schedules -> medicines
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_medicine_id_fkey" FOREIGN KEY ("medicine_id") REFERENCES "medicines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: dose_events -> patients
ALTER TABLE "dose_events" ADD CONSTRAINT "dose_events_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: dose_events -> medicines (Composite FK: medicine belongs to patient)
ALTER TABLE "dose_events" ADD CONSTRAINT "dose_events_medicine_id_patient_id_fkey" FOREIGN KEY ("medicine_id", "patient_id") REFERENCES "medicines"("id", "patient_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: dose_events -> schedules (Composite FK: schedule belongs to medicine)
ALTER TABLE "dose_events" ADD CONSTRAINT "dose_events_schedule_id_medicine_id_fkey" FOREIGN KEY ("schedule_id", "medicine_id") REFERENCES "schedules"("id", "medicine_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey: dose_events -> users (Non-destructive actor audit)
ALTER TABLE "dose_events" ADD CONSTRAINT "dose_events_marked_by_user_id_fkey" FOREIGN KEY ("marked_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey: audit_logs -> users
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey: audit_logs -> patients
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- =========================================================================
-- CUSTOM POSTGRESQL CONSTRAINTS & PARTIAL UNIQUE INDEXES
-- =========================================================================

-- 1. Partial Unique Index: Prevent duplicate PENDING invitations for the same patient and phone number
CREATE UNIQUE INDEX "unique_pending_patient_phone_invite" 
ON "patient_caretakers" ("patient_id", "invited_phone_e164") 
WHERE "status" = 'PENDING';

-- 2. Partial Unique Index: Prevent duplicate ACTIVE caretaker links for the same patient and registered user
CREATE UNIQUE INDEX "unique_active_user_patient_link" 
ON "patient_caretakers" ("patient_id", "user_id") 
WHERE "user_id" IS NOT NULL AND "status" != 'REVOKED';

-- 3. CHECK Constraint: Caretaker record state validity
-- PENDING: requires invited_phone_e164 IS NOT NULL AND user_id IS NULL
-- ACTIVE: requires user_id IS NOT NULL
-- REVOKED: preserves historical relationship information (at least one identifier must be present)
ALTER TABLE "patient_caretakers" 
ADD CONSTRAINT "chk_caretaker_status_consistency" 
CHECK (
  ("status" = 'PENDING' AND "invited_phone_e164" IS NOT NULL AND "user_id" IS NULL) OR
  ("status" = 'ACTIVE' AND "user_id" IS NOT NULL) OR
  ("status" = 'REVOKED' AND ("user_id" IS NOT NULL OR "invited_phone_e164" IS NOT NULL))
);

-- 4. CHECK Constraint: Strict HH:mm 24-hour time of day validation
ALTER TABLE "schedules" 
ADD CONSTRAINT "chk_schedule_time_format" 
CHECK ("time_of_day" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$');

-- 5. CHECK Constraint: Interval validation when recurrence is EVERY_N_DAYS
ALTER TABLE "schedules" 
ADD CONSTRAINT "chk_schedule_interval" 
CHECK (
  "recurrence_type" != 'EVERY_N_DAYS' OR 
  ("interval_days" IS NOT NULL AND "interval_days" >= 1)
);
