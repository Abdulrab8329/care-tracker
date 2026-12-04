import { CaretakerStatus, DoseStatus, ScheduleStatus } from '@prisma/client';
import { prisma } from '../../prisma/client';
import { AppError } from '../auth/auth.service';
import { sendCaretakerAlert } from '../notification/push.service';
import { createUtcTimestamp, formatCalendarDate } from '../medicine/doseGenerator';
import { medicineService } from '../medicine/medicine.service';
import {
  AdherenceStats,
  BulkConfirmDosesInput,
  DoseEventItem,
  HistoryDosesQuery,
  SkipDoseInput,
  SnoozeDoseInput,
  SyncOfflineActionsInput,
  TakeDoseInput,
} from './dose.types';

export class DoseService {
  /**
   * Helper: Formats a raw DoseEvent database row into a rich DoseEventItem
   */
  private formatDoseItem(dose: any, timeZone: string): DoseEventItem {
    const now = new Date();
    const isSnoozed = !!(dose.snoozedUntil && new Date(dose.snoozedUntil) > now);

    // Calculate local wall-clock hour in patient timezone
    const hourFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hour: 'numeric',
      hour12: false,
    });
    const localHour = parseInt(hourFormatter.format(new Date(dose.scheduledAt)), 10);

    let timeSlot = 'Morning';
    if (localHour >= 12 && localHour < 17) {
      timeSlot = 'Afternoon';
    } else if (localHour >= 17 && localHour < 21) {
      timeSlot = 'Evening';
    } else if (localHour >= 21 || localHour < 5) {
      timeSlot = 'Night';
    }

    return {
      id: dose.id,
      patientId: dose.patientId,
      medicineId: dose.medicineId,
      scheduleId: dose.scheduleId,
      scheduledAt: dose.scheduledAt,
      status: dose.status,
      isLate: dose.isLate,
      snoozedUntil: dose.snoozedUntil,
      actedAt: dose.actedAt,
      markedByUserId: dose.markedByUserId,
      markedByNameSnapshot: dose.markedByNameSnapshot,
      medicineNameSnapshot: dose.medicineNameSnapshot,
      medicineStrengthSnapshot: dose.medicineStrengthSnapshot,
      doseSnapshot: dose.doseSnapshot,
      foodSnapshot: dose.foodSnapshot,
      note: dose.note,
      createdAt: dose.createdAt,
      imageUrl: dose.medicine?.imageUrl || null,
      isSnoozed,
      timeSlot,
    };
  }

  /**
   * Helper: Resolves caller's display name for markedByNameSnapshot
   */
  private async getCallerSnapshotName(userId: string): Promise<string> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { name: true, phoneE164: true },
    });
    return user?.name || user?.phoneE164 || 'Caretaker';
  }

  /**
   * Mark a dose as TAKEN
   */
  async takeDose(doseId: string, userId: string, input: TakeDoseInput): Promise<DoseEventItem> {
    return await prisma.$transaction(async (tx) => {
      const dose = await tx.doseEvent.findUnique({
        where: { id: doseId },
        include: { patient: true },
      });

      if (!dose) {
        throw new AppError(404, 'Dose event not found', 'DOSE_NOT_FOUND');
      }

      if (dose.status === DoseStatus.CANCELLED) {
        throw new AppError(400, 'Cannot take a cancelled dose event', 'DOSE_CANCELLED');
      }

      const now = new Date();
      // Late threshold: 1 hour (3600000 ms) after scheduled time
      const isLate = now.getTime() - new Date(dose.scheduledAt).getTime() > 60 * 60 * 1000;
      const callerName = await this.getCallerSnapshotName(userId);

      const updated = await tx.doseEvent.update({
        where: { id: doseId },
        data: {
          status: DoseStatus.TAKEN,
          actedAt: now,
          isLate,
          markedByUserId: userId,
          markedByNameSnapshot: callerName,
          note: input.note || dose.note,
          snoozedUntil: null, // Clears snooze once acted upon
        },
        include: {
          medicine: { select: { imageUrl: true } },
        },
      });

      // Audit Log
      await tx.auditLog.create({
        data: {
          userId,
          patientId: dose.patientId,
          action: 'DOSE_TAKEN',
          entityType: 'DOSE_EVENT',
          entityId: dose.id,
          metadata: {
            medicineName: dose.medicineNameSnapshot,
            isLate,
            scheduledAt: dose.scheduledAt,
          },
        },
      });

      return this.formatDoseItem(updated, dose.patient.timezone);
    });
  }

  /**
   * Mark a dose as SKIPPED
   */
  async skipDose(doseId: string, userId: string, input: SkipDoseInput): Promise<DoseEventItem> {
    const { item, alertContext } = await prisma.$transaction(async (tx) => {
      const dose = await tx.doseEvent.findUnique({
        where: { id: doseId },
        include: { patient: true },
      });

      if (!dose) {
        throw new AppError(404, 'Dose event not found', 'DOSE_NOT_FOUND');
      }

      if (dose.status === DoseStatus.CANCELLED) {
        throw new AppError(400, 'Cannot skip a cancelled dose event', 'DOSE_CANCELLED');
      }

      const now = new Date();
      const callerName = await this.getCallerSnapshotName(userId);

      const updated = await tx.doseEvent.update({
        where: { id: doseId },
        data: {
          status: DoseStatus.SKIPPED,
          actedAt: now,
          markedByUserId: userId,
          markedByNameSnapshot: callerName,
          note: input.note || dose.note,
          snoozedUntil: null,
        },
        include: {
          medicine: { select: { imageUrl: true } },
        },
      });

      // Audit Log
      await tx.auditLog.create({
        data: {
          userId,
          patientId: dose.patientId,
          action: 'DOSE_SKIPPED',
          entityType: 'DOSE_EVENT',
          entityId: dose.id,
          metadata: {
            medicineName: dose.medicineNameSnapshot,
            note: input.note,
          },
        },
      });

      return {
        item: this.formatDoseItem(updated, dose.patient.timezone),
        alertContext: {
          patientId: dose.patientId,
          patientName: dose.patient.name,
          medicineName: dose.medicineNameSnapshot,
          scheduledAt: dose.scheduledAt,
          timeZone: dose.patient.timezone,
          reason: input.note,
        },
      };
    });

    const timeText = new Intl.DateTimeFormat('en-US', {
      timeZone: alertContext.timeZone,
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(alertContext.scheduledAt));

    const firstName = alertContext.patientName.split(' ')[0] || alertContext.patientName;
    await sendCaretakerAlert({
      patientId: alertContext.patientId,
      title: `⚠️ Medicine Skipped: ${firstName}`,
      body: `${firstName} skipped ${alertContext.medicineName} (${timeText}). Reason: ${alertContext.reason || 'Not specified'}`,
      data: {
        type: 'DOSE_SKIPPED',
        patientId: alertContext.patientId,
        doseId,
      },
    });

    return item;
  }

  /**
   * Snooze a dose: updates snoozedUntil while preserving existing status
   * (Per decision: DoseStatus enum is NOT modified)
   */
  async snoozeDose(doseId: string, userId: string, input: SnoozeDoseInput): Promise<DoseEventItem> {
    return await prisma.$transaction(async (tx) => {
      const dose = await tx.doseEvent.findUnique({
        where: { id: doseId },
        include: { patient: true },
      });

      if (!dose) {
        throw new AppError(404, 'Dose event not found', 'DOSE_NOT_FOUND');
      }

      if (
        dose.status === DoseStatus.TAKEN ||
        dose.status === DoseStatus.SKIPPED ||
        dose.status === DoseStatus.CANCELLED
      ) {
        throw new AppError(400, 'Cannot snooze a completed or cancelled dose', 'INVALID_DOSE_STATE');
      }

      const snoozedUntil = new Date(Date.now() + input.snoozeMinutes * 60 * 1000);

      const updated = await tx.doseEvent.update({
        where: { id: doseId },
        data: {
          snoozedUntil,
        },
        include: {
          medicine: { select: { imageUrl: true } },
        },
      });

      // Audit Log
      await tx.auditLog.create({
        data: {
          userId,
          patientId: dose.patientId,
          action: 'DOSE_SNOOZED',
          entityType: 'DOSE_EVENT',
          entityId: dose.id,
          metadata: {
            snoozeMinutes: input.snoozeMinutes,
            snoozedUntil,
          },
        },
      });

      return this.formatDoseItem(updated, dose.patient.timezone);
    });
  }

  /**
   * Bulk confirm multiple doses in one transaction (e.g. all Morning doses)
   */
  async bulkConfirmDoses(
    patientId: string,
    userId: string,
    input: BulkConfirmDosesInput
  ): Promise<{ updatedCount: number; action: string }> {
    return await prisma.$transaction(async (tx) => {
      const doses = await tx.doseEvent.findMany({
        where: {
          id: { in: input.doseIds },
          patientId,
        },
      });

      if (doses.length === 0) {
        throw new AppError(404, 'No matching dose events found', 'DOSES_NOT_FOUND');
      }

      const now = new Date();
      const callerName = await this.getCallerSnapshotName(userId);
      const targetStatus = input.action === 'TAKEN' ? DoseStatus.TAKEN : DoseStatus.SKIPPED;

      let updatedCount = 0;

      for (const d of doses) {
        if (d.status !== DoseStatus.CANCELLED) {
          const isLate =
            input.action === 'TAKEN'
              ? now.getTime() - new Date(d.scheduledAt).getTime() > 60 * 60 * 1000
              : false;

          await tx.doseEvent.update({
            where: { id: d.id },
            data: {
              status: targetStatus,
              actedAt: now,
              isLate,
              markedByUserId: userId,
              markedByNameSnapshot: callerName,
              note: input.note || d.note,
              snoozedUntil: null,
            },
          });
          updatedCount++;
        }
      }

      // Audit Log
      await tx.auditLog.create({
        data: {
          userId,
          patientId,
          action: 'DOSES_BULK_CONFIRMED',
          entityType: 'DOSE_EVENT',
          entityId: patientId,
          metadata: {
            action: input.action,
            requestedCount: input.doseIds.length,
            updatedCount,
          },
        },
      });

      return { updatedCount, action: input.action };
    });
  }

  /**
   * Query today's doses feed for a patient (in their local timezone)
   */
  async getTodayDoses(
    patientId: string,
    targetDateStr?: string
  ): Promise<{ date: string; doses: DoseEventItem[] }> {
    const patient = await prisma.patient.findFirst({
      where: { id: patientId, deletedAt: null },
    });

    if (!patient) {
      throw new AppError(404, 'Patient profile not found', 'PATIENT_NOT_FOUND');
    }

    const timeZone = patient.timezone;
    const dateStr = targetDateStr || formatCalendarDate(new Date(), timeZone);

    // Calculate UTC day boundary for target date in patient timezone
    const dayStartUtc = createUtcTimestamp(dateStr, '00:00', timeZone);
    const dayEndUtc = createUtcTimestamp(dateStr, '23:59', timeZone);
    dayEndUtc.setUTCSeconds(59, 999);

    // Check if auto-generation is needed for today
    const existingCount = await prisma.doseEvent.count({
      where: {
        patientId,
        scheduledAt: { gte: dayStartUtc, lte: dayEndUtc },
      },
    });

    if (existingCount === 0) {
      await medicineService.generateDosesForPatient(patientId, patient.createdByUserId, 7);
    }

    const rawDoses = await prisma.doseEvent.findMany({
      where: {
        patientId,
        scheduledAt: { gte: dayStartUtc, lte: dayEndUtc },
        status: { not: DoseStatus.CANCELLED },
      },
      include: {
        medicine: {
          select: { imageUrl: true },
        },
        schedule: {
          select: { status: true },
        },
      },
      orderBy: { scheduledAt: 'asc' },
    });

    const doses = this.deduplicateDoses(rawDoses).sort(
      (a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime()
    );

    return {
      date: dateStr,
      doses: doses.map((d) => this.formatDoseItem(d, timeZone)),
    };
  }

  /**
   * Paginated dose event history
   */
  async getDoseHistory(
    patientId: string,
    query: HistoryDosesQuery
  ): Promise<{ total: number; limit: number; offset: number; items: DoseEventItem[] }> {
    const patient = await prisma.patient.findFirst({
      where: { id: patientId, deletedAt: null },
      select: { timezone: true },
    });

    if (!patient) {
      throw new AppError(404, 'Patient profile not found', 'PATIENT_NOT_FOUND');
    }

    const where: any = {
      patientId,
      status: { not: DoseStatus.CANCELLED },
    };

    if (query.medicineId) {
      where.medicineId = query.medicineId;
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.startDate || query.endDate) {
      where.scheduledAt = {};
      if (query.startDate) {
        where.scheduledAt.gte = createUtcTimestamp(query.startDate, '00:00', patient.timezone);
      }
      if (query.endDate) {
        const endUtc = createUtcTimestamp(query.endDate, '23:59', patient.timezone);
        endUtc.setUTCSeconds(59, 999);
        where.scheduledAt.lte = endUtc;
      }
    }

    const rawDoses = await prisma.doseEvent.findMany({
      where,
      include: {
        medicine: {
          select: { imageUrl: true },
        },
        schedule: {
          select: { status: true },
        },
      },
      orderBy: { scheduledAt: 'desc' },
    });

    const deduped = this.deduplicateDoses(rawDoses);
    const total = deduped.length;
    const doses = deduped.slice(query.offset, query.offset + query.limit);

    return {
      total,
      limit: query.limit,
      offset: query.offset,
      items: doses.map((d) => this.formatDoseItem(d, patient.timezone)),
    };
  }

  private deduplicateDoses<
    T extends {
      medicineId: string;
      scheduledAt: Date;
      status: DoseStatus;
      schedule?: { status: ScheduleStatus } | null;
    }
  >(rawDoses: T[]): T[] {
    const map = new Map<string, T>();
    for (const d of rawDoses) {
      const key = `${d.medicineId}_${d.scheduledAt.toISOString()}`;
      const existing = map.get(key);
      if (!existing) {
        map.set(key, d);
      } else if (d.status === DoseStatus.TAKEN && existing.status !== DoseStatus.TAKEN) {
        map.set(key, d);
      } else if (
        d.status === DoseStatus.SKIPPED &&
        existing.status !== DoseStatus.TAKEN &&
        existing.status !== DoseStatus.SKIPPED
      ) {
        map.set(key, d);
      } else if (
        existing.status !== DoseStatus.TAKEN &&
        existing.status !== DoseStatus.SKIPPED &&
        d.schedule?.status === ScheduleStatus.ACTIVE
      ) {
        map.set(key, d);
      }
    }
    return Array.from(map.values());
  }

  /**
   * Adherence statistics calculation over 7-day or 30-day window
   */
  async getAdherenceStats(patientId: string, windowDays: number = 7): Promise<AdherenceStats> {
    const patient = await prisma.patient.findFirst({
      where: { id: patientId, deletedAt: null },
      select: { timezone: true },
    });

    if (!patient) {
      throw new AppError(404, 'Patient profile not found', 'PATIENT_NOT_FOUND');
    }

    const now = new Date();
    const todayStr = formatCalendarDate(now, patient.timezone);
    const todayEndUtc = createUtcTimestamp(todayStr, '23:59', patient.timezone);
    todayEndUtc.setUTCSeconds(59, 999);
    const windowStartUtc = new Date(now.getTime() - windowDays * 24 * 60 * 60 * 1000);

    const rawDoses = await prisma.doseEvent.findMany({
      where: {
        patientId,
        scheduledAt: { gte: windowStartUtc, lte: todayEndUtc },
        status: { not: DoseStatus.CANCELLED },
        OR: [
          { scheduledAt: { lte: now } },
          { status: { in: [DoseStatus.TAKEN, DoseStatus.SKIPPED, DoseStatus.MISSED] } },
        ],
      },
      include: {
        medicine: {
          select: { id: true, name: true, strengthText: true },
        },
        schedule: {
          select: { status: true },
        },
      },
    });

    const doses = this.deduplicateDoses(rawDoses);

    const totalScheduled = doses.length;
    const takenDoses = doses.filter((d) => d.status === DoseStatus.TAKEN);
    const takenCount = takenDoses.length;
    const takenOnTimeCount = takenDoses.filter((d) => !d.isLate).length;
    const takenLateCount = takenDoses.filter((d) => d.isLate).length;
    const skippedCount = doses.filter((d) => d.status === DoseStatus.SKIPPED).length;

    // Missed: explicitly marked MISSED (cron) or unconfirmed past doses older than 15 minutes
    const missedCutoff = new Date(now.getTime() - 15 * 60 * 1000);
    const missedCount = doses.filter(
      (d) =>
        d.status === DoseStatus.MISSED ||
        ((d.status === DoseStatus.UPCOMING || d.status === DoseStatus.DUE) &&
          new Date(d.scheduledAt) < missedCutoff)
    ).length;

    const overallAdherencePercentage =
      totalScheduled > 0 ? Math.round((takenCount / totalScheduled) * 100) : 0;

    // Group breakdown by medicine
    const medMap = new Map<string, { name: string; strength: string; total: number; taken: number; skipped: number }>();

    for (const d of doses) {
      const medId = d.medicineId;
      if (!medMap.has(medId)) {
        medMap.set(medId, {
          name: d.medicineNameSnapshot,
          strength: d.medicineStrengthSnapshot,
          total: 0,
          taken: 0,
          skipped: 0,
        });
      }
      const entry = medMap.get(medId)!;
      entry.total++;
      if (d.status === DoseStatus.TAKEN) entry.taken++;
      if (d.status === DoseStatus.SKIPPED) entry.skipped++;
    }

    const medicineBreakdown = Array.from(medMap.entries()).map(([medicineId, data]) => ({
      medicineId,
      medicineName: data.name,
      strength: data.strength,
      totalScheduled: data.total,
      takenCount: data.taken,
      skippedCount: data.skipped,
      adherencePercentage: data.total > 0 ? Math.round((data.taken / data.total) * 100) : 0,
    }));

    return {
      windowDays,
      startDate: formatCalendarDate(windowStartUtc, patient.timezone),
      endDate: formatCalendarDate(now, patient.timezone),
      totalScheduled,
      takenCount,
      takenOnTimeCount,
      takenLateCount,
      skippedCount,
      missedCount,
      overallAdherencePercentage,
      medicineBreakdown,
    };
  }

  async syncOfflineActions(
    userId: string,
    input: SyncOfflineActionsInput
  ): Promise<{ processedEventIds: string[] }> {
    const sorted = [...input.actions].sort(
      (a, b) => new Date(a.actionAt).getTime() - new Date(b.actionAt).getTime()
    );

    const eventIds = sorted.map((a) => a.eventId);
    const doseIds = Array.from(new Set(sorted.map((a) => a.doseId)));

    const [existingLogs, doses, callerName] = await Promise.all([
      prisma.auditLog.findMany({
        where: { action: 'OFFLINE_SYNC_ACTION', entityId: { in: eventIds } },
        select: { entityId: true },
      }),
      prisma.doseEvent.findMany({
        where: { id: { in: doseIds } },
        include: { patient: { select: { id: true, name: true, timezone: true } } },
      }),
      this.getCallerSnapshotName(userId),
    ]);

    const alreadyProcessed = new Set(existingLogs.map((l) => l.entityId));
    const doseMap = new Map(doses.map((d) => [d.id, d]));
    const patientIds = Array.from(new Set(doses.map((d) => d.patientId)));

    const activeMemberships = await prisma.patientCaretaker.findMany({
      where: { userId, patientId: { in: patientIds }, status: CaretakerStatus.ACTIVE },
      select: { patientId: true },
    });
    const allowedPatients = new Set(activeMemberships.map((m) => m.patientId));

    const processedEventIds: string[] = [];
    const perPatientSummary = new Map<
      string,
      {
        patientName: string;
        timezone: string;
        items: Array<{ action: 'TAKEN' | 'SKIPPED' | 'SNOOZED'; medicineName: string; actionAt: Date; timezone?: string }>;
      }
    >();

    for (const item of sorted) {
      if (alreadyProcessed.has(item.eventId)) {
        processedEventIds.push(item.eventId);
        continue;
      }

      const dose = doseMap.get(item.doseId);
      if (!dose || !allowedPatients.has(dose.patientId)) {
        continue;
      }

      const actionDate = new Date(item.actionAt);
      if (Number.isNaN(actionDate.getTime())) continue;

      await prisma.$transaction(async (tx) => {
        if (item.action === 'TAKEN' && dose.status !== DoseStatus.CANCELLED) {
          const isLate = actionDate.getTime() - new Date(dose.scheduledAt).getTime() > 60 * 60 * 1000;
          await tx.doseEvent.update({
            where: { id: dose.id },
            data: {
              status: DoseStatus.TAKEN,
              actedAt: actionDate,
              isLate,
              markedByUserId: userId,
              markedByNameSnapshot: callerName,
              snoozedUntil: null,
            },
          });
          dose.status = DoseStatus.TAKEN;
        } else if (item.action === 'SKIPPED' && dose.status !== DoseStatus.CANCELLED) {
          await tx.doseEvent.update({
            where: { id: dose.id },
            data: {
              status: DoseStatus.SKIPPED,
              actedAt: actionDate,
              markedByUserId: userId,
              markedByNameSnapshot: callerName,
              snoozedUntil: null,
            },
          });
          dose.status = DoseStatus.SKIPPED;
        } else if (
          item.action === 'SNOOZED' &&
          (dose.status === DoseStatus.UPCOMING || dose.status === DoseStatus.DUE)
        ) {
          await tx.doseEvent.update({
            where: { id: dose.id },
            data: { snoozedUntil: new Date(actionDate.getTime() + 10 * 60 * 1000) },
          });
        }

        await tx.auditLog.create({
          data: {
            userId,
            patientId: dose.patientId,
            action: 'OFFLINE_SYNC_ACTION',
            entityType: 'DOSE_EVENT',
            entityId: item.eventId,
            metadata: { doseId: item.doseId, doseAction: item.action, actionAt: item.actionAt },
          },
        });
      });

      alreadyProcessed.add(item.eventId);
      processedEventIds.push(item.eventId);

      if (!perPatientSummary.has(dose.patientId)) {
        perPatientSummary.set(dose.patientId, {
          patientName: dose.patient.name,
          timezone: item.timezone || dose.patient.timezone || 'Asia/Kolkata',
          items: [],
        });
      }
      perPatientSummary.get(dose.patientId)!.items.push({
        action: item.action,
        medicineName: dose.medicineNameSnapshot,
        actionAt: actionDate,
        timezone: item.timezone,
      });
    }

    for (const [patientId, group] of perPatientSummary.entries()) {
      const items = group.items;
      if (items.length === 1) {
        const single = items[0];
        let timeStr = '';
        try {
          timeStr = new Intl.DateTimeFormat('en-US', {
            timeZone: single.timezone || group.timezone,
            hour: 'numeric',
            minute: '2-digit',
            hour12: true,
          }).format(single.actionAt);
        } catch {
          timeStr = single.actionAt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
        }

        const verb =
          single.action === 'TAKEN'
            ? `took ${single.medicineName} at ${timeStr}`
            : single.action === 'SKIPPED'
            ? `skipped ${single.medicineName} at ${timeStr}`
            : `snoozed ${single.medicineName} for 10 mins at ${timeStr}`;

        await sendCaretakerAlert({
          patientId,
          title: `MedTracker — ${group.patientName}`,
          body: `${group.patientName} ${verb}`,
          data: { type: 'OFFLINE_DOSE_SYNC', patientId },
        }).catch(() => {});
      } else if (items.length >= 2) {
        const counts = { TAKEN: 0, SKIPPED: 0, SNOOZED: 0 };
        items.forEach((i) => counts[i.action]++);
        const parts: string[] = [];
        if (counts.TAKEN > 0) parts.push(`${counts.TAKEN} Taken`);
        if (counts.SKIPPED > 0) parts.push(`${counts.SKIPPED} Skipped`);
        if (counts.SNOOZED > 0) parts.push(`${counts.SNOOZED} Snoozed`);

        await sendCaretakerAlert({
          patientId,
          title: `MedTracker — ${group.patientName}`,
          body: `${group.patientName} synced ${items.length} medicine updates (${parts.join(', ')})`,
          data: { type: 'OFFLINE_DOSE_SYNC', patientId },
        }).catch(() => {});
      }
    }

    return { processedEventIds };
  }
}

export const doseService = new DoseService();
