import { Platform } from 'react-native';
import notifee, {
  AndroidCategory,
  AndroidImportance,
  AndroidStyle,
  TimestampTrigger,
  TriggerType,
} from '@notifee/react-native';
import { PersistentStorage } from '../storage/persistentStorage';

export type AlarmSoundKey = 'caretracker_alarm' | 'loud_siren';
export type AlarmSoundMode = AlarmSoundKey | 'custom';

export interface AlarmSoundConfig {
  mode: AlarmSoundMode;
  uri?: string;
  title?: string;
  channelVersion?: number;
}

export const PRE_REMINDER_CHANNEL_ID = 'dose_pre_reminder';
export const CARETAKER_ALERTS_CHANNEL_ID = 'caretaker_alerts';
const LEGACY_CLEARED_KEY = 'legacy_kotlin_alarms_cleared_v1';
const SOUND_PREF_KEY = 'alarm_sound_preference_v1';

export function resolveChannelDetails(config: AlarmSoundConfig): {
  channelId: string;
  sound: string;
  channelName: string;
} {
  if (config.mode === 'custom' && config.uri) {
    const version = config.channelVersion || 1;
    return {
      channelId: `caretracker_alarm_custom_v${version}`,
      sound: config.uri,
      channelName: `Medicine Alarms (${config.title || 'Custom'})`,
    };
  }
  const key: AlarmSoundKey = config.mode === 'loud_siren' ? 'loud_siren' : 'caretracker_alarm';
  return {
    channelId: `dose_alarm_${key}`,
    sound: key,
    channelName: key === 'loud_siren' ? 'Medicine Alarms (Loud Siren)' : 'Medicine Alarms',
  };
}

export async function getAlarmSoundConfig(): Promise<AlarmSoundConfig> {
  const saved = await PersistentStorage.getItem(SOUND_PREF_KEY);
  if (!saved) return { mode: 'caretracker_alarm' };
  if (saved === 'loud_siren' || saved === 'caretracker_alarm') {
    return { mode: saved };
  }
  try {
    const parsed = JSON.parse(saved) as AlarmSoundConfig;
    if (parsed?.mode === 'custom' && parsed.uri) return parsed;
    if (parsed?.mode === 'loud_siren' || parsed?.mode === 'caretracker_alarm') {
      return { mode: parsed.mode, channelVersion: parsed.channelVersion };
    }
  } catch {
    // Fallback to default
  }
  return { mode: 'caretracker_alarm' };
}

export async function getPreferredAlarmSound(): Promise<AlarmSoundKey> {
  const cfg = await getAlarmSoundConfig();
  return cfg.mode === 'loud_siren' ? 'loud_siren' : 'caretracker_alarm';
}

export async function setPreferredAlarmSound(soundKey: AlarmSoundKey): Promise<AlarmSoundConfig> {
  const current = await getAlarmSoundConfig();
  const next: AlarmSoundConfig = {
    mode: soundKey,
    channelVersion: current.channelVersion || 0,
  };
  await PersistentStorage.setItem(SOUND_PREF_KEY, JSON.stringify(next));
  await ensureDoseChannels(next);
  return next;
}

export async function setCustomAlarmRingtone(
  uri: string,
  title: string
): Promise<AlarmSoundConfig> {
  const current = await getAlarmSoundConfig();
  const nextVersion = (current.channelVersion || 0) + 1;
  const next: AlarmSoundConfig = {
    mode: 'custom',
    uri,
    title,
    channelVersion: nextVersion,
  };
  await PersistentStorage.setItem(SOUND_PREF_KEY, JSON.stringify(next));
  await ensureDoseChannels(next);
  return next;
}

