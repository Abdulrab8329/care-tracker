import { PermissionsAndroid, Platform } from 'react-native';
import {
  AuthorizationStatus,
  getMessaging,
  getToken,
  onMessage,
  onTokenRefresh,
  requestPermission,
} from '@react-native-firebase/messaging';
import notifee, { AndroidImportance } from '@notifee/react-native';
import { AuthService } from '../api/authService';
import { getDefaultNotificationSound } from './ringtonePickerService';

export type FcmRemoteMessage = Parameters<Parameters<typeof onMessage>[1]>[0];

export const CARETAKER_ALERTS_CHANNEL_ID = 'caretaker_alerts_v2';

export async function ensureCaretakerAlertChannel(): Promise<string> {
  if (Platform.OS !== 'android') return 'default';
  const notifSound = (await getDefaultNotificationSound()).uri || 'default';
  await notifee.createChannel({
    id: CARETAKER_ALERTS_CHANNEL_ID,
    name: 'Caretaker Alerts',
    importance: AndroidImportance.HIGH,
    sound: notifSound,
    vibration: true,
  });
  return notifSound;
}

export async function requestFcmPermission(): Promise<boolean> {
  try {
    if (Platform.OS === 'android' && Number(Platform.Version) >= 33) {
      const result = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS
      );
      if (result !== PermissionsAndroid.RESULTS.GRANTED) {
        return false;
      }
    }

    const messagingInstance = getMessaging();
    const authStatus = await requestPermission(messagingInstance);
    return (
      authStatus === AuthorizationStatus.AUTHORIZED ||
      authStatus === AuthorizationStatus.PROVISIONAL
    );
  } catch (err) {
    console.warn('[FCM] Permission request failed:', err);
    return false;
  }
}

export async function getFcmTokenSafe(): Promise<string | null> {
  try {
    const token = await getToken(getMessaging());
    return token || null;
  } catch (err) {
    console.warn('[FCM] Failed to get FCM token:', err);
    return null;
  }
}

export async function syncFcmToken(): Promise<string | null> {
  await ensureCaretakerAlertChannel();
  await requestFcmPermission();

  const token = await getFcmTokenSafe();
  if (!token) return null;

  try {
    await AuthService.registerFcmToken(token);
  } catch (err) {
    console.warn('[FCM] Failed to sync FCM token with backend:', err);
  }
  return token;
}

export function subscribeFcmTokenRefresh(): () => void {
  return onTokenRefresh(getMessaging(), (newToken: string) => {
    if (newToken) {
      AuthService.registerFcmToken(newToken).catch((err) =>
        console.warn('[FCM] Failed to sync refreshed FCM token:', err)
      );
    }
  });
}

export async function displayRemoteNotification(remoteMessage: FcmRemoteMessage): Promise<void> {
  const title =
    remoteMessage.notification?.title ||
    (remoteMessage.data?.title as string | undefined) ||
    'MedTracker Alert';
  const body =
    remoteMessage.notification?.body ||
    (remoteMessage.data?.body as string | undefined) ||
    '';

  if (!body && !remoteMessage.notification) {
    return;
  }

  const notifSound = await ensureCaretakerAlertChannel();
  await notifee.displayNotification({
    title,
    body,
    data: remoteMessage.data,
    android: {
      channelId: CARETAKER_ALERTS_CHANNEL_ID,
      importance: AndroidImportance.HIGH,
      sound: notifSound,
      smallIcon: 'ic_notification',
      color: '#2563EB',
      pressAction: { id: 'default' },
    },
  });
}

export function registerFcmForegroundListener(): () => void {
  return onMessage(getMessaging(), async (remoteMessage: FcmRemoteMessage) => {
    try {
      await displayRemoteNotification(remoteMessage);
    } catch (err) {
      console.warn('[FCM] Foreground notification display error:', err);
    }
  });
}
