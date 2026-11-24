import { NativeModules, Platform } from 'react-native';

const { AlarmBridgeModule } = NativeModules;

// In-memory fallback if native module is not yet compiled
const memoryFallback = new Map<string, string>();

/**
 * Native Persistent Storage
 * Uses Android SharedPreferences via AlarmBridgeModule.
 * Preserves authentication tokens and user session across app restarts.
 */
export const PersistentStorage = {
  async setItem(key: string, value: string): Promise<void> {
    memoryFallback.set(key, value);
    if (Platform.OS === 'android' && AlarmBridgeModule?.setItem) {
      try {
        await AlarmBridgeModule.setItem(key, value);
      } catch (e) {
        console.warn('[STORAGE] Failed to persist to SharedPreferences:', e);
      }
    }
  },

  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'android' && AlarmBridgeModule?.getItem) {
      try {
        const val = await AlarmBridgeModule.getItem(key);
        if (val !== null && val !== undefined) {
          memoryFallback.set(key, val);
          return val;
        }
      } catch (e) {
        console.warn('[STORAGE] Failed to read from SharedPreferences:', e);
      }
    }
    return memoryFallback.get(key) || null;
  },

  async removeItem(key: string): Promise<void> {
    memoryFallback.delete(key);
    if (Platform.OS === 'android' && AlarmBridgeModule?.removeItem) {
      try {
        await AlarmBridgeModule.removeItem(key);
      } catch (e) {
        console.warn('[STORAGE] Failed to remove from SharedPreferences:', e);
      }
    }
  },
};
