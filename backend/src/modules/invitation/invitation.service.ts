import { CaretakerRelation, CaretakerStatus, InvitationStatus, Prisma } from '@prisma/client';
import { prisma } from '../../prisma/client';
import { AppError } from '../auth/auth.service';
import {
  generateInvitationCode,
  normalizeInvitationCode,
  hashInvitationCode,
  formatInvitationCodeDisplay,
} from '../../utils/invitationCrypto';
import {
  CreateInvitationInput,
  AcceptInvitationInput,
} from './invitation.schema';

export interface InvitationSummary {
  id: string;
  patientId: string;
  patientName: string;
  patientColour: string;
  inviterName: string;
  relation: CaretakerRelation;
  invitedPhone: string | null;
  status: InvitationStatus;
  expiresAt: Date;
  codeDisplay?: string;
  createdAt: Date;
}

export class InvitationService {
  /**
   * Generate a secure 8-character invitation code for a patient profile.
   * Can be redeemed by either a new user during registration or an existing user.
   */
  async createInvitation(
    patientId: string,
    inviterUserId: string,
    input: CreateInvitationInput
  ): Promise<{
    invitationId: string;
    code: string;
    relation: CaretakerRelation;
    expiresAt: Date;
    invitedPhone: string | null;
    invitedEmail: string | null;
    patient: {
      id: string;
      name: string;
      colour: string;
    };
  }> {
    const { relation, invitedPhone, invitedEmail } = input;
    const normalizedEmail = invitedEmail?.trim().toLowerCase() || null;

    // 1. Verify caller has active caretaker access or created the patient
    const patient = await prisma.patient.findFirst({
      where: {
        id: patientId,
        deletedAt: null,
        OR: [
          { createdByUserId: inviterUserId },
          {
            caretakers: {
              some: {
                userId: inviterUserId,
                status: CaretakerStatus.ACTIVE,
              },
            },
          },
        ],
      },
      select: {
        id: true,
        name: true,
        colour: true,
      },
    });

    if (!patient) {
      throw new AppError(
        404,
        'Patient profile not found or you lack permission to generate invitations',
        'PATIENT_NOT_FOUND'
      );
    }

    // 2. Generate crypto-random human-friendly code (CT-XXXX-XXXX)
    const rawCode = generateInvitationCode();
    const normalized = normalizeInvitationCode(rawCode);
    const inviteCodeHash = hashInvitationCode(normalized);

    // 3. Expiration: Strictly 24 hours from creation
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    // 4. Create single-use invitation record
    const invitation = await prisma.patientInvitation.create({
      data: {
        patientId,
        inviterUserId,
        inviteCodeHash,
        invitedPhone: invitedPhone || null,
        invitedEmail: normalizedEmail,
        relation,
        status: InvitationStatus.PENDING,
        expiresAt,
      },
    });

    // 5. Audit Log
    await prisma.auditLog.create({
      data: {
        userId: inviterUserId,
        patientId,
        action: 'INVITATION_CREATED',
        entityType: 'PATIENT_INVITATION',
        entityId: invitation.id,
        metadata: {
          relation,
          invitedPhone: invitedPhone || null,
          invitedEmail: normalizedEmail,
          expiresAt,
        },
      },
    });

    return {
      invitationId: invitation.id,
      code: rawCode,
      relation: invitation.relation,
      expiresAt: invitation.expiresAt,
      invitedPhone: invitation.invitedPhone,
      invitedEmail: invitation.invitedEmail,
      patient,
    };
  }

