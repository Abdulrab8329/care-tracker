/**
 * @format
 */

import { AppRegistry, NativeEventEmitter, NativeModules, Platform } from 'react-native';
import { getMessaging, setBackgroundMessageHandler } from '@react-native-firebase/messaging';
import notifee from '@notifee/react-native';
import App from './App';
import { name as appName } from './app.json';
import {
  displayRemoteNotification,
  syncAlarmsFromServerInBackground,
} from './src/services/notifications/fcmService';
import {
  flushDoseActionQueue,
  handleNotifeeActionEvent,
} from './src/services/notifications/alarmActionHandler';
import { resyncTriggerChannelsForRingerMode } from './src/services/notifications/notifeeAlarmService';

if (Platform.OS === 'android' && NativeModules.AlarmBridgeModule) {
  const alarmEmitter = new NativeEventEmitter(NativeModules.AlarmBridgeModule);
  alarmEmitter.addListener('onNetworkReconnected', () => {
    flushDoseActionQueue().catch(() => {});
  });
  alarmEmitter.addListener('onRingerModeChanged', () => {
    resyncTriggerChannelsForRingerMode().catch(() => {});
  });
  alarmEmitter.addListener('onNativeDoseAction', () => {
    flushDoseActionQueue().catch(() => {});
  });
}

AppRegistry.registerHeadlessTask('OfflineDoseSyncTask', () => async () => {
  await flushDoseActionQueue().catch(() => {});
  await syncAlarmsFromServerInBackground().catch(() => {});
});

// Handle Notifee lock-screen Take / Skip / Snooze actions when app is in background or killed
notifee.onBackgroundEvent(async (event) => {
  await handleNotifeeActionEvent(event);
});

// Handle FCM messages when the app is in background or killed
setBackgroundMessageHandler(getMessaging(), async (remoteMessage) => {
  if (remoteMessage.data?.type === 'SYNC_ALARMS') {
    await syncAlarmsFromServerInBackground();
    return;
  }
  if (!remoteMessage.notification && remoteMessage.data) {
    await displayRemoteNotification(remoteMessage);
  }
});

AppRegistry.registerComponent(appName, () => App);
