import { Request, Response } from 'express';
import { DoseStatus } from '@prisma/client';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { prisma } from '../../prisma/client';
import { sendCaretakerAlert } from '../notification/push.service';

/**
 * Secured Cron Endpoint (`GET` / `POST /v1/cron/check-missed-doses`)
 * Triggered every 5 minutes by cron-job.org with `Authorization: Bearer ${CRON_SECRET}`.
 */
export async function checkMissedDosesHandler(req: Request, res: Response): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!env.CRON_SECRET || authHeader !== `Bearer ${env.CRON_SECRET}`) {
    res.status(401).json({
      error: {
        code: 'UNAUTHORIZED_CRON',
        message: 'Unauthorized cron trigger',
        correlationId: req.correlationId,
      },
    });
    return;
  }

  const now = new Date();
  const fifteenMinsAgo = new Date(now.getTime() - 15 * 60 * 1000);

  const overdueDoses = await prisma.doseEvent.findMany({
    where: {
      status: { in: [DoseStatus.UPCOMING, DoseStatus.DUE] },
      scheduledAt: { lte: fifteenMinsAgo },
      missedAlertSent: false,
    },
    include: {
      patient: { select: { id: true, name: true, timezone: true } },
      medicine: { select: { name: true, strengthText: true } },
    },
    take: 50,
  });

  let processed = 0;

  for (const dose of overdueDoses) {
    // Atomic conditional update to avoid duplicate alerts across overlapping cron ticks
    const updated = await prisma.doseEvent.updateMany({
      where: {
        id: dose.id,
        missedAlertSent: false,
        status: { in: [DoseStatus.UPCOMING, DoseStatus.DUE] },
      },
      data: {
        status: DoseStatus.MISSED,
        missedAlertSent: true,
        missedAlertSentAt: now,
      },
    });

    if (updated.count === 0) continue;

    const timeStr = new Intl.DateTimeFormat('en-US', {
      timeZone: dose.patient.timezone || 'Asia/Kolkata',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(dose.scheduledAt));

    const firstName = dose.patient.name.split(' ')[0] || dose.patient.name;

    await sendCaretakerAlert({
      patientId: dose.patient.id,
      title: `🚨 Missed Dose Alert: ${firstName}`,
      body: `${firstName} has not taken ${dose.medicine.name} (${dose.medicine.strengthText}) scheduled at ${timeStr}.`,
      data: {
        type: 'DOSE_MISSED',
        patientId: dose.patient.id,
        doseId: dose.id,
      },
    });

    await prisma.auditLog.create({
      data: {
        patientId: dose.patient.id,
        action: 'DOSE_MISSED_AUTO',
        entityType: 'DOSE_EVENT',
        entityId: dose.id,
        metadata: {
          medicineName: dose.medicine.name,
          scheduledAt: dose.scheduledAt,
          detectedAt: now.toISOString(),
        },
      },
    });

    processed++;
  }

  logger.info({ found: overdueDoses.length, processed }, 'Missed-dose cron scan completed');

  res.status(200).json({
    data: {
      scanned: overdueDoses.length,
      processed,
      checkedAt: now.toISOString(),
    },
    correlationId: req.correlationId,
  });
}
