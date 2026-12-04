import { PermissionsAndroid, Platform } from 'react-native';
import notifee, { AndroidImportance } from '@notifee/react-native';
import { DoseEvent } from '../../types/dose';
import { PersistentStorage } from '../storage/persistentStorage';
import { ensureDoseChannels, PRE_REMINDER_CHANNEL_ID } from '../notifications/notifeeAlarmService';

export type SavedPlaceId = 'home' | 'clinic';

export interface SavedPlace {
  id: SavedPlaceId;
  label: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

const SAVED_PLACES_KEY = 'saved_geofence_places_v1';
const GEOFENCE_COOLDOWN_KEY = 'geofence_last_alert_v1';
const COOLDOWN_MS = 60 * 60 * 1000; // 1 hour

export const DEFAULT_RADIUS_METERS: Record<SavedPlaceId, number> = {
  home: 150,
  clinic: 200,
};

export async function requestLocationPermissions(): Promise<{
  fineGranted: boolean;
  backgroundGranted: boolean;
}> {
  if (Platform.OS !== 'android') {
    return { fineGranted: true, backgroundGranted: true };
  }

  try {
    const fine = await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
      {
        title: 'Location Permission for Medicine Reminders',
        message:
          'CareTracker uses your location only on this device to remind you about pending medicines when you arrive Home or at your Clinic.',
        buttonPositive: 'Allow',
        buttonNegative: 'Not Now',
      }
    );

    const fineGranted = fine === PermissionsAndroid.RESULTS.GRANTED;
    if (!fineGranted) {
      return { fineGranted: false, backgroundGranted: false };
    }

    if (Number(Platform.Version) >= 29) {
      const bg = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_BACKGROUND_LOCATION,
        {
          title: 'Background Location for Arrival Alerts',
          message:
            'Allow "All the time" location access so CareTracker can remind you when you arrive Home even when the app is closed.',
          buttonPositive: 'Allow',
          buttonNegative: 'Skip',
        }
      );
      return {
        fineGranted: true,
        backgroundGranted: bg === PermissionsAndroid.RESULTS.GRANTED,
      };
    }

    return { fineGranted: true, backgroundGranted: true };
  } catch (err) {
    console.warn('[GEOFENCE] Location permission request failed:', err);
    return { fineGranted: false, backgroundGranted: false };
  }
}

export async function getSavedPlaces(): Promise<SavedPlace[]> {
  try {
    const raw = await PersistentStorage.getItem(SAVED_PLACES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function savePlace(place: SavedPlace): Promise<SavedPlace[]> {
  const existing = await getSavedPlaces();
  const filtered = existing.filter((p) => p.id !== place.id);
  const updated = [...filtered, place];
  await PersistentStorage.setItem(SAVED_PLACES_KEY, JSON.stringify(updated));
  return updated;
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function checkGeofenceArrivalAndNotify(
  latitude: number,
  longitude: number,
  todayDoses: DoseEvent[],
  bypassCooldown = false
): Promise<SavedPlace | null> {
  const places = await getSavedPlaces();
  if (places.length === 0) return null;

  const pendingDoses = todayDoses.filter(
    (d) => d.status === 'due' || d.status === 'upcoming'
  );
  if (pendingDoses.length === 0) return null;

  for (const place of places) {
    const dist = haversineDistanceMeters(
      latitude,
      longitude,
      place.latitude,
      place.longitude
    );
    if (dist <= place.radiusMeters) {
      if (!bypassCooldown) {
        const lastRaw = await PersistentStorage.getItem(GEOFENCE_COOLDOWN_KEY);
        if (lastRaw) {
          const last = JSON.parse(lastRaw) as { placeId: string; at: number };
          if (last.placeId === place.id && Date.now() - last.at < COOLDOWN_MS) {
            return null;
          }
        }
      }

      await ensureDoseChannels();
      await notifee.displayNotification({
        id: `geofence_${place.id}`,
        title: `📍 Arrived at ${place.label}`,
        body:
          place.id === 'home'
            ? `You've arrived at Home. You have ${pendingDoses.length} pending medicine dose(s) today.`
            : `You've arrived at ${place.label}. Don't forget your prescriptions and ${pendingDoses.length} pending dose(s).`,
        android: {
          channelId: PRE_REMINDER_CHANNEL_ID,
          importance: AndroidImportance.HIGH,
          sound: 'default',
          smallIcon: 'ic_notification',
          color: '#2563EB',
          pressAction: { id: 'default' },
        },
      });

      await PersistentStorage.setItem(
        GEOFENCE_COOLDOWN_KEY,
        JSON.stringify({ placeId: place.id, at: Date.now() })
      );
      return place;
    }
  }

  return null;
}
