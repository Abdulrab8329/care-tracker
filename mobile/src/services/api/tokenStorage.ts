/**
 * Token Storage Service
 * Manages Access & Refresh tokens in memory and persists them natively.
 */

import { PersistentStorage } from '../storage/persistentStorage';

export interface AuthTokens {
  accessToken: string | null;
  refreshToken: string | null;
}

let tokens: AuthTokens = {
  accessToken: null,
  refreshToken: null,
};

type AuthListener = (tokens: AuthTokens) => void;
const listeners: Set<AuthListener> = new Set();

export const TokenStorage = {
  getAccessToken(): string | null {
    return tokens.accessToken;
  },

  getRefreshToken(): string | null {
    return tokens.refreshToken;
  },

  setTokens(accessToken: string, refreshToken: string): void {
    tokens = { accessToken, refreshToken };
    PersistentStorage.setItem('auth_access_token', accessToken).catch(() => {});
    PersistentStorage.setItem('auth_refresh_token', refreshToken).catch(() => {});
    listeners.forEach((listener) => listener(tokens));
  },

  clearTokens(): void {
    tokens = { accessToken: null, refreshToken: null };
    PersistentStorage.removeItem('auth_access_token').catch(() => {});
    PersistentStorage.removeItem('auth_refresh_token').catch(() => {});
    listeners.forEach((listener) => listener(tokens));
  },

  async restoreTokens(): Promise<AuthTokens> {
    const accessToken = await PersistentStorage.getItem('auth_access_token');
    const refreshToken = await PersistentStorage.getItem('auth_refresh_token');
    tokens = { accessToken, refreshToken };
    listeners.forEach((listener) => listener(tokens));
    return tokens;
  },

  subscribe(listener: AuthListener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
