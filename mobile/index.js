/**
 * @format
 */

import { AppRegistry } from 'react-native';
import { getMessaging, setBackgroundMessageHandler } from '@react-native-firebase/messaging';
import notifee from '@notifee/react-native';
import App from './App';
import { name as appName } from './app.json';
import { displayRemoteNotification } from './src/services/notifications/fcmService';
import { handleNotifeeActionEvent } from './src/services/notifications/alarmActionHandler';

// Handle Notifee lock-screen Take / Skip / Snooze actions when app is in background or killed
notifee.onBackgroundEvent(async (event) => {
  await handleNotifeeActionEvent(event);
});

// Handle FCM messages when the caretaker app is in background or killed
setBackgroundMessageHandler(getMessaging(), async (remoteMessage) => {
  if (!remoteMessage.notification && remoteMessage.data) {
    await displayRemoteNotification(remoteMessage);
  }
});

AppRegistry.registerComponent(appName, () => App);
