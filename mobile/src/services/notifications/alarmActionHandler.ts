import notifee, {
  AndroidCategory,
  AndroidImportance,
  Event,
  EventType,
  TimestampTrigger,
  TriggerType,
} from '@notifee/react-native';
import { DoseService } from '../api/doseService';
import { TokenStorage } from '../api/tokenStorage';
import { PersistentStorage } from '../storage/persistentStorage';
import {
  AlarmSoundKey,
  ensureDoseChannels,
  getPreferredAlarmSound,
} from './notifeeAlarmService';

const OFFLINE_QUEUE_KEY = 'offline_dose_action_queue_v1';

interface QueuedDoseAction {
  doseId: string;
  action: 'take' | 'skip';
  queuedAt: string;
}

async function enqueueOfflineAction(item: QueuedDoseAction): Promise<void> {
  try {
    const raw = await PersistentStorage.getItem(OFFLINE_QUEUE_KEY);
    const queue: QueuedDoseAction[] = raw ? JSON.parse(raw) : [];
    queue.push(item);
    await PersistentStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch (err) {
    console.warn('[NOTIFEE] Failed to queue offline dose action:', err);
  }
}

export async function flushOfflineDoseActions(): Promise<void> {
  try {
    const raw = await PersistentStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return;

    const queue: QueuedDoseAction[] = JSON.parse(raw);
    if (queue.length === 0) return;

    await TokenStorage.restoreTokens();
    const remaining: QueuedDoseAction[] = [];

    for (const item of queue) {
      try {
        if (item.action === 'take') {
          await DoseService.takeDose(item.doseId, 'Confirmed from lock-screen');
        } else {
          await DoseService.skipDose(item.doseId, 'Skipped from lock-screen');
        }
      } catch {
        remaining.push(item);
      }
    }

    if (remaining.length === 0) {
      await PersistentStorage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      await PersistentStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
    }
  } catch (err) {
    console.warn('[NOTIFEE] Failed to flush offline dose action queue:', err);
  }
}

export async function handleNotifeeActionEvent(event: Event): Promise<void> {
  const { type, detail } = event;
  if (type !== EventType.ACTION_PRESS || !detail.pressAction?.id) {
    return;
  }

  const actionId = detail.pressAction.id;
  const notification = detail.notification;
  const data = notification?.data || {};

  if (notification?.id) {
    await notifee.cancelNotification(notification.id).catch(() => {});
  }

  if (actionId === 'SNOOZE_10M') {
    const soundKey =
      (data.soundKey as AlarmSoundKey | undefined) || (await getPreferredAlarmSound());
    const channelId = await ensureDoseChannels(soundKey);
    const snoozeAt = Date.now() + 10 * 60 * 1000;
    const trigger: TimestampTrigger = {
      type: TriggerType.TIMESTAMP,
      timestamp: snoozeAt,
      alarmManager: { allowWhileIdle: true },
    };

    await notifee.createTriggerNotification(
      {
        id: `snooze_${notification?.id || Date.now()}`,
        title: `⏰ Snoozed: ${notification?.title || 'Medicine Reminder'}`,
        body: notification?.body || 'Time to take your scheduled medicines',
        data,
        android: {
          channelId,
          importance: AndroidImportance.HIGH,
          category: AndroidCategory.ALARM,
          sound: soundKey,
          fullScreenAction: { id: 'default' },
          pressAction: { id: 'default' },
          actions: [
            { title: '✓ Take', pressAction: { id: 'TAKE_DOSE' } },
            { title: '✕ Skip', pressAction: { id: 'SKIP_DOSE' } },
            { title: '⏰ Snooze 10m', pressAction: { id: 'SNOOZE_10M' } },
          ],
        },
      },
      trigger
    );
    return;
  }

  if (actionId !== 'TAKE_DOSE' && actionId !== 'SKIP_DOSE') {
    return;
  }

  let doseIds: string[] = [];
  if (typeof data.doseIds === 'string' && data.doseIds.trim()) {
    try {
      const parsed = JSON.parse(data.doseIds);
      if (Array.isArray(parsed)) {
        doseIds = parsed.filter((id): id is string => typeof id === 'string');
      }
    } catch {
      doseIds = [];
    }
  }

  if (doseIds.length === 0) return;

  await TokenStorage.restoreTokens();
  const action: 'take' | 'skip' = actionId === 'TAKE_DOSE' ? 'take' : 'skip';

  for (const doseId of doseIds) {
    try {
      if (action === 'take') {
        await DoseService.takeDose(doseId, 'Confirmed from lock-screen');
      } else {
        await DoseService.skipDose(doseId, 'Skipped from lock-screen');
      }
    } catch {
      await enqueueOfflineAction({
        doseId,
        action,
        queuedAt: new Date().toISOString(),
      });
    }
  }
}