export async function ensureDoseChannels(
  configInput?: AlarmSoundConfig
): Promise<{ channelId: string; sound: string }> {
  const config = configInput ?? (await getAlarmSoundConfig());
  const { channelId, sound, channelName } = resolveChannelDetails(config);
  if (Platform.OS !== 'android') return { channelId, sound };

  await notifee.createChannel({
    id: PRE_REMINDER_CHANNEL_ID,
    name: 'Upcoming Dose Pre-Reminders',
    importance: AndroidImportance.DEFAULT,
    sound: 'soft_chime',
    vibration: false,
  });

  await notifee.createChannel({
    id: channelId,
    name: channelName,
    importance: AndroidImportance.HIGH,
    sound,
    vibration: true,
    bypassDnd: true,
  });

  await notifee.createChannel({
    id: CARETAKER_ALERTS_CHANNEL_ID,
    name: 'Caretaker Alerts',
    importance: AndroidImportance.HIGH,
    sound: 'caretracker_alarm',
    vibration: true,
  });

  return { channelId, sound };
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
  } catch (err) {
    console.warn('[NOTIFEE] Exact alarmManager trigger failed, falling back:', err);
    await notifee.createTriggerNotification(notification, {
      type: TriggerType.TIMESTAMP,
      timestamp,
    });
  }
}

export async function cancelPatientDoseAlarms(alarmId: string): Promise<void> {
  await notifee.cancelTriggerNotification(`pre_${alarmId}`).catch(() => {});
  await notifee.cancelTriggerNotification(alarmId).catch(() => {});
}

export async function schedulePatientDoseAlarms(
  input: DoseAlarmScheduleInput
): Promise<void> {
  const config = await getAlarmSoundConfig();
  const { channelId, sound } = await ensureDoseChannels(config);
  const now = Date.now();

  const preReminderMs = input.timestampMs - 5 * 60 * 1000;
  if (preReminderMs > now) {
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
          channelId: PRE_REMINDER_CHANNEL_ID,
          importance: AndroidImportance.DEFAULT,
          sound: 'soft_chime',
          color: input.patientColor,
          pressAction: { id: 'default' },
        },
      },
      preReminderMs
    );
  }

  if (input.timestampMs >= now - 15 * 60 * 1000) {
    const exactTimestamp = Math.max(input.timestampMs, now + 3000);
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
          soundKey: sound,
        },
        android: {
          channelId,
          importance: AndroidImportance.HIGH,
          category: AndroidCategory.ALARM,
          sound,
          color: input.patientColor,
          fullScreenAction: { id: 'default' },
          pressAction: { id: 'default' },
          ...(input.imageUrl
            ? {
                style: {
                  type: AndroidStyle.BIGPICTURE,
                  picture: input.imageUrl,
                },
              }
            : {}),
          actions: [
            { title: '✓ Take', pressAction: { id: 'TAKE_DOSE' } },
            { title: '✕ Skip', pressAction: { id: 'SKIP_DOSE' } },
            { title: '⏰ Snooze 10m', pressAction: { id: 'SNOOZE_10M' } },
          ],
        },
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
  const { channelId, sound } = await ensureDoseChannels(config);
  const id = params?.id || `instant_${Date.now()}`;

  await notifee.displayNotification({
    id,
    title: params?.title || 'CareTracker — Medicine Reminder',
    body: params?.body || 'Time to take your scheduled medicines',
    data: {
      type: 'DOSE_ALARM',
      alarmId: id,
      patientId: params?.patientId || 'test_patient',
      patientName: params?.patientName || 'Patient',
      doseIds: JSON.stringify(params?.doseIds || []),
      imageUrl: params?.imageUrl || '',
      soundKey: sound,
    },
    android: {
      channelId,
      importance: AndroidImportance.HIGH,
      category: AndroidCategory.ALARM,
      sound,
      color: params?.patientColor || '#2563EB',
      fullScreenAction: { id: 'default' },
      pressAction: { id: 'default' },
      ...(params?.imageUrl
        ? {
            style: {
              type: AndroidStyle.BIGPICTURE,
              picture: params.imageUrl,
            },
          }
        : {}),
      actions: [
        { title: '✓ Take', pressAction: { id: 'TAKE_DOSE' } },
        { title: '✕ Skip', pressAction: { id: 'SKIP_DOSE' } },
        { title: '⏰ Snooze 10m', pressAction: { id: 'SNOOZE_10M' } },
      ],
    },
  });
}
