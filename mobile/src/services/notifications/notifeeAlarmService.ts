import { NativeModules, Platform } from 'react-native';
import notifee, {
  AndroidCategory,
  AndroidImportance,
  AndroidStyle,
  AndroidVisibility,
  NotificationAndroid,
  TimestampTrigger,
  TriggerType,
} from '@notifee/react-native';
import { PersistentStorage } from '../storage/persistentStorage';
import {
  getDefaultAlarmRingtone,
  getDefaultNotificationSound,
} from './ringtonePickerService';

export type AlarmSoundMode = 'system_default' | 'custom';

export interface AlarmSoundConfig {
  mode: AlarmSoundMode;
  uri?: string;
  title?: string;
  channelVersion: number;
}

export const PRE_REMINDER_CHANNEL_ID = 'dose_pre_reminder_v2';
export const CARETAKER_ALERTS_CHANNEL_ID = 'caretaker_alerts_v2';
export const ALARM_NORMAL_CHANNEL_PREFIX = 'medtracker_alarm_normal';
export const ALARM_VIBRATE_CHANNEL_ID = 'medtracker_alarm_vibrate';
export const ALARM_SILENT_CHANNEL_ID = 'medtracker_alarm_silent';
const LEGACY_CLEARED_KEY = 'legacy_kotlin_alarms_cleared_v1';
const SOUND_PREF_KEY = 'alarm_sound_preference_v2';

export async function getAlarmSoundConfig(): Promise<AlarmSoundConfig> {
  const saved = await PersistentStorage.getItem(SOUND_PREF_KEY);
  if (saved) {
    try {
      const parsed = JSON.parse(saved) as AlarmSoundConfig;
      if (parsed?.mode === 'custom' && parsed.uri) {
        return {
          mode: 'custom',
          uri: parsed.uri,
          title: parsed.title || 'Phone Ringtone',
          channelVersion: parsed.channelVersion || 1,
        };
      }
      if (parsed?.mode === 'system_default') {
        const def = await getDefaultAlarmRingtone();
        return {
          mode: 'system_default',
          uri: def.uri,
          title: def.title || 'Default Alarm (System)',
          channelVersion: parsed.channelVersion || 1,
        };
      }
    } catch {
      // Fall through to system default
    }
  }

  const def = await getDefaultAlarmRingtone();
  const initialized: AlarmSoundConfig = {
    mode: 'system_default',
    uri: def.uri,
    title: def.title || 'Default Alarm (System)',
    channelVersion: 1,
  };
  await PersistentStorage.setItem(SOUND_PREF_KEY, JSON.stringify(initialized)).catch(() => {});
  return initialized;
}

export async function setCustomAlarmRingtone(
  uri: string,
  title: string
): Promise<AlarmSoundConfig> {
  const current = await getAlarmSoundConfig();
  const next: AlarmSoundConfig = {
    mode: 'custom',
    uri,
    title,
    channelVersion: (current.channelVersion || 1) + 1,
  };
  await PersistentStorage.setItem(SOUND_PREF_KEY, JSON.stringify(next));
  await ensureDoseChannels(next);
  return next;
}

export async function resetAlarmRingtoneToDefault(): Promise<AlarmSoundConfig> {
  const current = await getAlarmSoundConfig();
  const def = await getDefaultAlarmRingtone();
  const next: AlarmSoundConfig = {
    mode: 'system_default',
    uri: def.uri,
    title: def.title || 'Default Alarm (System)',
    channelVersion: (current.channelVersion || 1) + 1,
  };
  await PersistentStorage.setItem(SOUND_PREF_KEY, JSON.stringify(next));
  await ensureDoseChannels(next);
  return next;
}

export interface DoseChannelsResult {
  channelId: string;
  vibrateChannelId: string;
  silentChannelId: string;
  sound: string;
}

