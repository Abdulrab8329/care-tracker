import notifee, {
  AndroidCategory,
  AndroidImportance,
  AndroidStyle,
  AndroidVisibility,
  Event,
  EventType,
  TimestampTrigger,
  TriggerType,
} from '@notifee/react-native';
import { DoseService, OfflineDoseActionPayload } from '../api/doseService';
import { TokenStorage } from '../api/tokenStorage';
import { PersistentStorage } from '../storage/persistentStorage';
import { NativeAlarmService } from './nativeAlarmService';
import {
  ensureDoseChannels,
  getAlarmSoundConfig,
} from './notifeeAlarmService';

const OFFLINE_QUEUE_KEY = 'offline_dose_action_queue_v1';
let isFlushing = false;

export type QueuedDoseAction = OfflineDoseActionPayload;

export function createOfflineActionEvent(
  doseId: string,
  action: 'TAKEN' | 'SKIPPED' | 'SNOOZED'
): QueuedDoseAction {
  const rand = Math.random().toString(36).slice(2, 10);
  let timezone: string | undefined;
  try {
    timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    timezone = undefined;
  }
  return {
    eventId: `evt_${Date.now()}_${rand}`,
    doseId,
    action,
    actionAt: new Date().toISOString(),
    timezone,
  };
}

export async function enqueueOfflineAction(item: QueuedDoseAction): Promise<void> {
  try {
    const raw = await PersistentStorage.getItem(OFFLINE_QUEUE_KEY);
    const queue: QueuedDoseAction[] = raw ? JSON.parse(raw) : [];
    queue.push(item);
    await PersistentStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
  } catch (err) {
    console.warn('[NOTIFEE] Failed to queue offline dose action:', err);
  }
}

export async function flushDoseActionQueue(): Promise<void> {
  if (isFlushing) return;
  isFlushing = true;
  try {
    const raw = await PersistentStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return;

    const queue: QueuedDoseAction[] = JSON.parse(raw);
    if (queue.length === 0) return;

    await TokenStorage.restoreTokens();
    const processedEventIds = await DoseService.syncOfflineActions(queue);
    if (processedEventIds.length === 0) return;

    const processedSet = new Set(processedEventIds);
    const latestRaw = await PersistentStorage.getItem(OFFLINE_QUEUE_KEY);
    const latestQueue: QueuedDoseAction[] = latestRaw ? JSON.parse(latestRaw) : [];
    const remaining = latestQueue.filter((item) => !processedSet.has(item.eventId));

    if (remaining.length === 0) {
      await PersistentStorage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      await PersistentStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(remaining));
    }
  } catch (err) {
    console.warn('[NOTIFEE] Failed to flush offline dose action queue:', err);
  } finally {
    isFlushing = false;
  }
}

export const flushOfflineDoseActions = flushDoseActionQueue;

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
  await NativeAlarmService.stopAlarmSound().catch(() => {});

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

  if (actionId === 'SNOOZE_10M') {
    const config = await getAlarmSoundConfig();
    const { channelId, sound } = await ensureDoseChannels(config);
    const snoozeAt = Date.now() + 10 * 60 * 1000;
    const trigger: TimestampTrigger = {
      type: TriggerType.TIMESTAMP,
      timestamp: snoozeAt,
      alarmManager: { allowWhileIdle: true },
    };

    if (doseIds.length > 0) {
      const { usePatientStore } = require('../../store/usePatientStore');
      usePatientStore.getState().applyLocalSnooze(doseIds, 10);
      for (const doseId of doseIds) {
        await enqueueOfflineAction(createOfflineActionEvent(doseId, 'SNOOZED'));
      }
      flushDoseActionQueue().catch(() => {});
    }

    await notifee.createTriggerNotification(
      {
        id: `snooze_${notification?.id || Date.now()}`,
        title: `⏰ Snoozed: ${notification?.title || 'Medicine Reminder'}`,
        body: notification?.body || 'Time to take your scheduled medicines',
        data,
        android: {
          channelId,
          importance: AndroidImportance.HIGH,
          visibility: AndroidVisibility.PUBLIC,
          category: AndroidCategory.ALARM,
          sound,
          loopSound: true,
          vibrationPattern: [300, 500, 300, 500],
          ongoing: true,
          autoCancel: false,
          fullScreenAction: { id: 'default' },
          pressAction: { id: 'default' },
          style: {
            type: AndroidStyle.BIGTEXT,
            text: notification?.body || 'Time to take your scheduled medicines',
          },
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

  if (doseIds.length === 0) return;

  const action: 'TAKEN' | 'SKIPPED' = actionId === 'TAKE_DOSE' ? 'TAKEN' : 'SKIPPED';
  const { usePatientStore } = require('../../store/usePatientStore');
  usePatientStore.getState().applyLocalDoseStatus(doseIds, action === 'TAKEN' ? 'taken' : 'skipped');

  for (const doseId of doseIds) {
    await enqueueOfflineAction(createOfflineActionEvent(doseId, action));
  }
  await flushDoseActionQueue().catch(() => {});
}
