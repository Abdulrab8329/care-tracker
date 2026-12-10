import { CaretakerStatus, DoseStatus, MedicineStatus, ScheduleStatus } from '@prisma/client';
import { prisma } from '../../prisma/client';
import { AppError } from '../auth/auth.service';
import { createUtcTimestamp, formatCalendarDate, generateScheduleOccurrences } from './doseGenerator';
import { cloudinaryService, CloudinaryUploadParams } from '../../config/cloudinary';
import { sendPatientScheduleSyncPush } from '../notification/push.service';
import {
  CreateMedicineInput,
  MedicineSummary,
  ScheduleSummary,
  SyncSchedulesInput,
  UpdateMedicineInput,
  UpdateScheduleInput,
} from './medicine.types';

export class MedicineService {
  /**
   * Add a new medicine and its initial schedule(s) atomically
   */
  async createMedicine(
    patientId: string,
    userId: string,
    input: CreateMedicineInput
  ): Promise<MedicineSummary> {
    const created = await prisma.$transaction(async (tx) => {
      // 1. Verify patient exists and is active
      const patient = await tx.patient.findFirst({
        where: { id: patientId, deletedAt: null },
      });
      if (!patient) {
        throw new AppError(404, 'Patient profile not found', 'PATIENT_NOT_FOUND');
      }

      // 2. Create Medicine
      const medicine = await tx.medicine.create({
        data: {
          patientId,
          name: input.name,
          type: input.type,
          strengthText: input.strengthText,
          foodInstruction: input.foodInstruction,
          prescribedBy: input.prescribedBy || null,
          clinicName: input.clinicName || null,
          notes: input.notes || null,
          status: MedicineStatus.ACTIVE,
        },
      });

      const activeSchedules: ScheduleSummary[] = [];

      // 3. Create Schedules and generate initial dose occurrences (next 7 days)
      for (const s of input.schedules) {
        const schedule = await tx.schedule.create({
          data: {
            medicineId: medicine.id,
            status: ScheduleStatus.ACTIVE,
            recurrenceType: s.recurrenceType,
            intervalDays: s.intervalDays || null,
            selectedWeekdays: s.selectedWeekdays || [],
            timeOfDay: s.timeOfDay,
            doseAmount: s.doseAmount,
            slotLabel: s.slotLabel || null,
            startDate: new Date(s.startDate),
            endDate: s.endDate ? new Date(s.endDate) : null,
            anchorDate: s.anchorDate ? new Date(s.anchorDate) : null,
          },
        });

        activeSchedules.push(schedule);

        // Generate initial dose occurrences
        const occurrences = generateScheduleOccurrences(
          {
            recurrenceType: schedule.recurrenceType,
            intervalDays: schedule.intervalDays,
            selectedWeekdays: schedule.selectedWeekdays,
            timeOfDay: schedule.timeOfDay,
            startDate: schedule.startDate,
            endDate: schedule.endDate,
            anchorDate: schedule.anchorDate,
          },
          patient.timezone,
          7,
          new Date()
        );

        for (const occ of occurrences) {
          await tx.doseEvent.upsert({
            where: {
              scheduleId_scheduledAt: {
                scheduleId: schedule.id,
                scheduledAt: occ,
              },
            },
            update: {},
            create: {
              patientId: patient.id,
              medicineId: medicine.id,
              scheduleId: schedule.id,
              scheduledAt: occ,
              status: DoseStatus.UPCOMING,
              medicineNameSnapshot: medicine.name,
              medicineStrengthSnapshot: medicine.strengthText,
              doseSnapshot: schedule.doseAmount,
              foodSnapshot: medicine.foodInstruction,
            },
          });
        }
      }

      // 4. Audit Log
      await tx.auditLog.create({
        data: {
          userId,
          patientId,
          action: 'MEDICINE_CREATED',
          entityType: 'MEDICINE',
          entityId: medicine.id,
          metadata: {
            name: medicine.name,
            schedulesCount: input.schedules.length,
          },
        },
      });

      return {
        ...medicine,
        activeSchedules,
      };
    });
    void sendPatientScheduleSyncPush(patientId).catch(() => {});
    return created;
  }