export async function getRingerModeSafe(): Promise<'NORMAL' | 'VIBRATE' | 'SILENT'> {
  if (Platform.OS !== 'android') return 'NORMAL';
  try {
    const mod = NativeModules.AlarmBridgeModule;
    if (!mod?.getDeviceRingerMode) return 'NORMAL';
    const mode = await mod.getDeviceRingerMode();
    if (mode === 'SILENT' || mode === 'VIBRATE') return mode;
    return 'NORMAL';
  } catch {
    return 'NORMAL';
  }
}

export async function ensureDoseChannels(
  configInput?: AlarmSoundConfig
): Promise<DoseChannelsResult> {
  const config = configInput ?? (await getAlarmSoundConfig());
  const version = config.channelVersion || 1;
  const channelId =
    version === 1 ? ALARM_NORMAL_CHANNEL_PREFIX : `${ALARM_NORMAL_CHANNEL_PREFIX}_v${version}`;
  const sound = config.uri || 'default';
  const channelName =
    config.mode === 'custom' && config.title
      ? `Medicine Alarms (${config.title})`
      : 'Medicine Alarms';

  if (Platform.OS !== 'android') {
    return {
      channelId,
      vibrateChannelId: ALARM_VIBRATE_CHANNEL_ID,
      silentChannelId: ALARM_SILENT_CHANNEL_ID,
      sound,
    };
  }

  if (NativeModules.AlarmBridgeModule?.setAlarmRingtoneUri) {
    NativeModules.AlarmBridgeModule.setAlarmRingtoneUri(config.uri || null).catch(() => {});
  }

  const notifSound = (await getDefaultNotificationSound()).uri || 'default';

  await notifee.createChannel({
    id: PRE_REMINDER_CHANNEL_ID,
    name: 'Upcoming Dose Pre-Reminders',
    importance: AndroidImportance.HIGH,
    visibility: AndroidVisibility.PUBLIC,
    sound: notifSound,
    vibration: true,
    bypassDnd: false,
  });

  await notifee.createChannel({
    id: channelId,
    name: channelName,
    importance: AndroidImportance.HIGH,
    visibility: AndroidVisibility.PUBLIC,
    sound,
    vibration: true,
    bypassDnd: false,
  });

  await notifee.createChannel({
    id: ALARM_VIBRATE_CHANNEL_ID,
    name: 'Medicine Alarms (Vibrate Only)',
    importance: AndroidImportance.HIGH,
    visibility: AndroidVisibility.PUBLIC,
    vibration: true,
    bypassDnd: false,
  });

  await notifee.createChannel({
    id: ALARM_SILENT_CHANNEL_ID,
    name: 'Medicine Alarms (Silent)',
    importance: AndroidImportance.HIGH,
    visibility: AndroidVisibility.PUBLIC,
    vibration: false,
    bypassDnd: false,
  });

  await notifee.createChannel({
    id: CARETAKER_ALERTS_CHANNEL_ID,
    name: 'Caretaker Alerts',
    importance: AndroidImportance.HIGH,
    sound: notifSound,
    vibration: true,
    bypassDnd: false,
  });

  return {
    channelId,
    vibrateChannelId: ALARM_VIBRATE_CHANNEL_ID,
    silentChannelId: ALARM_SILENT_CHANNEL_ID,
    sound,
  };
}

export async function getExpectedChannelIdForMode(
  channels: DoseChannelsResult,
  mode?: 'NORMAL' | 'VIBRATE' | 'SILENT'
): Promise<string> {
  const activeMode = mode ?? (await getRingerModeSafe());
  if (activeMode === 'SILENT') return channels.silentChannelId;
  if (activeMode === 'VIBRATE') return channels.vibrateChannelId;
  return channels.channelId;
}

