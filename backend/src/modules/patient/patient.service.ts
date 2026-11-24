import { CaretakerRelation, CaretakerStatus, DoseStatus, MedicineStatus, ScheduleStatus } from '@prisma/client';
import { prisma } from '../../prisma/client';
import { AppError } from '../auth/auth.service';
import {
  CaretakerSummary,
  CreatePatientInput,
  InviteCaretakerInput,
  PatientSummary,
  UpdatePatientInput,
} from './patient.types';

export class PatientService {
  /**
   * Create a new patient and assign caller as active caretaker
   */
  async createPatient(userId: string, input: CreatePatientInput): Promise<PatientSummary> {
    return await prisma.$transaction(async (tx) => {
      // 1. Create Patient
      const patient = await tx.patient.create({
        data: {
          name: input.name,
          birthYear: input.birthYear || null,
          colour: input.colour,
          timezone: input.timezone,
          createdByUserId: userId,
        },
      });

      // 2. Link creator as an ACTIVE caretaker
      const caretaker = await tx.patientCaretaker.create({
        data: {
          patientId: patient.id,
          userId,
          relation: input.creatorRelation,
          status: CaretakerStatus.ACTIVE,
        },
      });

      // 3. Initialize device alarm preference if deviceId supplied
      if (input.deviceId) {
        await tx.devicePatientAlarm.create({
          data: {
            deviceId: input.deviceId,
            patientId: patient.id,
            alarmsEnabled: true,
          },
        });
      }

      // 4. Audit Log
      await tx.auditLog.create({
        data: {
          userId,
          patientId: patient.id,
          action: 'PATIENT_CREATED',
          entityType: 'PATIENT',
          entityId: patient.id,
          metadata: {
            name: patient.name,
            creatorRelation: caretaker.relation,
          },
        },
      });

      return {
        id: patient.id,
        name: patient.name,
        birthYear: patient.birthYear,
        colour: patient.colour,
        timezone: patient.timezone,
        createdByUserId: patient.createdByUserId,
        createdAt: patient.createdAt,
        activeMedicinesCount: 0,
        caretakersCount: 1,
        userRelation: caretaker.relation,
      };
    });
  }

