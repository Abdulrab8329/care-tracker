import notifee, {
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
  buildRingerAwareAlarmAndroid,
  ensureDoseChannels,
  getAlarmSoundConfig,
  getExpectedChannelIdForMode,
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
    await NativeAlarmService.scheduleBackgroundSync().catch(() => {});
  } catch (err) {
    console.warn('[NOTIFEE] Failed to queue offline dose action:', err);
  }
}

export async function flushDoseActionQueue(): Promise<void> {
  if (isFlushing) return;
  isFlushing = true;
  try {
    const nativeItems = await NativeAlarmService.drainNativeQueuedActions();
    const raw = await PersistentStorage.getItem(OFFLINE_QUEUE_KEY);
    const existingQueue: QueuedDoseAction[] = raw ? JSON.parse(raw) : [];

    const seenIds = new Set(existingQueue.map((q) => q.eventId));
    const queue: QueuedDoseAction[] = [...existingQueue];
    for (const ni of nativeItems) {
      if (ni.eventId && ni.doseId && !seenIds.has(ni.eventId)) {
        seenIds.add(ni.eventId);
        queue.push(ni);
      }
    }

    if (nativeItems.length > 0) {
      await PersistentStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(queue));
    }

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
  const notification = detail.notification;

  // Trigger-time check: if device switched to Silent/Vibrate/DND after scheduling, re-post on the matching channel
  if (type === EventType.DELIVERED && notification?.data?.type === 'DOSE_ALARM') {
    if (notification.data?.ringerChecked === '1') return;
    const config = await getAlarmSoundConfig();
    const channels = await ensureDoseChannels(config);
    const expectedChannelId = await getExpectedChannelIdForMode(channels);

    if (notification.android?.channelId !== expectedChannelId && notification.id) {
      await notifee.cancelNotification(notification.id).catch(() => {});
      await NativeAlarmService.stopAlarmSound().catch(() => {});
      const updatedAndroid = await buildRingerAwareAlarmAndroid({
        channels,
        body: notification.body || 'Time to take your scheduled medicines',
        color: notification.android?.color,
      });
      await notifee.displayNotification({
        ...notification,
        data: { ...notification.data, ringerChecked: '1' },
        android: updatedAndroid,
      });
    }
    return;
  }

  if (type === EventType.DISMISSED && notification?.data?.type === 'DOSE_ALARM') {
    await NativeAlarmService.stopAlarmSound().catch(() => {});
    const dismissCount = Number(notification.data?.dismissCount || '0');
    const firstTriggeredAt = Number(notification.data?.firstTriggeredAt || String(Date.now()));
    const withinGrace = Date.now() - firstTriggeredAt <= 15 * 60 * 1000;
    if (dismissCount < 6 && withinGrace && notification.id) {
      setTimeout(async () => {
        try {
          const config = await getAlarmSoundConfig();
          const channels = await ensureDoseChannels(config);
          const body = notification.body || 'Time to take your scheduled medicines';
          const silentAndroid = await buildRingerAwareAlarmAndroid({
            channels,
            body,
            color: notification.android?.color,
          });
          await notifee.displayNotification({
            ...notification,
            data: {
              ...notification.data,
              dismissCount: String(dismissCount + 1),
              firstTriggeredAt: String(firstTriggeredAt),
            },
            android: {
              ...silentAndroid,
              channelId: channels.silentChannelId,
              sound: undefined,
              loopSound: false,
              vibrationPattern: undefined,
              fullScreenAction: undefined,
            },
          });
        } catch {
          // Ignore re-post errors
        }
      }, 1500);
    }
    return;
  }

  if (type !== EventType.ACTION_PRESS || !detail.pressAction?.id) {
    return;
  }

  const actionId = detail.pressAction.id;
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
    const channels = await ensureDoseChannels(config);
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

    const body = notification?.body || 'Time to take your scheduled medicines';
    const androidConfig = await buildRingerAwareAlarmAndroid({
      channels,
      body,
    });

    const targetId = (notification?.id || `snooze_${Date.now()}`).replace(/^snooze_/, '');
    await notifee.createTriggerNotification(
      {
        id: targetId,
        title: notification?.title?.startsWith('⏰')
          ? notification.title
          : `⏰ Snoozed: ${notification?.title || 'Medicine Reminder'}`,
        body,
        data,
        android: androidConfig,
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