export async function resyncTriggerChannelsForRingerMode(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    const triggers = await notifee.getTriggerNotifications();
    if (triggers.length === 0) return;

    const config = await getAlarmSoundConfig();
    const channels = await ensureDoseChannels(config);
    const mode = await getRingerModeSafe();
    const targetChannelId = await getExpectedChannelIdForMode(channels, mode);

    for (const item of triggers) {
      const notif = item.notification;
      const trigger = item.trigger as TimestampTrigger | undefined;
      if (!notif?.id || !trigger || trigger.type !== TriggerType.TIMESTAMP) continue;
      if (notif.data?.type !== 'DOSE_ALARM') continue;
      if (notif.android?.channelId === targetChannelId) continue;

      const updatedAndroid = await buildRingerAwareAlarmAndroid({
        channels,
        body: notif.body || 'Time to take your scheduled medicines',
        color: notif.android?.color,
      });

      await createTriggerWithFallback(
        {
          ...notif,
          android: updatedAndroid,
        },
        trigger.timestamp
      );
    }
  } catch {
    // Ignore transient resync errors
  }
}

export async function buildRingerAwareAlarmAndroid(opts: {
  channels: DoseChannelsResult;
  body: string;
  color?: string;
}): Promise<NotificationAndroid> {
  const mode = await getRingerModeSafe();
  const channelId =
    mode === 'SILENT'
      ? opts.channels.silentChannelId
      : mode === 'VIBRATE'
      ? opts.channels.vibrateChannelId
      : opts.channels.channelId;

  return {
    channelId,
    importance: AndroidImportance.HIGH,
    visibility: AndroidVisibility.PUBLIC,
    category: AndroidCategory.ALARM,
    ...(mode === 'NORMAL' ? { sound: opts.channels.sound, loopSound: true } : { loopSound: false }),
    ...(mode !== 'SILENT' ? { vibrationPattern: [300, 500, 300, 500] } : {}),
    ongoing: true,
    autoCancel: false,
    smallIcon: 'ic_notification',
    color: opts.color || '#2563EB',
    fullScreenAction: { id: 'default' },
    pressAction: { id: 'default' },
    style: {
      type: AndroidStyle.BIGTEXT,
      text: opts.body,
    },
    actions: [
      { title: '✓ Take', pressAction: { id: 'TAKE_DOSE' } },
      { title: '✕ Skip', pressAction: { id: 'SKIP_DOSE' } },
      { title: '⏰ Snooze 10m', pressAction: { id: 'SNOOZE_10M' } },
    ],
  };
}

export async function clearLegacyKotlinAlarmsOnce(
  clearAllNativeFn?: () => Promise<boolean>
): Promise<void> {
  try {
    const alreadyCleared = await PersistentStorage.getItem(LEGACY_CLEARED_KEY);
    if (alreadyCleared === '1') return;
    if (clearAllNativeFn) {
      await clearAllNativeFn();
    }
    await PersistentStorage.setItem(LEGACY_CLEARED_KEY, '1');
  } catch (err) {
    console.warn('[NOTIFEE] Legacy Kotlin alarm cleanup skipped:', err);
  }
}

export interface DoseAlarmScheduleInput {
  alarmId: string;
  patientId: string;
  patientName: string;
  patientColor: string;
  title: string;
  body: string;
  preReminderBody: string;
  timestampMs: number;
  doseIds: string[];
  imageUrl?: string;
}

async function createTriggerWithFallback(
  notification: Parameters<typeof notifee.createTriggerNotification>[0],
  timestamp: number
): Promise<void> {
  const exactTrigger: TimestampTrigger = {
    type: TriggerType.TIMESTAMP,
    timestamp,
    alarmManager: { allowWhileIdle: true },
  };
  try {
    await notifee.createTriggerNotification(notification, exactTrigger);
  } catch {
    await notifee.createTriggerNotification(notification, {
      type: TriggerType.TIMESTAMP,
      timestamp,
    });
  }
}

export async function cancelAllScheduledDoseTriggers(): Promise<void> {
  try {
    const triggers = await notifee.getTriggerNotifications();
    const ids = triggers
      .filter(
        (t) =>
          t.notification?.data?.type === 'DOSE_ALARM' ||
          t.notification?.data?.type === 'PRE_REMINDER'
      )
      .map((t) => t.notification.id)
      .filter((id): id is string => Boolean(id));

    await Promise.all(ids.map((id) => notifee.cancelTriggerNotification(id).catch(() => {})));
  } catch {
    // Ignore cleanup errors
  }
}