  /**
   * List all active medicines for a patient
   */
  async listMedicines(patientId: string): Promise<MedicineSummary[]> {
    const medicines = await prisma.medicine.findMany({
      where: {
        patientId,
        status: MedicineStatus.ACTIVE,
      },
      include: {
        schedules: {
          where: { status: ScheduleStatus.ACTIVE },
          orderBy: { timeOfDay: 'asc' },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return medicines.map((m) => ({
      ...m,
      activeSchedules: m.schedules,
    }));
  }

  /**
   * Fetch full details for a single medicine
   */
  async getMedicineById(medicineId: string): Promise<MedicineSummary & { archivedSchedules: ScheduleSummary[] }> {
    const medicine = await prisma.medicine.findUnique({
      where: { id: medicineId },
      include: {
        schedules: {
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!medicine) {
      throw new AppError(404, 'Medicine record not found', 'MEDICINE_NOT_FOUND');
    }

    const activeSchedules = medicine.schedules.filter((s) => s.status === ScheduleStatus.ACTIVE);
    const archivedSchedules = medicine.schedules.filter((s) => s.status === ScheduleStatus.ARCHIVED);

    return {
      ...medicine,
      activeSchedules,
      archivedSchedules,
    };
  }

  /**
   * Update static medicine metadata (notes, clinic, doctor, food instruction)
   */
  async updateMedicine(
    medicineId: string,
    userId: string,
    input: UpdateMedicineInput
  ): Promise<MedicineSummary> {
    const result = await prisma.$transaction(async (tx) => {
      const existing = await tx.medicine.findUnique({
        where: { id: medicineId },
      });
      if (!existing) {
        throw new AppError(404, 'Medicine record not found', 'MEDICINE_NOT_FOUND');
      }

      const updated = await tx.medicine.update({
        where: { id: medicineId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.type !== undefined ? { type: input.type } : {}),
          ...(input.strengthText !== undefined ? { strengthText: input.strengthText } : {}),
          ...(input.foodInstruction !== undefined ? { foodInstruction: input.foodInstruction } : {}),
          ...(input.prescribedBy !== undefined ? { prescribedBy: input.prescribedBy } : {}),
          ...(input.clinicName !== undefined ? { clinicName: input.clinicName } : {}),
          ...(input.notes !== undefined ? { notes: input.notes } : {}),
        },
        include: {
          schedules: {
            where: { status: ScheduleStatus.ACTIVE },
            orderBy: { timeOfDay: 'asc' },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          patientId: updated.patientId,
          action: 'MEDICINE_UPDATED',
          entityType: 'MEDICINE',
          entityId: medicineId,
          metadata: input as any,
        },
      });

      return {
        ...updated,
        activeSchedules: updated.schedules,
      };
    });
    void sendPatientScheduleSyncPush(result.patientId).catch(() => {});
    return result;
  }

  /**
   * Discontinue medicine: archives active schedules and cancels future unconfirmed doses
   * Historical taken/skipped records are preserved.
   */
  async discontinueMedicine(medicineId: string, userId: string): Promise<{ message: string }> {
    const result = await prisma.$transaction(async (tx) => {
      const medicine = await tx.medicine.findUnique({
        where: { id: medicineId },
      });
      if (!medicine) {
        throw new AppError(404, 'Medicine record not found', 'MEDICINE_NOT_FOUND');
      }

      const now = new Date();

      // 1. Mark medicine discontinued
      await tx.medicine.update({
        where: { id: medicineId },
        data: { status: MedicineStatus.DISCONTINUED, discontinuedAt: now },
      });

      // 2. Archive active schedules
      const activeSchedules = await tx.schedule.findMany({
        where: { medicineId, status: ScheduleStatus.ACTIVE },
        select: { id: true },
      });

      if (activeSchedules.length > 0) {
        const scheduleIds = activeSchedules.map((s) => s.id);

        await tx.schedule.updateMany({
          where: { id: { in: scheduleIds } },
          data: { status: ScheduleStatus.ARCHIVED, archivedAt: now },
        });

        // 3. Cancel all unconfirmed (upcoming & due) dose events
        await tx.doseEvent.updateMany({
          where: {
            scheduleId: { in: scheduleIds },
            status: { in: [DoseStatus.UPCOMING, DoseStatus.DUE] },
          },
          data: { status: DoseStatus.CANCELLED },
        });
      }

      // 4. Audit Log
      await tx.auditLog.create({
        data: {
          userId,
          patientId: medicine.patientId,
          action: 'MEDICINE_DISCONTINUED',
          entityType: 'MEDICINE',
          entityId: medicineId,
          metadata: { discontinuedAt: now },
        },
      });

      return { message: 'Medicine discontinued and future dose events cancelled', patientId: medicine.patientId };
    });
    void sendPatientScheduleSyncPush(result.patientId).catch(() => {});
    return { message: result.message };
  }

  /**
   * Immutable Schedule Versioning:
   * Archives previous schedule version, creates new replacement schedule version,
   * cancels future unconfirmed dose events of the old schedule, and generates doses for the new schedule.
   */
  async updateSchedule(
    medicineId: string,
    scheduleId: string,
    userId: string,
    input: UpdateScheduleInput
  ): Promise<ScheduleSummary> {
    const { newSchedule, patientId } = await prisma.$transaction(async (tx) => {
      const oldSchedule = await tx.schedule.findUnique({
        where: { id: scheduleId },
        include: {
          medicine: {
            include: { patient: true },
          },
        },
      });

      if (!oldSchedule || oldSchedule.medicineId !== medicineId) {
        throw new AppError(404, 'Schedule record not found for this medicine', 'SCHEDULE_NOT_FOUND');
      }

      if (oldSchedule.status === ScheduleStatus.ARCHIVED) {
        throw new AppError(400, 'Cannot edit an already archived schedule version', 'SCHEDULE_ALREADY_ARCHIVED');
      }

      const now = new Date();
      const { medicine } = oldSchedule;

      // 1. Close/Archive previous schedule version
      await tx.schedule.update({
        where: { id: scheduleId },
        data: {
          status: ScheduleStatus.ARCHIVED,
          archivedAt: now,
        },
      });

      // 2. Cancel unconfirmed and today's skipped/missed dose events for the old schedule
      const todayDateStr = formatCalendarDate(now, medicine.patient.timezone);
      const dayStartUtc = createUtcTimestamp(todayDateStr, '00:00', medicine.patient.timezone);

      await tx.doseEvent.updateMany({
        where: {
          scheduleId: oldSchedule.id,
          OR: [
            { status: { in: [DoseStatus.UPCOMING, DoseStatus.DUE] } },
            {
              status: { in: [DoseStatus.SKIPPED, DoseStatus.MISSED] },
              scheduledAt: { gte: dayStartUtc },
            },
          ],
        },
        data: { status: DoseStatus.CANCELLED },
      });

      // 3. Create the new replacement schedule version
      const newSchedule = await tx.schedule.create({
        data: {
          medicineId,
          status: ScheduleStatus.ACTIVE,
          recurrenceType: input.recurrenceType,
          intervalDays: input.intervalDays || null,
          selectedWeekdays: input.selectedWeekdays || [],
          timeOfDay: input.timeOfDay,
          doseAmount: input.doseAmount,
          slotLabel: input.slotLabel || null,
          startDate: new Date(input.startDate),
          endDate: input.endDate ? new Date(input.endDate) : null,
          anchorDate: input.anchorDate ? new Date(input.anchorDate) : null,
        },
      });

      // 4. Generate initial dose events for the new schedule version (next 7 days)
      const occurrences = generateScheduleOccurrences(
        {
          recurrenceType: newSchedule.recurrenceType,
          intervalDays: newSchedule.intervalDays,
          selectedWeekdays: newSchedule.selectedWeekdays,
          timeOfDay: newSchedule.timeOfDay,
          startDate: newSchedule.startDate,
          endDate: newSchedule.endDate,
          anchorDate: newSchedule.anchorDate,
        },
        medicine.patient.timezone,
        7,
        now
      );

      for (const occ of occurrences) {
        // Prevent duplicate doses on same day for this medicine if already taken or skipped
        const existingActed = await tx.doseEvent.findFirst({
          where: {
            medicineId: medicine.id,
            scheduledAt: occ,
            status: { in: [DoseStatus.TAKEN, DoseStatus.SKIPPED] },
          },
        });

        if (existingActed) {
          // Re-link the existing taken/skipped dose to the new schedule version
          await tx.doseEvent.update({
            where: { id: existingActed.id },
            data: { scheduleId: newSchedule.id },
          });
          continue;
        }

        await tx.doseEvent.upsert({
          where: {
            scheduleId_scheduledAt: {
              scheduleId: newSchedule.id,
              scheduledAt: occ,
            },
          },
          update: {},
          create: {
            patientId: medicine.patientId,
            medicineId: medicine.id,
            scheduleId: newSchedule.id,
            scheduledAt: occ,
            status: DoseStatus.UPCOMING,
            medicineNameSnapshot: medicine.name,
            medicineStrengthSnapshot: medicine.strengthText,
            doseSnapshot: newSchedule.doseAmount,
            foodSnapshot: medicine.foodInstruction,
          },
        });
      }

      // 5. Audit Log
      await tx.auditLog.create({
        data: {
          userId,
          patientId: medicine.patientId,
          action: 'SCHEDULE_VERSIONED',
          entityType: 'SCHEDULE',
          entityId: newSchedule.id,
          metadata: {
            archivedScheduleId: oldSchedule.id,
            newScheduleId: newSchedule.id,
            newTime: newSchedule.timeOfDay,
          },
        },
      });

      return { newSchedule, patientId: oldSchedule.medicine.patientId };
    });
    void sendPatientScheduleSyncPush(patientId).catch(() => {});
    return newSchedule;
  }

  /**
   * Atomically replaces all active schedules for a medicine (1, 2, 3+ timings),
   * cancels unconfirmed & today's skipped doses on old schedules, and generates fresh doses.
   */
  async syncSchedules(
    medicineId: string,
    userId: string,
    input: SyncSchedulesInput
  ): Promise<MedicineSummary> {
    const synced = await prisma.$transaction(async (tx) => {
      const medicine = await tx.medicine.findUnique({
        where: { id: medicineId },
        include: { patient: true },
      });

      if (!medicine) {
        throw new AppError(404, 'Medicine record not found', 'MEDICINE_NOT_FOUND');
      }

      const now = new Date();
      const todayDateStr = formatCalendarDate(now, medicine.patient.timezone);
      const dayStartUtc = createUtcTimestamp(todayDateStr, '00:00', medicine.patient.timezone);

      const oldSchedules = await tx.schedule.findMany({
        where: { medicineId, status: ScheduleStatus.ACTIVE },
        select: { id: true },
      });

      if (oldSchedules.length > 0) {
        const oldIds = oldSchedules.map((s) => s.id);
        await tx.schedule.updateMany({
          where: { id: { in: oldIds } },
          data: { status: ScheduleStatus.ARCHIVED, archivedAt: now },
        });

        await tx.doseEvent.updateMany({
          where: {
            scheduleId: { in: oldIds },
            OR: [
              { status: { in: [DoseStatus.UPCOMING, DoseStatus.DUE] } },
              {
                status: { in: [DoseStatus.SKIPPED, DoseStatus.MISSED] },
                scheduledAt: { gte: dayStartUtc },
              },
            ],
          },
          data: { status: DoseStatus.CANCELLED },
        });
      }

      const createdSchedules: ScheduleSummary[] = [];

      for (const s of input.schedules) {
        const newSchedule = await tx.schedule.create({
          data: {
            medicineId,
            status: ScheduleStatus.ACTIVE,
            recurrenceType: s.recurrenceType,
            intervalDays: s.intervalDays || null,
            selectedWeekdays: s.selectedWeekdays || [],
            timeOfDay: s.timeOfDay,
            doseAmount: s.doseAmount,
            slotLabel: s.slotLabel || null,
            startDate: new Date(s.startDate),
            endDate: s.endDate ? new Date(s.endDate) : null,
            anchorDate: s.anchorDate ? new Date(s.anchorDate) : null,
          },
        });
        createdSchedules.push(newSchedule);

        const occurrences = generateScheduleOccurrences(
          {
            recurrenceType: newSchedule.recurrenceType,
            intervalDays: newSchedule.intervalDays,
            selectedWeekdays: newSchedule.selectedWeekdays,
            timeOfDay: newSchedule.timeOfDay,
            startDate: newSchedule.startDate,
            endDate: newSchedule.endDate,
            anchorDate: newSchedule.anchorDate,
          },
          medicine.patient.timezone,
          7,
          now
        );

        for (const occ of occurrences) {
          const existingTaken = await tx.doseEvent.findFirst({
            where: {
              medicineId: medicine.id,
              scheduledAt: occ,
              status: DoseStatus.TAKEN,
            },
          });

          if (existingTaken) {
            await tx.doseEvent.update({
              where: { id: existingTaken.id },
              data: { scheduleId: newSchedule.id },
            });
            continue;
          }

          await tx.doseEvent.upsert({
            where: {
              scheduleId_scheduledAt: {
                scheduleId: newSchedule.id,
                scheduledAt: occ,
              },
            },
            update: {},
            create: {
              patientId: medicine.patientId,
              medicineId: medicine.id,
              scheduleId: newSchedule.id,
              scheduledAt: occ,
              status: DoseStatus.UPCOMING,
              medicineNameSnapshot: medicine.name,
              medicineStrengthSnapshot: medicine.strengthText,
              doseSnapshot: newSchedule.doseAmount,
              foodSnapshot: medicine.foodInstruction,
            },
          });
        }
      }

      await tx.auditLog.create({
        data: {
          userId,
          patientId: medicine.patientId,
          action: 'SCHEDULES_SYNCED',
          entityType: 'MEDICINE',
          entityId: medicineId,
          metadata: {
            replacedCount: oldSchedules.length,
            newCount: createdSchedules.length,
          },
        },
      });

      return {
        ...medicine,
        activeSchedules: createdSchedules,
      };
    });
    void sendPatientScheduleSyncPush(synced.patientId).catch(() => {});
    return synced;
  }

  /**
   * Idempotent occurrence generator across all active medicines for a patient
   */
  async generateDosesForPatient(
    patientId: string,
    _userId: string,
    daysAhead: number = 7
  ): Promise<{ generatedCount: number; windowDays: number }> {
    const patient = await prisma.patient.findFirst({
      where: { id: patientId, deletedAt: null },
      include: {
        medicines: {
          where: { status: MedicineStatus.ACTIVE },
          include: {
            schedules: {
              where: { status: ScheduleStatus.ACTIVE },
            },
          },
        },
      },
    });

    if (!patient) {
      throw new AppError(404, 'Patient profile not found', 'PATIENT_NOT_FOUND');
    }

    let generatedCount = 0;
    const now = new Date();

    for (const medicine of patient.medicines) {
      for (const schedule of medicine.schedules) {
        const occurrences = generateScheduleOccurrences(
          {
            recurrenceType: schedule.recurrenceType,
            intervalDays: schedule.intervalDays,
            selectedWeekdays: schedule.selectedWeekdays,
            timeOfDay: schedule.timeOfDay,
            startDate: schedule.startDate,
            endDate: schedule.endDate,
            anchorDate: schedule.anchorDate,
          },
          patient.timezone,
          daysAhead,
          now
        );

        for (const occ of occurrences) {
          // Idempotent creation (@@unique([scheduleId, scheduledAt]))
          const existing = await prisma.doseEvent.findUnique({
            where: {
              scheduleId_scheduledAt: {
                scheduleId: schedule.id,
                scheduledAt: occ,
              },
            },
          });

          if (!existing) {
            await prisma.doseEvent.create({
              data: {
                patientId: patient.id,
                medicineId: medicine.id,
                scheduleId: schedule.id,
                scheduledAt: occ,
                status: DoseStatus.UPCOMING,
                medicineNameSnapshot: medicine.name,
                medicineStrengthSnapshot: medicine.strengthText,
                doseSnapshot: schedule.doseAmount,
                foodSnapshot: medicine.foodInstruction,
              },
            });
            generatedCount++;
          }
        }
      }
    }

    return { generatedCount, windowDays: daysAhead };
  }

  private async assertActiveCaretaker(patientId: string, userId: string): Promise<void> {
    const caretaker = await prisma.patientCaretaker.findFirst({
      where: {
        patientId,
        userId,
        status: CaretakerStatus.ACTIVE,
      },
    });

    if (!caretaker) {
      throw new AppError(403, 'Forbidden: Active caretaker access required for this patient', 'FORBIDDEN');
    }
  }

  /**
   * 1. Generate signed Cloudinary upload parameters for a medicine photo
   */
  async generateImageUploadSignature(
    medicineId: string,
    userId: string
  ): Promise<CloudinaryUploadParams> {
    const medicine = await prisma.medicine.findUnique({
      where: { id: medicineId },
      select: { id: true, patientId: true, status: true },
    });

    if (!medicine) {
      throw new AppError(404, 'Medicine record not found', 'MEDICINE_NOT_FOUND');
    }

    await this.assertActiveCaretaker(medicine.patientId, userId);

    return cloudinaryService.generateUploadSignature(medicineId);
  }

  /**
   * 2. Confirm and verify uploaded image with Cloudinary, then update PostgreSQL
   * Safe replacement: deletes previous Cloudinary asset only after DB commit succeeds.
   */
  async confirmImageUpload(
    medicineId: string,
    userId: string,
    publicId: string
  ): Promise<MedicineSummary> {
    const medicine = await prisma.medicine.findUnique({
      where: { id: medicineId },
      include: {
        schedules: {
          where: { status: ScheduleStatus.ACTIVE },
          orderBy: { timeOfDay: 'asc' },
        },
      },
    });

    if (!medicine) {
      throw new AppError(404, 'Medicine record not found', 'MEDICINE_NOT_FOUND');
    }

    await this.assertActiveCaretaker(medicine.patientId, userId);

    // Verify asset on Cloudinary server-side (validates publicId pattern, format, size, type)
    const verified = await cloudinaryService.verifyAsset(medicineId, publicId);

    const oldPublicId = medicine.imagePublicId;

    // Update PostgreSQL with verified metadata
    const updated = await prisma.$transaction(async (tx) => {
      const med = await tx.medicine.update({
        where: { id: medicineId },
        data: {
          imageUrl: verified.secureUrl,
          imagePublicId: verified.publicId,
          imageFormat: verified.format,
          imageSizeBytes: verified.bytes,
        },
        include: {
          schedules: {
            where: { status: ScheduleStatus.ACTIVE },
            orderBy: { timeOfDay: 'asc' },
          },
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          patientId: med.patientId,
          action: 'MEDICINE_IMAGE_UPDATED',
          entityType: 'MEDICINE',
          entityId: medicineId,
          metadata: {
            imageUrl: verified.secureUrl,
            imagePublicId: verified.publicId,
            imageFormat: verified.format,
            imageSizeBytes: verified.bytes,
          },
        },
      });

      return med;
    });

    // Safe cleanup: Delete old image from Cloudinary ONLY after DB update succeeds
    if (oldPublicId && oldPublicId !== verified.publicId) {
      cloudinaryService.destroyAsset(oldPublicId).catch(() => {});
    }

    return {
      ...updated,
      activeSchedules: updated.schedules,
    };
  }

  /**
   * 3. Delete medicine image from Cloudinary and clear PostgreSQL metadata
   */
  async deleteMedicineImage(
    medicineId: string,
    userId: string
  ): Promise<{ message: string }> {
    const medicine = await prisma.medicine.findUnique({
      where: { id: medicineId },
      select: { id: true, patientId: true, imagePublicId: true },
    });

    if (!medicine) {
      throw new AppError(404, 'Medicine record not found', 'MEDICINE_NOT_FOUND');
    }

    await this.assertActiveCaretaker(medicine.patientId, userId);

    const oldPublicId = medicine.imagePublicId;

    // Clear PostgreSQL metadata
    await prisma.$transaction(async (tx) => {
      await tx.medicine.update({
        where: { id: medicineId },
        data: {
          imageUrl: null,
          imagePublicId: null,
          imageFormat: null,
          imageSizeBytes: null,
        },
      });

      await tx.auditLog.create({
        data: {
          userId,
          patientId: medicine.patientId,
          action: 'MEDICINE_IMAGE_DELETED',
          entityType: 'MEDICINE',
          entityId: medicineId,
          metadata: { oldPublicId },
        },
      });
    });

    // Delete asset from Cloudinary
    if (oldPublicId) {
      await cloudinaryService.destroyAsset(oldPublicId);
    }

    return { message: 'Medicine photo deleted successfully' };
  }
}

export const medicineService = new MedicineService();
