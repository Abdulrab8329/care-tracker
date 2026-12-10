import {
  NativeModules,
  NativeEventEmitter,
  Platform,
  PermissionsAndroid,
  EmitterSubscription,
} from 'react-native';
import { triggerInstantNotifeeAlarm } from './notifeeAlarmService';
import type { OfflineDoseActionPayload } from '../api/doseService';

const { AlarmBridgeModule } = NativeModules;

if (!AlarmBridgeModule && Platform.OS === 'android') {
  console.warn(
    'AlarmBridgeModule is not linked or unavailable. An APK recompile with "npx react-native run-android --port 8083" is required.'
  );
}

const alarmEventEmitter = AlarmBridgeModule
  ? new NativeEventEmitter(AlarmBridgeModule)
  : null;

export interface AlarmItem {
  id: string;
  notificationId?: number;
  patientId: string;
  patientName: string;
  patientColor: string;
  title: string;
  body: string;
  timestampMs: number;
  medicinesJson?: string;
}

export interface AlarmEventPayload {
  alarmId: string;
  notificationId: number;
  patientId: string;
  patientName?: string;
  timestamp?: number;
  snoozeTimestamp?: number;
}

export type AlarmEventType =
  | 'onAlarmFired'
  | 'onAlarmActionTaken'
  | 'onAlarmActionSkip'
  | 'onAlarmActionSnooze';

/**
 * Deterministic integer notification ID generator from patientId and scheduled time string (YYYYMMDDHHmm).
 * Guarantees that rescheduling the same time slot for the same patient overwrites the notification instead of duplicating.
 */
export function generateDeterministicNotificationId(
  patientId: string,
  scheduledTimeKey: string
): number {
  const combined = `${patientId}_${scheduledTimeKey}`;
  let hash = 0;
  for (let i = 0; i < combined.length; i++) {
    const char = combined.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0; // Convert to 32bit integer
  }
  // Ensure positive integer within safe Android notification ID range
  return Math.abs(hash) % 2147483647;
}

