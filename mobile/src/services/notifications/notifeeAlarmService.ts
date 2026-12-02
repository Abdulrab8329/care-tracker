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

export const PRE_REMINDER_CHANNEL_ID = 'dose_pre_reminder';
export const CARETAKER_ALERTS_CHANNEL_ID = 'caretaker_alerts';
const LEGACY_CLEARED_KEY = 'legacy_kotlin_alarms_cleared_v1';
const SOUND_PREF_KEY = 'alarm_sound_preference_v1';

export function getAlarmChannelId(soundKey: AlarmSoundKey = 'caretracker_alarm'): string {
  return `dose_alarm_${soundKey}`;
}

export async function getPreferredAlarmSound(): Promise<AlarmSoundKey> {
  const saved = await PersistentStorage.getItem(SOUND_PREF_KEY);
  return saved === 'loud_siren' ? 'loud_siren' : 'caretracker_alarm';
}

export async function setPreferredAlarmSound(soundKey: AlarmSoundKey): Promise<void> {
  await PersistentStorage.setItem(SOUND_PREF_KEY, soundKey);
  await ensureDoseChannels(soundKey);
}

export async function ensureDoseChannels(
  soundKey: AlarmSoundKey = 'caretracker_alarm'
): Promise<string> {
  const channelId = getAlarmChannelId(soundKey);
  if (Platform.OS !== 'android') return channelId;

  await notifee.createChannel({
    id: PRE_REMINDER_CHANNEL_ID,
    name: 'Upcoming Dose Pre-Reminders',
    importance: AndroidImportance.DEFAULT,
    sound: 'soft_chime',
    vibration: false,
  });

  await notifee.createChannel({
    id: channelId,
    name: soundKey === 'loud_siren' ? 'Medicine Alarms (Loud Siren)' : 'Medicine Alarms',
    importance: AndroidImportance.HIGH,
    sound: soundKey,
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

  return channelId;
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

export async function schedulePatientDoseAlarms(
  input: DoseAlarmScheduleInput
): Promise<void> {
  const soundKey = await getPreferredAlarmSound();
  const channelId = await ensureDoseChannels(soundKey);
  const now = Date.now();

  // Stage 1: T-5 min pre-reminder
  const preReminderMs = input.timestampMs - 5 * 60 * 1000;
  if (preReminderMs > now) {
    const preTrigger: TimestampTrigger = {
      type: TriggerType.TIMESTAMP,
      timestamp: preReminderMs,
      alarmManager: { allowWhileIdle: true },
    };

    await notifee.createTriggerNotification(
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
      preTrigger
    );
  }

  // Stage 2: Exact due-time alarm (with BigPicture & Take/Skip/Snooze lock-screen actions)
  if (input.timestampMs >= now - 15 * 60 * 1000) {
    const exactTimestamp = Math.max(input.timestampMs, now + 3000);
    const exactTrigger: TimestampTrigger = {
      type: TriggerType.TIMESTAMP,
      timestamp: exactTimestamp,
      alarmManager: { allowWhileIdle: true },
    };

    await notifee.createTriggerNotification(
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
          soundKey,
        },
        android: {
          channelId,
          importance: AndroidImportance.HIGH,
          category: AndroidCategory.ALARM,
          sound: soundKey,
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
      exactTrigger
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
  const soundKey = await getPreferredAlarmSound();
  const channelId = await ensureDoseChannels(soundKey);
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
      soundKey,
    },
    android: {
      channelId,
      importance: AndroidImportance.HIGH,
      category: AndroidCategory.ALARM,
      sound: soundKey,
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
