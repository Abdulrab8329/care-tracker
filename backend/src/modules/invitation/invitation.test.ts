import { CaretakerRelation, CaretakerStatus, InvitationStatus } from '@prisma/client';
import {
  generateInvitationCode,
  normalizeInvitationCode,
  hashInvitationCode,
  formatInvitationCodeDisplay,
} from '../../utils/invitationCrypto';
import { invitationService } from './invitation.service';
import { authService } from '../auth/auth.service';
import { prisma } from '../../prisma/client';

describe('Phase 3B - Pilot Invitation-Code Onboarding & Dual-Auth Strategy', () => {
  describe('Invitation Crypto Utilities', () => {
    it('should generate valid 8-character uppercase alphanumeric code with CT- prefix', () => {
      const code = generateInvitationCode();
      expect(code).toMatch(/^CT-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
      expect(code).not.toMatch(/[01OILoil]/);
    });

    it('should normalize codes by stripping hyphens and whitespace and converting to uppercase', () => {
      expect(normalizeInvitationCode(' ct - 8k4p-92mx ')).toBe('CT8K4P92MX');
      expect(normalizeInvitationCode('CT-8K4P-92MX')).toBe('CT8K4P92MX');
      expect(normalizeInvitationCode('ct8k4p92mx')).toBe('CT8K4P92MX');
    });

    it('should generate consistent SHA-256 hash for identical normalized codes', () => {
      const hash1 = hashInvitationCode(normalizeInvitationCode('CT-8K4P-92MX'));
      const hash2 = hashInvitationCode(normalizeInvitationCode('ct-8k4p-92mx'));
      expect(hash1).toBe(hash2);
      expect(hash1).toHaveLength(64);
    });

    it('should correctly format code for UI display', () => {
      expect(formatInvitationCodeDisplay('CT8K4P92MX')).toBe('CT-8K4P-92MX');
      expect(formatInvitationCodeDisplay('8K4P92MX')).toBe('CT-8K4P-92MX');
    });
  });

  describe('Invitation Lifecycle & Concurrency Invariants', () => {
    const runId = Date.now().toString().slice(-5);
    const inviterPhone = `+9198111${runId}`;
    const targetPhone1 = `+9198222${runId}`;
    const targetPhone2 = `+9198333${runId}`;
    const targetPhone3 = `+9198444${runId}`;

    let testInviterId: string;
    let testPatientId: string;

    beforeAll(async () => {
      const user = await prisma.user.create({
        data: {
          phoneE164: inviterPhone,
          name: 'Test Inviter Caretaker',
          isPhoneVerified: true,
          phoneVerifiedAt: new Date(),
        },
      });
      testInviterId = user.id;

      const patient = await prisma.patient.create({
        data: {
          name: 'Test Kamala',
          colour: '#EC4899',
          createdByUserId: testInviterId,
        },
      });
      testPatientId = patient.id;

      await prisma.patientCaretaker.create({
        data: {
          patientId: testPatientId,
          userId: testInviterId,
          relation: CaretakerRelation.CHILD,
          status: CaretakerStatus.ACTIVE,
        },
      });
    });

    afterAll(async () => {
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { patientId: testPatientId },
            { user: { phoneE164: { in: [inviterPhone, targetPhone1, targetPhone2, targetPhone3] } } },
          ],
        },
      });
      await prisma.devicePatientAlarm.deleteMany({
        where: { patientId: testPatientId },
      });
      await prisma.patientInvitation.deleteMany({
        where: { patientId: testPatientId },
      });
      await prisma.patientCaretaker.deleteMany({
        where: { patientId: testPatientId },
      });
      await prisma.patient.deleteMany({
        where: { id: testPatientId },
      });
      await prisma.refreshToken.deleteMany({
        where: { user: { phoneE164: { in: [inviterPhone, targetPhone1, targetPhone2, targetPhone3] } } },
      });
      await prisma.otpCode.deleteMany({
        where: { phoneE164: { in: [inviterPhone, targetPhone1, targetPhone2, targetPhone3] } },
      });
      await prisma.user.deleteMany({
        where: { phoneE164: { in: [inviterPhone, targetPhone1, targetPhone2, targetPhone3] } },
      });
    });

    it('should create an invitation with single-use 24-hour expiration and hashed storage', async () => {
      const result = await invitationService.createInvitation(testPatientId, testInviterId, {
        relation: CaretakerRelation.MOTHER,
      });

      expect(result.code).toMatch(/^CT-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/);
      expect(result.relation).toBe(CaretakerRelation.MOTHER);
      expect(result.patient.id).toBe(testPatientId);

      const diffHours = (result.expiresAt.getTime() - Date.now()) / (1000 * 60 * 60);
      expect(diffHours).toBeGreaterThan(23.9);
      expect(diffHours).toBeLessThan(24.1);

      const dbRecord = await prisma.patientInvitation.findUnique({
        where: { id: result.invitationId },
      });
      expect(dbRecord).not.toBeNull();
      expect(dbRecord?.inviteCodeHash).toBe(hashInvitationCode(normalizeInvitationCode(result.code)));
      expect(dbRecord?.status).toBe(InvitationStatus.PENDING);
    });

    it('should allow public pre-flight validation of active codes', async () => {
      const created = await invitationService.createInvitation(testPatientId, testInviterId, {
        relation: CaretakerRelation.MOTHER,
      });

      const validation = await invitationService.validateInvitation(created.code);
      expect(validation.valid).toBe(true);
      expect(validation.patient.name).toBe('Test Kamala');
      expect(validation.patient.colour).toBe('#EC4899');
      expect(validation.inviterName).toBe('Test Inviter Caretaker');
    });

    it('should enforce exact phone match if invitedPhone was specified', async () => {
      const created = await invitationService.createInvitation(testPatientId, testInviterId, {
        relation: CaretakerRelation.MOTHER,
        invitedPhone: targetPhone1,
      });

      await expect(
        authService.registerWithInvite({
          code: created.code,
          name: 'Wrong Phone User',
          phoneE164: targetPhone2,
        })
      ).rejects.toMatchObject({
        statusCode: 403,
        code: 'INVITATION_PHONE_MISMATCH',
      });

      const dbInvite = await prisma.patientInvitation.findUnique({
        where: { id: created.invitationId },
      });
      expect(dbInvite?.status).toBe(InvitationStatus.PENDING);
    });

    it('should register new user with unverified phone status and link patient atomically', async () => {
      const created = await invitationService.createInvitation(testPatientId, testInviterId, {
        relation: CaretakerRelation.MOTHER,
        invitedPhone: targetPhone1,
      });

      const regResult = await authService.registerWithInvite({
        code: created.code,
        name: 'Kamala Mother',
        phoneE164: targetPhone1,
        deviceId: 'test-device-uuid',
      });

      // Verification checks: New users onboarded via code are unverified!
      expect(regResult.user.phoneE164).toBe(targetPhone1);
      expect(regResult.user.isPhoneVerified).toBe(false);
      expect(regResult.user.phoneVerifiedAt).toBeNull();

      // Tokens check
      expect(regResult.tokens.accessToken).toBeDefined();
      expect(regResult.tokens.refreshToken).toBeDefined();

      // Patient relationship check
      expect(regResult.patient.id).toBe(testPatientId);
      expect(regResult.patient.userRelation).toBe(CaretakerRelation.MOTHER);

      const activeLink = await prisma.patientCaretaker.findFirst({
        where: {
          patientId: testPatientId,
          userId: regResult.user.id,
          status: CaretakerStatus.ACTIVE,
        },
      });
      expect(activeLink).not.toBeNull();
      expect(activeLink?.relation).toBe(CaretakerRelation.MOTHER);

      const dbInvite = await prisma.patientInvitation.findUnique({
        where: { id: created.invitationId },
      });
      expect(dbInvite?.status).toBe(InvitationStatus.ACCEPTED);
      expect(dbInvite?.acceptedByUserId).toBe(regResult.user.id);
    });

    it('should prevent double-redemption of a single-use code', async () => {
      const created = await invitationService.createInvitation(testPatientId, testInviterId, {
        relation: CaretakerRelation.FATHER,
      });

      await authService.registerWithInvite({
        code: created.code,
        name: 'Father User',
        phoneE164: targetPhone2,
      });

      await expect(
        authService.registerWithInvite({
          code: created.code,
          name: 'Another User',
          phoneE164: targetPhone3,
        })
      ).rejects.toMatchObject({
        statusCode: 409,
        code: 'INVITATION_ALREADY_USED',
      });
    });

    it('should NOT silently reactivate previously revoked caretaker links', async () => {
      const revokedUser = await prisma.user.create({
        data: {
          phoneE164: targetPhone3,
          name: 'Previously Revoked Caretaker',
        },
      });

      await prisma.patientCaretaker.create({
        data: {
          patientId: testPatientId,
          userId: revokedUser.id,
          relation: CaretakerRelation.CAREGIVER,
          status: CaretakerStatus.REVOKED,
        },
      });

      const created = await invitationService.createInvitation(testPatientId, testInviterId, {
        relation: CaretakerRelation.CAREGIVER,
      });

      await expect(
        invitationService.acceptInvitation(revokedUser.id, revokedUser.phoneE164, {
          code: created.code,
        })
      ).rejects.toMatchObject({
        statusCode: 403,
        code: 'CARETAKER_PREVIOUSLY_REVOKED',
      });
    });

    it('should verify OTP and set isPhoneVerified = true and phoneVerifiedAt', async () => {
      const req = await authService.requestOtp(targetPhone1);
      const otpCode = req.debugOtp || '123456';

      const verifyResult = await authService.verifyOtp(targetPhone1, otpCode);

      expect(verifyResult.user.isPhoneVerified).toBe(true);
      expect(verifyResult.user.phoneVerifiedAt).toBeInstanceOf(Date);

      const dbUser = await prisma.user.findUnique({
        where: { phoneE164: targetPhone1 },
      });
      expect(dbUser?.isPhoneVerified).toBe(true);
      expect(dbUser?.phoneVerifiedAt).toBeInstanceOf(Date);
    });
  });
});