export const NativeAlarmService = {
  /**
   * Check whether the native Kotlin AlarmBridgeModule is compiled into the running APK.
   */
  isNativeModuleAvailable(): boolean {
    return Platform.OS === 'android' && !!AlarmBridgeModule;
  },

  /**
   * Schedule an exact native Android alarm that rings even in Doze / background.
   */
  async scheduleAlarm(alarm: AlarmItem): Promise<boolean> {
    if (!this.isNativeModuleAvailable()) {
      console.error('Cannot schedule: AlarmBridgeModule is not linked in this APK.');
      return false;
    }

    const notificationId =
      alarm.notificationId ??
      generateDeterministicNotificationId(
        alarm.patientId,
        new Date(alarm.timestampMs).toISOString().slice(0, 16)
      );

    return AlarmBridgeModule.scheduleAlarm({
      ...alarm,
      notificationId,
    });
  },

  /**
   * Immediately trigger an instant test alarm via Notifee.
   */
  async triggerInstantAlarm(alarm?: Partial<AlarmItem>): Promise<boolean> {
    await triggerInstantNotifeeAlarm({
      id: alarm?.id ?? `instant_${Date.now()}`,
      patientId: alarm?.patientId ?? 'patient_kamala',
      patientName: alarm?.patientName ?? 'Kamala (Mother)',
      patientColor: alarm?.patientColor ?? '#FF7A59',
      title: alarm?.title ?? 'Kamala (Mother) — Medicine Reminder',
      body: alarm?.body ?? 'Take 1 Metformin 500mg, 1 Amlodipine 5mg (After Food)',
    });
    return true;
  },

  /**
   * Stop currently playing alarm ringtone sound.
   */
  async stopAlarmSound(): Promise<boolean> {
    if (!this.isNativeModuleAvailable()) return false;
    return AlarmBridgeModule.stopAlarmSound();
  },

  /**
   * Cancel an existing alarm by ID and notification ID.
   */
  async cancelAlarm(
    alarmId: string,
    notificationId: number
  ): Promise<boolean> {
    if (!this.isNativeModuleAvailable()) return false;
    return AlarmBridgeModule.cancelAlarm(alarmId, notificationId);
  },

  /**
   * Get all currently scheduled active alarms stored in native storage.
   */
  async getScheduledAlarms(): Promise<AlarmItem[]> {
    if (!this.isNativeModuleAvailable()) return [];
    return AlarmBridgeModule.getScheduledAlarms();
  },

  /**
   * Clear all active alarms.
   */
  async clearAllAlarms(): Promise<boolean> {
    if (!this.isNativeModuleAvailable()) return false;
    return AlarmBridgeModule.clearAllAlarms();
  },

  async setAlarmRingtoneUri(uri?: string | null): Promise<void> {
    if (!this.isNativeModuleAvailable() || !AlarmBridgeModule.setAlarmRingtoneUri) return;
    await AlarmBridgeModule.setAlarmRingtoneUri(uri || null).catch(() => {});
  },

  async drainNativeQueuedActions(): Promise<OfflineDoseActionPayload[]> {
    if (!this.isNativeModuleAvailable() || !AlarmBridgeModule.drainNativeQueuedActions) return [];
    try {
      const items = await AlarmBridgeModule.drainNativeQueuedActions();
      return Array.isArray(items) ? items : [];
    } catch {
      return [];
    }
  },

  async scheduleBackgroundSync(): Promise<void> {
    if (!this.isNativeModuleAvailable() || !AlarmBridgeModule.scheduleBackgroundSync) return;
    await AlarmBridgeModule.scheduleBackgroundSync().catch(() => {});
  },

  /**
   * Open native Android Alarm-style TimePickerDialog and return "HH:mm" or null.
   */
  async openTimePicker(initialTime24h: string = '08:00'): Promise<string | null> {
    if (!this.isNativeModuleAvailable() || !AlarmBridgeModule.openTimePicker) {
      return null;
    }
    const [hStr, mStr] = initialTime24h.split(':');
    const hour = Math.min(23, Math.max(0, parseInt(hStr || '8', 10) || 8));
    const minute = Math.min(59, Math.max(0, parseInt(mStr || '0', 10) || 0));
    const result = await AlarmBridgeModule.openTimePicker(hour, minute);
    if (!result) return null;
    const hh = String(result.hour).padStart(2, '0');
    const mm = String(result.minute).padStart(2, '0');
    return `${hh}:${mm}`;
  },

  /**
   * Query current device ringer/DND mode ('NORMAL' | 'VIBRATE' | 'SILENT').
   */
  async getDeviceRingerMode(): Promise<'NORMAL' | 'VIBRATE' | 'SILENT'> {
    if (!this.isNativeModuleAvailable() || !AlarmBridgeModule.getDeviceRingerMode) {
      return 'NORMAL';
    }
    try {
      const mode = await AlarmBridgeModule.getDeviceRingerMode();
      if (mode === 'SILENT' || mode === 'VIBRATE') return mode;
      return 'NORMAL';
    } catch {
      return 'NORMAL';
    }
  },

  /**
   * Check if POST_NOTIFICATIONS permission is granted (Android 13+).
   */
  async checkNotificationPermission(): Promise<boolean> {
    if (!this.isNativeModuleAvailable()) return false;
    return AlarmBridgeModule.checkNotificationPermission();
  },

  /**
   * Request POST_NOTIFICATIONS runtime permission dialog on Android 13+.
   */
  async requestNotificationPermission(): Promise<boolean> {
    if (Platform.OS !== 'android') return true;

    // For Android 13+ (API 33+)
    if (Platform.Version >= 33) {
      try {
        const result = await PermissionsAndroid.request(
          'android.permission.POST_NOTIFICATIONS' as any,
          {
            title: 'MedTracker Medicine Alarms',
            message:
              'MedTracker requires notification permissions to sound medicine alarms and display action buttons.',
            buttonPositive: 'Allow',
            buttonNegative: 'Deny',
          }
        );
        return result === PermissionsAndroid.RESULTS.GRANTED;
      } catch (e) {
        console.warn('Failed to request POST_NOTIFICATIONS:', e);
        return false;
      }
    }
    return true;
  },

  /**
   * Open app notification settings in Android system settings.
   */
  async openNotificationSettings(): Promise<boolean> {
    if (!this.isNativeModuleAvailable()) return false;
    return AlarmBridgeModule.openNotificationSettings();
  },

  /**
   * Check if SCHEDULE_EXACT_ALARM permission is granted (Android 12+).
   */
  async checkExactAlarmPermission(): Promise<boolean> {
    if (!this.isNativeModuleAvailable()) return false;
    return AlarmBridgeModule.checkExactAlarmPermission();
  },

  /**
   * Open system settings to request exact alarm permission if revoked.
   */
  async requestExactAlarmPermission(): Promise<boolean> {
    if (!this.isNativeModuleAvailable()) return false;
    return AlarmBridgeModule.requestExactAlarmPermission();
  },

  /**
   * Check if battery optimization is disabled for this app.
   */
  async checkBatteryOptimization(): Promise<boolean> {
    if (!this.isNativeModuleAvailable()) return false;
    return AlarmBridgeModule.checkBatteryOptimization();
  },

  /**
   * Request user to disable battery optimization.
   */
  async requestIgnoreBatteryOptimization(): Promise<boolean> {
    if (!this.isNativeModuleAvailable()) return false;
    return AlarmBridgeModule.requestIgnoreBatteryOptimization();
  },

  /**
   * Check if USE_FULL_SCREEN_INTENT permission is granted (Android 14+).
   */
  async checkFullScreenIntentPermission(): Promise<boolean> {
    if (!this.isNativeModuleAvailable() || !AlarmBridgeModule.checkFullScreenIntentPermission) {
      return true;
    }
    return AlarmBridgeModule.checkFullScreenIntentPermission();
  },

  /**
   * Open system settings to request full-screen intent permission (Android 14+).
   */
  async requestFullScreenIntentPermission(): Promise<boolean> {
    if (!this.isNativeModuleAvailable() || !AlarmBridgeModule.requestFullScreenIntentPermission) {
      return false;
    }
    return AlarmBridgeModule.requestFullScreenIntentPermission();
  },

  /**
   * Subscribe to native alarm events (onAlarmFired, onAlarmActionTaken, onAlarmActionSkip, onAlarmActionSnooze).
   */
  addEventListener(
    eventType: AlarmEventType,
    listener: (payload: AlarmEventPayload) => void
  ): EmitterSubscription | null {
    if (!alarmEventEmitter) return null;
    return alarmEventEmitter.addListener(eventType, (data: any) =>
      listener(data as AlarmEventPayload)
    );
  },
};