export async function cancelPatientDoseAlarms(alarmId: string): Promise<void> {
  await notifee.cancelTriggerNotification(`pre_${alarmId}`).catch(() => {});
  await notifee.cancelTriggerNotification(alarmId).catch(() => {});
}

export async function cancelAllAlarmsForPatient(patientId: string): Promise<void> {
  try {
    const triggers = await notifee.getTriggerNotifications();
    const toCancel = triggers
      .filter(
        (t) =>
          t.notification?.data?.patientId === patientId ||
          (t.notification?.id && t.notification.id.includes(patientId))
      )
      .map((t) => t.notification.id)
      .filter((id): id is string => Boolean(id));

    await Promise.all(
      toCancel.map((id) => notifee.cancelTriggerNotification(id).catch(() => {}))
    );
  } catch {
    // Ignore cleanup errors
  }
}

export async function schedulePatientDoseAlarms(
  input: DoseAlarmScheduleInput
): Promise<void> {
  const config = await getAlarmSoundConfig();
  const channels = await ensureDoseChannels(config);
  const now = Date.now();

  const preReminderMs = input.timestampMs - 5 * 60 * 1000;
  if (preReminderMs > now) {
    const mode = await getRingerModeSafe();
    const notifSound = (await getDefaultNotificationSound()).uri || 'default';
    await createTriggerWithFallback(
      {
        id: `pre_${input.alarmId}`,
        title: `Upcoming in 5 mins: ${input.patientName}`,
        body: input.preReminderBody,
        data: {
          type: 'PRE_REMINDER',
          patientId: input.patientId,
          alarmId: input.alarmId,
        },
        android: {
          channelId:
            mode === 'SILENT'
              ? channels.silentChannelId
              : mode === 'VIBRATE'
              ? channels.vibrateChannelId
              : PRE_REMINDER_CHANNEL_ID,
          importance: AndroidImportance.HIGH,
          ...(mode === 'NORMAL' ? { sound: notifSound } : {}),
          smallIcon: 'ic_notification',
          color: input.patientColor || '#2563EB',
          pressAction: { id: 'default' },
        },
      },
      preReminderMs
    );
  }

  if (input.timestampMs >= now - 15 * 60 * 1000) {
    const exactTimestamp = Math.max(input.timestampMs, now + 3000);
    const androidConfig = await buildRingerAwareAlarmAndroid({
      channels,
      body: input.body,
      color: input.patientColor,
    });
    await createTriggerWithFallback(
      {
        id: input.alarmId,
        title: input.title,
        body: input.body,
        data: {
          type: 'DOSE_ALARM',
          alarmId: input.alarmId,
          patientId: input.patientId,
          patientName: input.patientName,
          doseIds: JSON.stringify(input.doseIds),
          imageUrl: input.imageUrl || '',
          soundKey: channels.sound,
        },
        android: androidConfig,
      },
      exactTimestamp
    );
  }
}

export async function triggerInstantNotifeeAlarm(params?: {
  id?: string;
  patientId?: string;
  patientName?: string;
  patientColor?: string;
  title?: string;
  body?: string;
  imageUrl?: string;
  doseIds?: string[];
}): Promise<void> {
  const config = await getAlarmSoundConfig();
  const channels = await ensureDoseChannels(config);
  const id = params?.id || `instant_${Date.now()}`;
  const body = params?.body || 'Time to take your scheduled medicines';
  const androidConfig = await buildRingerAwareAlarmAndroid({
    channels,
    body,
    color: params?.patientColor || '#2563EB',
  });

  await notifee.displayNotification({
    id,
    title: params?.title || 'MedTracker — Medicine Reminder',
    body,
    data: {
      type: 'DOSE_ALARM',
      alarmId: id,
      patientId: params?.patientId || 'test_patient',
      patientName: params?.patientName || 'Patient',
      doseIds: JSON.stringify(params?.doseIds || []),
      imageUrl: params?.imageUrl || '',
      soundKey: channels.sound,
    },
    android: androidConfig,
  });
}
