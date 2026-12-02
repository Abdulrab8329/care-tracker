import { NativeModules, Platform } from 'react-native';

const { RingtonePickerModule } = NativeModules;

export interface PickedRingtone {
  uri: string;
  title: string;
}

export async function pickAlarmRingtone(): Promise<PickedRingtone | null> {
  if (Platform.OS !== 'android' || !RingtonePickerModule?.pickAlarmRingtone) {
    return null;
  }
  return RingtonePickerModule.pickAlarmRingtone();
}
