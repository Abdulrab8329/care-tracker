import axios, { AxiosError, AxiosRequestConfig, AxiosResponse } from 'axios';
import { Platform } from 'react-native';
import { TokenStorage } from './tokenStorage';

// Production Cloud Backend (Vercel + Neon)
export const DEFAULT_BASE_URL = 'https://care-tracker-ruddy.vercel.app/v1';
export const API_HOST = DEFAULT_BASE_URL.replace(/\/v1\/?$/, '');
// Local development fallback:
// export const DEFAULT_BASE_URL = 'http://10.205.129.178:3000/v1';
 
export class ApiError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: any
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const apiClient = axios.create({
  baseURL: DEFAULT_BASE_URL,
  timeout: 30000, // 30 seconds for real-world mobile cellular networks
  headers: {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  },
});

// Request Interceptor: Attach Bearer Access Token
apiClient.interceptors.request.use(
  (config) => {
    const token = TokenStorage.getAccessToken();
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response Interceptor: 401 Handling & Token Refresh Queue
let isRefreshing = false;
let failedQueue: Array<{
  resolve: (value?: any) => void;
  reject: (reason?: any) => void;
  config: AxiosRequestConfig;
}> = [];

const processQueue = (error: Error | null, token: string | null = null) => {
  failedQueue.forEach((promise) => {
    if (error) {
      promise.reject(error);
    } else if (token && promise.config.headers) {
      promise.config.headers.Authorization = `Bearer ${token}`;
      promise.resolve(apiClient(promise.config));
    }
  });
  failedQueue = [];
};

apiClient.interceptors.response.use(
  (response: AxiosResponse) => response,
  async (error: AxiosError<any>) => {
    const originalRequest = error.config as AxiosRequestConfig & { _retry?: boolean };

    // 1. Handle 401 Unauthorized (Token Expiration)
    if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
      // Don't intercept refresh or login attempts to prevent infinite loops
      const url = originalRequest.url || '';
      if (url.includes('/auth/refresh') || url.includes('/auth/verify-otp') || url.includes('/auth/request-otp')) {
        return Promise.reject(normalizeError(error));
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject, config: originalRequest });
        });
      }

      originalRequest._retry = true;
      isRefreshing = true;

      const refreshToken = TokenStorage.getRefreshToken();
      if (!refreshToken) {
        isRefreshing = false;
        TokenStorage.clearTokens();
        return Promise.reject(
          new ApiError(401, 'UNAUTHORIZED', 'Session expired. Please log in again.')
        );
      }

      try {
        const refreshResponse = await axios.post(`${apiClient.defaults.baseURL}/auth/refresh`, {
          refreshToken,
        });

        const newTokens = refreshResponse.data?.data;
        if (!newTokens?.accessToken || !newTokens?.refreshToken) {
          throw new Error('Invalid token refresh response');
        }

        TokenStorage.setTokens(newTokens.accessToken, newTokens.refreshToken);
        processQueue(null, newTokens.accessToken);

        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${newTokens.accessToken}`;
        }
        return apiClient(originalRequest);
      } catch (refreshErr: any) {
        processQueue(refreshErr, null);
        TokenStorage.clearTokens();
        return Promise.reject(
          new ApiError(401, 'SESSION_REVOKED', 'Session expired or revoked. Please log in again.')
        );
      } finally {
        isRefreshing = false;
      }
    }

    // 2. Normalize and bubble up API errors
    return Promise.reject(normalizeError(error));
  }
);

/**
 * Standardizes Axios and network errors into a typed ApiError
 */
export function normalizeError(error: AxiosError<any>): ApiError {
  if (error.response) {
    const data = error.response.data?.error || error.response.data || {};
    return new ApiError(
      error.response.status,
      data.code || (error.response.status >= 500 ? 'SERVER_ERROR' : 'BAD_REQUEST'),
      data.message || error.message || 'An unexpected server error occurred',
      data.details
    );
  }

  if (error.code === 'ECONNABORTED' || error.message?.toLowerCase().includes('timeout')) {
    return new ApiError(
      0,
      'TIMEOUT_ERROR',
      'Connection timed out. Please check your signal and tap to try again.'
    );
  }

  if (error.request) {
    return new ApiError(
      0,
      'NETWORK_ERROR',
      'Unable to connect to the CareTracker server. Please check your internet connection.'
    );
  }

  return new ApiError(500, 'CLIENT_ERROR', error.message || 'Unknown request error');
}