  /**
   * List all patients where user is creator or an active caretaker
   */
  async listPatients(userId: string): Promise<PatientSummary[]> {
    const patients = await prisma.patient.findMany({
      where: {
        deletedAt: null,
        OR: [
          { createdByUserId: userId },
          {
            caretakers: {
              some: {
                userId,
                status: CaretakerStatus.ACTIVE,
              },
            },
          },
        ],
      },
      include: {
        _count: {
          select: {
            medicines: { where: { status: MedicineStatus.ACTIVE } },
            caretakers: { where: { status: CaretakerStatus.ACTIVE } },
          },
        },
        caretakers: {
          where: {
            userId,
            status: CaretakerStatus.ACTIVE,
          },
          select: {
            relation: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return patients.map((p) => ({
      id: p.id,
      name: p.name,
      birthYear: p.birthYear,
      colour: p.colour,
      timezone: p.timezone,
      createdByUserId: p.createdByUserId,
      createdAt: p.createdAt,
      activeMedicinesCount: p._count.medicines,
      caretakersCount: p._count.caretakers,
      userRelation: p.caretakers[0]?.relation || null,
    }));
  }

  /**
   * Fetch a single patient's detailed profile
   */
  async getPatientById(patientId: string, userId: string): Promise<PatientSummary> {
    const patient = await prisma.patient.findFirst({
      where: {
        id: patientId,
        deletedAt: null,
      },
      include: {
        _count: {
          select: {
            medicines: { where: { status: MedicineStatus.ACTIVE } },
            caretakers: { where: { status: CaretakerStatus.ACTIVE } },
          },
        },
        caretakers: {
          where: {
            userId,
            status: CaretakerStatus.ACTIVE,
          },
          select: {
            relation: true,
          },
        },
      },
    });

    if (!patient) {
      throw new AppError(404, 'Patient profile not found', 'PATIENT_NOT_FOUND');
    }

    return {
      id: patient.id,
      name: patient.name,
      birthYear: patient.birthYear,
      colour: patient.colour,
      timezone: patient.timezone,
      createdByUserId: patient.createdByUserId,
      createdAt: patient.createdAt,
      activeMedicinesCount: patient._count.medicines,
      caretakersCount: patient._count.caretakers,
      userRelation: patient.caretakers[0]?.relation || null,
    };
  }

  /**
   * Update patient details
   */
  async updatePatient(patientId: string, userId: string, input: UpdatePatientInput): Promise<PatientSummary> {
    return await prisma.$transaction(async (tx) => {
      const updated = await tx.patient.update({
        where: { id: patientId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.birthYear !== undefined ? { birthYear: input.birthYear } : {}),
          ...(input.colour !== undefined ? { colour: input.colour } : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        },
        include: {
          _count: {
            select: {
              medicines: { where: { status: MedicineStatus.ACTIVE } },
              caretakers: { where: { status: CaretakerStatus.ACTIVE } },
            },
          },
          caretakers: {
            where: {
              userId,
              status: CaretakerStatus.ACTIVE,
            },
            select: {
              relation: true,
            },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          patientId: updated.id,
          action: 'PATIENT_UPDATED',
          entityType: 'PATIENT',
          entityId: updated.id,
          metadata: input as any,
        },
      });

      return {
        id: updated.id,
        name: updated.name,
        birthYear: updated.birthYear,
        colour: updated.colour,
        timezone: updated.timezone,
        createdByUserId: updated.createdByUserId,
        createdAt: updated.createdAt,
        activeMedicinesCount: updated._count.medicines,
        caretakersCount: updated._count.caretakers,
        userRelation: updated.caretakers[0]?.relation || null,
      };
    });
  }

  /**
   * Soft-delete patient profile (preserves historical doses and adherence)
   */
  async deletePatient(patientId: string, userId: string): Promise<{ message: string }> {
    await prisma.$transaction(async (tx) => {
      const now = new Date();

      // 1. Soft-delete patient
      await tx.patient.update({
        where: { id: patientId },
        data: { deletedAt: now },
      });

      // 2. Discontinue active medicines
      await tx.medicine.updateMany({
        where: { patientId, status: MedicineStatus.ACTIVE },
        data: { status: MedicineStatus.DISCONTINUED, discontinuedAt: now },
      });

      // 3. Archive active schedules
      const schedules = await tx.schedule.findMany({
        where: { medicine: { patientId }, status: ScheduleStatus.ACTIVE },
        select: { id: true },
      });

      if (schedules.length > 0) {
        const scheduleIds = schedules.map((s) => s.id);
        await tx.schedule.updateMany({
          where: { id: { in: scheduleIds } },
          data: { status: ScheduleStatus.ARCHIVED, archivedAt: now },
        });

        // 4. Cancel only future unconfirmed dose events
        await tx.doseEvent.updateMany({
          where: {
            scheduleId: { in: scheduleIds },
            scheduledAt: { gt: now },
            status: { in: [DoseStatus.UPCOMING, DoseStatus.DUE] },
          },
          data: { status: DoseStatus.CANCELLED },
        });
      }

      // 5. Audit Log
      await tx.auditLog.create({
        data: {
          userId,
          patientId,
          action: 'PATIENT_DELETED',
          entityType: 'PATIENT',
          entityId: patientId,
          metadata: { deletedAt: now },
        },
      });
    });

    return { message: 'Patient profile archived successfully' };
  }

  /**
   * Invite a new caretaker by E.164 phone number
   */
  async inviteCaretaker(
    patientId: string,
    invitingUserId: string,
    input: InviteCaretakerInput
  ): Promise<CaretakerSummary> {
    const { invitedPhone, relation } = input;

    // 1. Check if the invited phone is already an ACTIVE caretaker
    const existingActive = await prisma.patientCaretaker.findFirst({
      where: {
        patientId,
        status: CaretakerStatus.ACTIVE,
        OR: [
          { invitedPhone },
          { user: { phoneE164: invitedPhone } },
        ],
      },
    });

    if (existingActive) {
      throw new AppError(
        400,
        'This phone number is already an active caretaker for this patient',
        'CARETAKER_ALREADY_ACTIVE'
      );
    }

    // 2. Check if there is already a PENDING invitation for this phone number
    const existingPending = await prisma.patientCaretaker.findFirst({
      where: {
        patientId,
        invitedPhone,
        status: CaretakerStatus.PENDING,
      },
    });

    if (existingPending) {
      throw new AppError(
        400,
        'An invitation is already pending for this phone number',
        'INVITATION_ALREADY_PENDING'
      );
    }

    // 3. Create pending invitation (userId is NULL until accepted)
    const invitation = await prisma.patientCaretaker.create({
      data: {
        patientId,
        userId: null,
        invitedPhone,
        relation,
        status: CaretakerStatus.PENDING,
      },
    });

    // 4. Audit Log
    await prisma.auditLog.create({
      data: {
        userId: invitingUserId,
        patientId,
        action: 'CARETAKER_INVITED',
        entityType: 'CARETAKER',
        entityId: invitation.id,
        metadata: { invitedPhone, relation },
      },
    });

    return {
      id: invitation.id,
      patientId: invitation.patientId,
      userId: null,
      userName: null,
      phone: invitation.invitedPhone!,
      relation: invitation.relation,
      status: invitation.status,
      createdAt: invitation.createdAt,
    };
  }

  /**
   * List all caretakers (active and pending) for a patient
   */
  async listCaretakers(patientId: string): Promise<CaretakerSummary[]> {
    const caretakers = await prisma.patientCaretaker.findMany({
      where: {
        patientId,
        status: { in: [CaretakerStatus.ACTIVE, CaretakerStatus.PENDING] },
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            phoneE164: true,
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });

    return caretakers.map((c) => ({
      id: c.id,
      patientId: c.patientId,
      userId: c.userId,
      userName: c.user?.name || null,
      phone: c.user?.phoneE164 || c.invitedPhone || '',
      relation: c.relation,
      status: c.status,
      createdAt: c.createdAt,
    }));
  }

  /**
   * Accept an invitation sent to the authenticated user's phone number
   */
  async acceptInvitation(invitationId: string, userId: string, userPhone: string): Promise<CaretakerSummary> {
    return await prisma.$transaction(async (tx) => {
      const invitation = await tx.patientCaretaker.findUnique({
        where: { id: invitationId },
        include: { patient: true },
      });

      if (!invitation || invitation.status !== CaretakerStatus.PENDING) {
        throw new AppError(404, 'Pending invitation not found or has expired', 'INVITATION_NOT_FOUND');
      }

      if (invitation.invitedPhone !== userPhone) {
        throw new AppError(
          403,
          'This invitation was sent to a different phone number',
          'INVITATION_PHONE_MISMATCH'
        );
      }

      // Check if user is already an active caretaker for this patient under another record
      const alreadyActive = await tx.patientCaretaker.findFirst({
        where: {
          patientId: invitation.patientId,
          userId,
          status: CaretakerStatus.ACTIVE,
        },
      });

      if (alreadyActive) {
        // Mark invitation as revoked since user is already active
        await tx.patientCaretaker.update({
          where: { id: invitation.id },
          data: { status: CaretakerStatus.REVOKED },
        });
        throw new AppError(400, 'You are already an active caretaker for this patient', 'ALREADY_ACTIVE');
      }

      // Accept invitation: transition to ACTIVE and associate userId
      const updated = await tx.patientCaretaker.update({
        where: { id: invitation.id },
        data: {
          userId,
          status: CaretakerStatus.ACTIVE,
        },
        include: {
          user: {
            select: { id: true, name: true, phoneE164: true },
          },
        },
      });

      // Audit Log
      await tx.auditLog.create({
        data: {
          userId,
          patientId: updated.patientId,
          action: 'CARETAKER_ACCEPTED',
          entityType: 'CARETAKER',
          entityId: updated.id,
          metadata: { relation: updated.relation },
        },
      });

      return {
        id: updated.id,
        patientId: updated.patientId,
        userId: updated.userId,
        userName: updated.user?.name || null,
        phone: updated.user?.phoneE164 || updated.invitedPhone || '',
        relation: updated.relation,
        status: updated.status,
        createdAt: updated.createdAt,
      };
    });
  }

  /**
   * Revoke caretaker access (preserves historical info for audit and dose records)
   */
  async revokeCaretaker(
    patientId: string,
    requestingUserId: string,
    caretakerId: string
  ): Promise<{ message: string }> {
    return await prisma.$transaction(async (tx) => {
      const caretaker = await tx.patientCaretaker.findUnique({
        where: { id: caretakerId },
      });

      if (!caretaker || caretaker.patientId !== patientId) {
        throw new AppError(404, 'Caretaker record not found for this patient', 'CARETAKER_NOT_FOUND');
      }

      if (caretaker.status === CaretakerStatus.REVOKED) {
        throw new AppError(400, 'Caretaker has already been revoked', 'ALREADY_REVOKED');
      }

      // Safeguard: Ensure at least one active caretaker remains for the patient
      if (caretaker.status === CaretakerStatus.ACTIVE) {
        const activeCount = await tx.patientCaretaker.count({
          where: {
            patientId,
            status: CaretakerStatus.ACTIVE,
          },
        });

        if (activeCount <= 1) {
          throw new AppError(
            400,
            'Cannot remove the only remaining active caretaker for this patient',
            'CANNOT_REMOVE_SOLE_CARETAKER'
          );
        }
      }

      // Transition to REVOKED while preserving userId / invitedPhone
      await tx.patientCaretaker.update({
        where: { id: caretakerId },
        data: { status: CaretakerStatus.REVOKED },
      });

      // Audit Log
      await tx.auditLog.create({
        data: {
          userId: requestingUserId,
          patientId,
          action: 'CARETAKER_REVOKED',
          entityType: 'CARETAKER',
          entityId: caretakerId,
          metadata: {
            revokedUserId: caretaker.userId,
            revokedPhone: caretaker.invitedPhone,
          },
        },
      });

      return { message: 'Caretaker access revoked successfully' };
    });
  }

  /**
   * Get device-specific alarm toggle
   */
  async getDeviceAlarmSettings(patientId: string, deviceId: string) {
    const alarm = await prisma.devicePatientAlarm.findUnique({
      where: {
        deviceId_patientId: {
          deviceId,
          patientId,
        },
      },
    });

    return {
      deviceId,
      patientId,
      alarmsEnabled: alarm !== null ? alarm.alarmsEnabled : true, // Default to true if not yet explicitly saved
    };
  }

  /**
   * Update device-specific alarm toggle (independent per device & patient)
   */
  async updateDeviceAlarmSettings(patientId: string, deviceId: string, alarmsEnabled: boolean) {
    const updated = await prisma.devicePatientAlarm.upsert({
      where: {
        deviceId_patientId: {
          deviceId,
          patientId,
        },
      },
      update: { alarmsEnabled },
      create: {
        deviceId,
        patientId,
        alarmsEnabled,
      },
    });

    return {
      deviceId: updated.deviceId,
      patientId: updated.patientId,
      alarmsEnabled: updated.alarmsEnabled,
    };
  }
}

export const patientService = new PatientService();
