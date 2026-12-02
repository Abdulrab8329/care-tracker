import { NativeModules, Platform } from 'react-native';

const { RingtonePickerModule } = NativeModules;

export interface PickedRingtone {
  uri: string;
  title: string;
}

export async function getDefaultAlarmRingtone(): Promise<PickedRingtone> {
  if (Platform.OS !== 'android' || !RingtonePickerModule?.getDefaultAlarmRingtone) {
    return { uri: 'default', title: 'Default Alarm (System)' };
  }
  const res = await RingtonePickerModule.getDefaultAlarmRingtone();
  return {
    uri: res?.uri || 'default',
    title: res?.title || 'Default Alarm (System)',
  };
}

export async function getDefaultNotificationSound(): Promise<PickedRingtone> {
  if (Platform.OS !== 'android' || !RingtonePickerModule?.getDefaultNotificationSound) {
    return { uri: 'default', title: 'Default Notification' };
  }
  const res = await RingtonePickerModule.getDefaultNotificationSound();
  return {
    uri: res?.uri || 'default',
    title: res?.title || 'Default Notification',
  };
}

export async function pickAlarmRingtone(): Promise<PickedRingtone | null> {
  if (Platform.OS !== 'android' || !RingtonePickerModule?.pickAlarmRingtone) {
    return null;
  }
  return RingtonePickerModule.pickAlarmRingtone();
}
