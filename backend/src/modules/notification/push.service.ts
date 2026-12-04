import { CaretakerStatus } from '@prisma/client';
import { getMessaging } from 'firebase-admin/messaging';
import { firebaseAdmin } from '../../config/firebase';
import { logger } from '../../config/logger';
import { prisma } from '../../prisma/client';

export interface CaretakerAlertPayload {
  patientId: string;
  title: string;
  body: string;
  data?: Record<string, string>;
}

const INVALID_TOKEN_CODES = new Set([
  'messaging/registration-token-not-registered',
  'messaging/invalid-registration-token',
]);

/**
 * Dispatches a high-priority FCM push notification to all active caretakers linked to a patient,
 * and prunes any invalid/unregistered device tokens returned by Firebase.
 */
export async function sendCaretakerAlert(payload: CaretakerAlertPayload): Promise<void> {
  if (!firebaseAdmin) {
    logger.warn({ patientId: payload.patientId }, 'Skipping caretaker FCM alert: Firebase Admin not initialized');
    return;
  }

  const caretakers = await prisma.patientCaretaker.findMany({
    where: {
      patientId: payload.patientId,
      status: CaretakerStatus.ACTIVE,
      user: { deletedAt: null },
    },
    include: {
      user: {
        select: {
          id: true,
          fcmTokens: true,
        },
      },
    },
  });

  const tokenToUsers = new Map<string, Set<string>>();
  for (const ct of caretakers) {
    if (!ct.user) continue;
    for (const token of ct.user.fcmTokens || []) {
      const trimmed = token.trim();
      if (!trimmed) continue;
      if (!tokenToUsers.has(trimmed)) {
        tokenToUsers.set(trimmed, new Set());
      }
      tokenToUsers.get(trimmed)!.add(ct.user.id);
    }
  }

  const tokens = Array.from(tokenToUsers.keys());
  if (tokens.length === 0) {
    return;
  }

  try {
    const response = await getMessaging(firebaseAdmin).sendEachForMulticast({
      tokens,
      notification: {
        title: payload.title,
        body: payload.body,
      },
      data: payload.data,
      android: {
        priority: 'high',
        notification: {
          channelId: 'caretaker_alerts_v2',
          icon: 'ic_notification',
          sound: 'default',
          color: '#2563EB',
        },
      },
    });

    // Prune invalid/unregistered tokens from users.fcm_tokens
    const invalidTokens: string[] = [];
    response.responses.forEach((res, idx) => {
      if (!res.success && res.error && INVALID_TOKEN_CODES.has(res.error.code)) {
        invalidTokens.push(tokens[idx]);
      }
    });

    if (invalidTokens.length > 0) {
      const invalidSet = new Set(invalidTokens);
      const affectedUserIds = new Set<string>();
      for (const badToken of invalidTokens) {
        tokenToUsers.get(badToken)?.forEach((uid) => affectedUserIds.add(uid));
      }

      await Promise.all(
        Array.from(affectedUserIds).map(async (uid) => {
          const user = await prisma.user.findUnique({
            where: { id: uid },
            select: { fcmTokens: true },
          });
          if (!user) return;
          const filtered = user.fcmTokens.filter((t) => !invalidSet.has(t));
          if (filtered.length !== user.fcmTokens.length) {
            await prisma.user.update({
              where: { id: uid },
              data: { fcmTokens: filtered },
            });
          }
        })
      );

      logger.info({ prunedCount: invalidTokens.length }, 'Pruned invalid FCM tokens');
    }

    logger.info(
      {
        patientId: payload.patientId,
        successCount: response.successCount,
        failureCount: response.failureCount,
      },
      'Caretaker FCM alert dispatched'
    );
  } catch (err) {
    logger.error({ err, patientId: payload.patientId }, 'Failed to dispatch caretaker FCM alert');
  }
}
