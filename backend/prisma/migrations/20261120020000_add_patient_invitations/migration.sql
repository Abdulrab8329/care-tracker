-- CreateEnum
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'EXPIRED', 'REVOKED');

-- AlterTable: users (Add phone verification tracking, defaulting to unverified)
ALTER TABLE "users" ADD COLUMN "is_phone_verified" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN "phone_verified_at" TIMESTAMP(3);

-- Evidence-Based Verification Backfill:
-- Only mark a user as verified if there is historical evidence of a successfully consumed OTP code.
-- For verified users, record the verifiable timestamp from otp_codes.consumed_at.
-- Users without consumed OTP evidence remain is_phone_verified = false, phone_verified_at = NULL.
UPDATE "users" u
SET "is_phone_verified" = true,
    "phone_verified_at" = sub.earliest_consumed_at
FROM (
    SELECT "phone_e164", MIN("consumed_at") AS earliest_consumed_at
    FROM "otp_codes"
    WHERE "consumed_at" IS NOT NULL
    GROUP BY "phone_e164"
) sub
WHERE u."phone_e164" = sub."phone_e164";

-- CreateTable: patient_invitations
CREATE TABLE "patient_invitations" (
    "id" TEXT NOT NULL,
    "patient_id" TEXT NOT NULL,
    "inviter_user_id" TEXT NOT NULL,
    "invite_code_hash" TEXT NOT NULL,
    "invited_phone_e164" TEXT,
    "relation" "CaretakerRelation" NOT NULL DEFAULT 'OTHER',
    "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expires_at" TIMESTAMP(3) NOT NULL,
    "accepted_by_user_id" TEXT,
    "accepted_at" TIMESTAMP(3),
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "patient_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex: Unique index on invite code hash
CREATE UNIQUE INDEX "patient_invitations_invite_code_hash_key" ON "patient_invitations"("invite_code_hash");

-- CreateIndex: Lookup by patient and status
CREATE INDEX "patient_invitations_patient_id_status_idx" ON "patient_invitations"("patient_id", "status");

-- CreateIndex: Lookup by inviter
CREATE INDEX "patient_invitations_inviter_user_id_idx" ON "patient_invitations"("inviter_user_id");

-- CreateIndex: Lookup by targeted phone number and status
CREATE INDEX "patient_invitations_invited_phone_e164_status_idx" ON "patient_invitations"("invited_phone_e164", "status");

-- CreateIndex: Expiry index
CREATE INDEX "patient_invitations_expires_at_idx" ON "patient_invitations"("expires_at");

-- AddForeignKey
ALTER TABLE "patient_invitations" ADD CONSTRAINT "patient_invitations_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_invitations" ADD CONSTRAINT "patient_invitations_inviter_user_id_fkey" FOREIGN KEY ("inviter_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_invitations" ADD CONSTRAINT "patient_invitations_accepted_by_user_id_fkey" FOREIGN KEY ("accepted_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
