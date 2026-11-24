/**
 * Token Storage Service
 * Manages Access & Refresh tokens in memory and notifies subscribers.
 */

interface AuthTokens {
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
    listeners.forEach((listener) => listener(tokens));
  },

  clearTokens(): void {
    tokens = { accessToken: null, refreshToken: null };
    listeners.forEach((listener) => listener(tokens));
  },

  subscribe(listener: AuthListener): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