  /**
   * List all pending, non-expired invitations for a patient.
   */
  async listPendingInvitations(
    patientId: string,
    userId: string
  ): Promise<InvitationSummary[]> {
    const now = new Date();

    const invitations = await prisma.patientInvitation.findMany({
      where: {
        patientId,
        status: InvitationStatus.PENDING,
        expiresAt: { gt: now },
      },
      include: {
        patient: {
          select: {
            id: true,
            name: true,
            colour: true,
          },
        },
        inviterUser: {
          select: {
            name: true,
            phoneE164: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return invitations.map((inv) => ({
      id: inv.id,
      patientId: inv.patientId,
      patientName: inv.patient.name,
      patientColour: inv.patient.colour,
      inviterName: inv.inviterUser.name || inv.inviterUser.phoneE164 || 'CareTracker User',
      relation: inv.relation,
      invitedPhone: inv.invitedPhone,
      status: inv.status,
      expiresAt: inv.expiresAt,
      createdAt: inv.createdAt,
    }));
  }

  /**
   * Revoke an unused invitation code
   */
  async revokeInvitation(
    patientId: string,
    inviterUserId: string,
    invitationId: string
  ): Promise<{ message: string }> {
    const invitation = await prisma.patientInvitation.findFirst({
      where: {
        id: invitationId,
        patientId,
      },
    });

    if (!invitation) {
      throw new AppError(404, 'Invitation not found for this patient', 'INVITATION_NOT_FOUND');
    }

    if (invitation.status !== InvitationStatus.PENDING) {
      throw new AppError(
        400,
        `Cannot revoke invitation with status '${invitation.status}'`,
        'INVITATION_NOT_REVOCABLE'
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.patientInvitation.update({
        where: { id: invitation.id },
        data: { status: InvitationStatus.REVOKED },
      });

      await tx.auditLog.create({
        data: {
          userId: inviterUserId,
          patientId,
          action: 'INVITATION_REVOKED',
          entityType: 'PATIENT_INVITATION',
          entityId: invitation.id,
        },
      });
    });

    return { message: 'Invitation revoked successfully' };
  }

  /**
   * Pre-flight public validation of an invitation code.
   * Enables the mobile client to show a preview card before registration.
   */
  async validateInvitation(code: string): Promise<{
    valid: boolean;
    patient: {
      id: string;
      name: string;
      colour: string;
    };
    inviterName: string;
    relation: CaretakerRelation;
    requiresPhoneMatch: boolean;
    targetPhone: string | null;
  }> {
    const normalized = normalizeInvitationCode(code);
    const codeHash = hashInvitationCode(normalized);
    const now = new Date();

    const invitation = await prisma.patientInvitation.findUnique({
      where: { inviteCodeHash: codeHash },
      include: {
        patient: {
          select: {
            id: true,
            name: true,
            colour: true,
            deletedAt: true,
          },
        },
        inviterUser: {
          select: {
            name: true,
            phoneE164: true,
          },
        },
      },
    });

    if (!invitation || invitation.patient.deletedAt !== null) {
      throw new AppError(404, 'Invitation code does not exist', 'INVITATION_NOT_FOUND');
    }

    if (invitation.status === InvitationStatus.ACCEPTED) {
      throw new AppError(
        409,
        'This invitation code has already been redeemed',
        'INVITATION_ALREADY_USED'
      );
    }

    if (invitation.status === InvitationStatus.REVOKED) {
      throw new AppError(410, 'This invitation code has been revoked', 'INVITATION_REVOKED');
    }

    if (invitation.expiresAt <= now) {
      // Lazy mark expired
      await prisma.patientInvitation.update({
        where: { id: invitation.id },
        data: { status: InvitationStatus.EXPIRED },
      });
      throw new AppError(410, 'This invitation code has expired', 'INVITATION_EXPIRED');
    }

    return {
      valid: true,
      patient: {
        id: invitation.patient.id,
        name: invitation.patient.name,
        colour: invitation.patient.colour,
      },
      inviterName: invitation.inviterUser.name || invitation.inviterUser.phoneE164 || 'CareTracker User',
      relation: invitation.relation,
      requiresPhoneMatch: Boolean(invitation.invitedPhone),
      targetPhone: invitation.invitedPhone,
    };
  }

  /**
   * List active, unexpired pending invitations matching the signed-in user's email.
   */
  async listPendingForEmail(userEmail?: string | null) {
    const normalizedEmail = userEmail?.trim().toLowerCase();
    if (!normalizedEmail) return [];

    const now = new Date();
    const invites = await prisma.patientInvitation.findMany({
      where: {
        invitedEmail: { equals: normalizedEmail, mode: 'insensitive' },
        status: InvitationStatus.PENDING,
        expiresAt: { gt: now },
      },
      include: {
        patient: { select: { id: true, name: true, colour: true } },
        inviterUser: { select: { name: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
    });

    return invites.map((inv) => ({
      inviteId: inv.id,
      patientId: inv.patient.id,
      patientName: inv.patient.name,
      patientColour: inv.patient.colour,
      inviterName: inv.inviterUser.name || inv.inviterUser.email || 'Family Member',
      relation: inv.relation,
      expiresAt: inv.expiresAt,
    }));
  }

  /**
   * Accept an invitation for an already-authenticated user.
   * Supports code-based acceptance, email-bound inviteId acceptance, and legacy caretaker ID acceptance.
   */
  async acceptInvitation(
    userId: string,
    userPhone: string,
    input: AcceptInvitationInput,
    userEmail?: string | null
  ): Promise<{
    message: string;
    patient: {
      id: string;
      name: string;
      colour: string;
      userRelation: CaretakerRelation;
    };
  }> {
    const { code, inviteId, invitationId } = input;

    if (code) {
      return this.acceptByCode(userId, userPhone, code);
    }

    const targetId = inviteId || invitationId;
    if (targetId) {
      return this.acceptByInviteId(userId, userPhone, userEmail, targetId);
    }

    throw new AppError(400, 'Invalid invitation parameters', 'INVALID_PARAMETERS');
  }

  /**
   * Atomic acceptance via invitation code for an existing user.
   */
  private async acceptByCode(
    userId: string,
    userPhone: string,
    rawCode: string
  ): Promise<{
    message: string;
    patient: {
      id: string;
      name: string;
      colour: string;
      userRelation: CaretakerRelation;
    };
  }> {
    const normalized = normalizeInvitationCode(rawCode);
    const codeHash = hashInvitationCode(normalized);
    const now = new Date();

    return await prisma.$transaction(async (tx) => {
      // 1. Concurrency guard: Atomic update of status from PENDING to ACCEPTED
      const updated = await tx.patientInvitation.updateMany({
        where: {
          inviteCodeHash: codeHash,
          status: InvitationStatus.PENDING,
          expiresAt: { gt: now },
        },
        data: {
          status: InvitationStatus.ACCEPTED,
          acceptedByUserId: userId,
          acceptedAt: now,
        },
      });

      if (updated.count === 0) {
        // Query to provide a descriptive error message
        const existing = await tx.patientInvitation.findUnique({
          where: { inviteCodeHash: codeHash },
        });

        if (!existing) {
          throw new AppError(404, 'Invitation code not found', 'INVITATION_NOT_FOUND');
        }
        if (existing.status === InvitationStatus.ACCEPTED) {
          throw new AppError(
            409,
            'This invitation code has already been redeemed',
            'INVITATION_ALREADY_USED'
          );
        }
        if (existing.status === InvitationStatus.REVOKED) {
          throw new AppError(410, 'This invitation code has been revoked', 'INVITATION_REVOKED');
        }
        if (existing.expiresAt <= now) {
          throw new AppError(410, 'This invitation code has expired', 'INVITATION_EXPIRED');
        }
        throw new AppError(409, 'Invitation code unavailable', 'INVITATION_CONFLICT');
      }

      // 2. Fetch invitation details
      const invitation = await tx.patientInvitation.findUniqueOrThrow({
        where: { inviteCodeHash: codeHash },
        include: {
          patient: true,
        },
      });

      // 3. Exact Phone Match Enforcement (Correction 3)
      if (invitation.invitedPhone && invitation.invitedPhone !== userPhone) {
        throw new AppError(
          403,
          'This invitation code was sent to a different phone number',
          'INVITATION_PHONE_MISMATCH'
        );
      }

      // 4. Revocation Safeguard: Do NOT silently reactivate previously revoked caretakers (Correction 2)
      const existingLink = await tx.patientCaretaker.findFirst({
        where: {
          patientId: invitation.patientId,
          userId,
        },
      });

      if (existingLink) {
        if (existingLink.status === CaretakerStatus.REVOKED) {
          throw new AppError(
            403,
            'Your caretaking access for this patient was previously revoked and cannot be reactivated via invitation.',
            'CARETAKER_PREVIOUSLY_REVOKED'
          );
        }
        if (existingLink.status === CaretakerStatus.ACTIVE) {
          throw new AppError(
            400,
            'You are already an active caretaker for this patient',
            'CARETAKER_ALREADY_ACTIVE'
          );
        }
      }

      // 5. Create or activate PatientCaretaker relationship
      await tx.patientCaretaker.create({
        data: {
          patientId: invitation.patientId,
          userId,
          relation: invitation.relation,
          status: CaretakerStatus.ACTIVE,
        },
      });

      // 6. Audit Log
      await tx.auditLog.create({
        data: {
          userId,
          patientId: invitation.patientId,
          action: 'CARETAKER_ACCEPTED',
          entityType: 'PATIENT_INVITATION',
          entityId: invitation.id,
          metadata: { relation: invitation.relation },
        },
      });

      return {
        message: 'Patient profile linked successfully',
        patient: {
          id: invitation.patient.id,
          name: invitation.patient.name,
          colour: invitation.patient.colour,
          userRelation: invitation.relation,
        },
      };
    });
  }

  private async acceptByInviteId(
    userId: string,
    userPhone: string,
    userEmail: string | null | undefined,
    inviteId: string
  ): Promise<{
    message: string;
    patient: {
      id: string;
      name: string;
      colour: string;
      userRelation: CaretakerRelation;
    };
  }> {
    const now = new Date();
    const invitation = await prisma.patientInvitation.findUnique({
      where: { id: inviteId },
      include: { patient: true },
    });

    if (!invitation) {
      return this.acceptById(userId, userPhone, inviteId);
    }

    if (invitation.status !== InvitationStatus.PENDING || invitation.expiresAt <= now) {
      throw new AppError(410, 'This invitation is no longer active', 'INVITATION_EXPIRED');
    }

    if (
      invitation.invitedEmail &&
      invitation.invitedEmail.toLowerCase() !== userEmail?.trim().toLowerCase()
    ) {
      throw new AppError(403, 'Email mismatch for this invitation', 'INVITATION_EMAIL_MISMATCH');
    }

    return await prisma.$transaction(async (tx) => {
      const updated = await tx.patientInvitation.updateMany({
        where: {
          id: inviteId,
          status: InvitationStatus.PENDING,
          expiresAt: { gt: now },
        },
        data: {
          status: InvitationStatus.ACCEPTED,
          acceptedByUserId: userId,
          acceptedAt: now,
        },
      });

      if (updated.count === 0) {
        throw new AppError(409, 'This invitation has already been used', 'INVITATION_ALREADY_USED');
      }

      const existingLink = await tx.patientCaretaker.findFirst({
        where: { patientId: invitation.patientId, userId },
      });

      if (existingLink?.status === CaretakerStatus.REVOKED) {
        throw new AppError(403, 'Access was previously revoked', 'CARETAKER_PREVIOUSLY_REVOKED');
      }

      if (!existingLink) {
        await tx.patientCaretaker.create({
          data: {
            patientId: invitation.patientId,
            userId,
            relation: invitation.relation,
            status: CaretakerStatus.ACTIVE,
          },
        });
      }

      await tx.auditLog.create({
        data: {
          userId,
          patientId: invitation.patientId,
          action: 'CARETAKER_ACCEPTED',
          entityType: 'PATIENT_INVITATION',
          entityId: invitation.id,
          metadata: { relation: invitation.relation, via: 'email_banner' },
        },
      });

      return {
        message: 'Patient profile linked successfully',
        patient: {
          id: invitation.patient.id,
          name: invitation.patient.name,
          colour: invitation.patient.colour,
          userRelation: invitation.relation,
        },
      };
    });
  }

  /**
   * Legacy ID-based acceptance (for backward compatibility with phone-invite links)
   */
  private async acceptById(
    userId: string,
    userPhone: string,
    invitationId: string
  ): Promise<{
    message: string;
    patient: {
      id: string;
      name: string;
      colour: string;
      userRelation: CaretakerRelation;
    };
  }> {
    return await prisma.$transaction(async (tx) => {
      const invite = await tx.patientCaretaker.findUnique({
        where: { id: invitationId },
        include: { patient: true },
      });

      if (!invite || invite.status !== CaretakerStatus.PENDING) {
        throw new AppError(404, 'Pending invitation not found', 'INVITATION_NOT_FOUND');
      }

      if (invite.invitedPhone && invite.invitedPhone !== userPhone) {
        throw new AppError(403, 'Phone mismatch for invitation', 'INVITATION_PHONE_MISMATCH');
      }

      const updated = await tx.patientCaretaker.update({
        where: { id: invite.id },
        data: {
          userId,
          status: CaretakerStatus.ACTIVE,
        },
      });

      return {
        message: 'Invitation accepted successfully',
        patient: {
          id: invite.patient.id,
          name: invite.patient.name,
          colour: invite.patient.colour,
          userRelation: updated.relation,
        },
      };
    });
  }
}

export const invitationService = new InvitationService();
