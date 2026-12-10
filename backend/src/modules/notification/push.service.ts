import { CaretakerStatus } from '@prisma/client';
import { getMessaging, MulticastMessage } from 'firebase-admin/messaging';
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

async function collectPatientUserTokens(
  patientId: string
): Promise<Map<string, Set<string>>> {
  const caretakers = await prisma.patientCaretaker.findMany({
    where: {
      patientId,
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
  return tokenToUsers;
}

async function dispatchMulticastAndPrune(
  patientId: string,
  tokenToUsers: Map<string, Set<string>>,
  message: Omit<MulticastMessage, 'tokens'>,
  label: string
): Promise<void> {
  if (!firebaseAdmin) {
    logger.warn({ patientId }, `Skipping ${label}: Firebase Admin not initialized`);
    return;
  }

  const tokens = Array.from(tokenToUsers.keys());
  if (tokens.length === 0) return;

  try {
    const response = await getMessaging(firebaseAdmin).sendEachForMulticast({
      ...message,
      tokens,
    });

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
        patientId,
        successCount: response.successCount,
        failureCount: response.failureCount,
      },
      `${label} dispatched`
    );
  } catch (err) {
    logger.error({ err, patientId }, `Failed to dispatch ${label}`);
  }
}

/**
 * Dispatches a high-priority FCM push notification to all active caretakers linked to a patient,
 * and prunes any invalid/unregistered device tokens returned by Firebase.
 */
export async function sendCaretakerAlert(payload: CaretakerAlertPayload): Promise<void> {
  const tokenToUsers = await collectPatientUserTokens(payload.patientId);
  await dispatchMulticastAndPrune(
    payload.patientId,
    tokenToUsers,
    {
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
    },
    'Caretaker FCM alert'
  );
}

/**
 * Dispatches a silent high-priority data-only FCM message to all devices linked to a patient
 * so background/closed apps wake up and re-sync local medicine alarms.
 */
export async function sendPatientScheduleSyncPush(patientId: string): Promise<void> {
  const tokenToUsers = await collectPatientUserTokens(patientId);
  await dispatchMulticastAndPrune(
    patientId,
    tokenToUsers,
    {
      data: {
        type: 'SYNC_ALARMS',
        patientId,
        ts: String(Date.now()),
      },
      android: {
        priority: 'high',
      },
    },
    'Patient alarm sync push'
  );
}
