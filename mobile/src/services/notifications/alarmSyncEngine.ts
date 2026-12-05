import { Patient } from '../../types/patient';
import { DoseEvent } from '../../types/dose';
import {
  NativeAlarmService,
  AlarmItem,
  generateDeterministicNotificationId,
} from './nativeAlarmService';
import {
  cancelAllAlarmsForPatient,
  cancelAllScheduledDoseTriggers,
  cancelPatientDoseAlarms,
  ensureDoseChannels,
  schedulePatientDoseAlarms,
} from './notifeeAlarmService';
import { groupDosesByTime } from '../../utils/doseGrouping';
import { PersistentStorage } from '../storage/persistentStorage';

const OFFLINE_ALARMS_KEY = 'offline_scheduled_alarms_v1';

export interface AlarmSyncResult {
  totalScheduled: number;
  patientsSynced: string[];
  alarms: AlarmItem[];
  exactAlarmMissing?: boolean;
}

export const AlarmSyncEngine = {
  /**
   * Syncs today's pending/due doses via native AlarmManager.setAlarmClock
   * (with Notifee triggers cleared to prevent duplicates) for all eligible patients.
   */
  async syncTodayAlarmsToNative(
    patients: Patient[],
    todayDoses: DoseEvent[],
    currentUserId?: string | null
  ): Promise<AlarmSyncResult> {
    if (patients.length === 0 || todayDoses.length === 0) {
      const cachedRaw = await PersistentStorage.getItem(OFFLINE_ALARMS_KEY).catch(() => null);
      const cached: AlarmItem[] = cachedRaw ? JSON.parse(cachedRaw) : [];
      return {
        totalScheduled: cached.length,
        patientsSynced: [],
        alarms: cached,
      };
    }

    await ensureDoseChannels();

    const exactAlarmGranted = NativeAlarmService.isNativeModuleAvailable()
      ? await NativeAlarmService.checkExactAlarmPermission().catch(() => false)
      : false;

    const isPatientAlarmEnabled = (p: Patient) => {
      if (p.alarmsEnabledOnThisDevice === true) return true;
      if (currentUserId && p.userId === currentUserId && p.alarmsEnabledOnThisDevice !== false) {
        return true;
      }
      return false;
    };

    const disabledPatients = patients.filter((p) => !isPatientAlarmEnabled(p));
    await Promise.all(disabledPatients.map((p) => cancelAllAlarmsForPatient(p.id)));

    const existingNativeAlarms = await NativeAlarmService.getScheduledAlarms().catch(() => []);
    for (const existing of existingNativeAlarms) {
      if (disabledPatients.some((p) => p.id === existing.patientId) && existing.notificationId != null) {
        await NativeAlarmService.cancelAlarm(existing.id, existing.notificationId).catch(() => {});
      }
    }

    const eligiblePatients = patients.filter(isPatientAlarmEnabled);
    const scheduledAlarms: AlarmItem[] = [];
    const now = Date.now();

    for (const patient of eligiblePatients) {
      const actedGroups = groupDosesByTime(
        todayDoses.filter(
          (d) =>
            d.patientId === patient.id &&
            d.status !== 'due' &&
            d.status !== 'upcoming'
        )
      );
      for (const acted of actedGroups) {
        const actedId = `alarm_${patient.id}_${acted.scheduledTime.replace(/[^a-zA-Z0-9]/g, '')}`;
        const notifId = generateDeterministicNotificationId(patient.id, acted.scheduledTime);
        await NativeAlarmService.cancelAlarm(actedId, notifId).catch(() => {});
      }

      const patientDoses = todayDoses.filter(
        (d) =>
          d.patientId === patient.id &&
          (d.status === 'due' || d.status === 'upcoming')
      );

      const groups = groupDosesByTime(patientDoses);

      for (const group of groups) {
        const scheduledTimeMs = new Date(group.scheduledAt).getTime();

        if (scheduledTimeMs < now - 15 * 60 * 1000) {
          continue;
        }

        const medSummary = group.doses
          .map((d) => `${d.medicineName} (${d.doseQuantity || d.strengthText})`)
          .join(', ');

        const foodInstructions = Array.from(
          new Set(
            group.doses
              .filter((d) => d.foodInstruction && d.foodInstruction !== 'none')
              .map((d) => `${d.foodInstruction.toUpperCase()} FOOD`)
          )
        ).join(', ');

        const body = foodInstructions
          ? `Take ${medSummary} — ${foodInstructions}`
          : `Take ${medSummary}`;

        const alarmKey = `${patient.id}_${group.scheduledTime.replace(/[^a-zA-Z0-9]/g, '')}`;
        const notificationId = generateDeterministicNotificationId(
          patient.id,
          group.scheduledTime
        );

        const alarmItem: AlarmItem = {
          id: `alarm_${alarmKey}`,
          notificationId,
          patientId: patient.id,
          patientName: patient.name,
          patientColor: patient.colour || '#2563EB',
          title: `${patient.name} — Medicine Reminder`,
          body,
          timestampMs: scheduledTimeMs,
          medicinesJson: JSON.stringify(
            group.doses.map((d) => ({
              id: d.id,
              name: d.medicineName,
              dose: d.doseQuantity || d.strengthText,
              food: d.foodInstruction,
            }))
          ),
        };

        try {
          const nativeOk =
            exactAlarmGranted && (await NativeAlarmService.scheduleAlarm(alarmItem));
          if (nativeOk) {
            await cancelPatientDoseAlarms(alarmItem.id);
          } else {
            await schedulePatientDoseAlarms({
              alarmId: alarmItem.id,
              patientId: alarmItem.patientId,
              patientName: alarmItem.patientName,
              patientColor: alarmItem.patientColor,
              title: alarmItem.title,
              body: alarmItem.body,
              preReminderBody: body,
              timestampMs: scheduledTimeMs,
              doseIds: group.doses.map((d) => d.id),
            });
          }
          scheduledAlarms.push(alarmItem);
        } catch (e) {
          console.warn('Failed to schedule alarm item:', e);
        }
      }
    }

    if (exactAlarmGranted && scheduledAlarms.length > 0) {
      await cancelAllScheduledDoseTriggers();
    }

    await PersistentStorage.setItem(OFFLINE_ALARMS_KEY, JSON.stringify(scheduledAlarms)).catch(() => {});

    return {
      totalScheduled: scheduledAlarms.length,
      patientsSynced: eligiblePatients.map((p) => p.name),
      alarms: scheduledAlarms,
      exactAlarmMissing: !exactAlarmGranted,
    };
  },
};
