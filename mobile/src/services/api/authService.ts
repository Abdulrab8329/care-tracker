import { apiClient } from './apiClient';
import { TokenStorage } from './tokenStorage';

export interface UserProfile {
  id: string;
  email?: string | null;
  authProvider?: 'GOOGLE' | 'PHONE_OTP';
  avatarUrl?: string | null;
  phoneE164?: string | null;
  name: string | null;
  isPhoneVerified?: boolean;
  phoneVerifiedAt?: string | null;
  lastLoginAt?: string | null;
  createdAt: string;
}

export interface AuthVerifyResult {
  user: UserProfile;
  tokens: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
  };
  isNewUser?: boolean;
}

export const AuthService = {
  /**
   * Request OTP verification code for a phone number
   */
  async requestOtp(phoneE164: string): Promise<{ message: string; expiresIn: number; debugOtp?: string }> {
    const response = await apiClient.post('/auth/request-otp', { phoneE164 });
    return response.data?.data;
  },

  /**
   * Verify 6-digit OTP code and establish authenticated session
   */
  async verifyOtp(phoneE164: string, code: string, deviceId?: string): Promise<AuthVerifyResult> {
    const response = await apiClient.post('/auth/verify-otp', {
      phoneE164,
      code,
      deviceId,
    });

    const data: AuthVerifyResult = response.data?.data;
    if (data?.tokens) {
      TokenStorage.setTokens(data.tokens.accessToken, data.tokens.refreshToken);
    }
    return data;
  },

  /**
   * Authenticate with a Google / Firebase ID token
   */
  async loginWithGoogle(
    idToken: string,
    deviceId?: string,
    fcmToken?: string
  ): Promise<AuthVerifyResult> {
    const response = await apiClient.post('/auth/google', {
      idToken,
      deviceId,
      fcmToken,
    });

    const data: AuthVerifyResult = response.data?.data;
    if (data?.tokens) {
      TokenStorage.setTokens(data.tokens.accessToken, data.tokens.refreshToken);
    }
    return data;
  },

  /**
   * Fetch authenticated user profile
   */
  async getMe(): Promise<UserProfile> {
    const response = await apiClient.get('/auth/me');
    return response.data?.data;
  },

  /**
   * Update authenticated user's name and/or optional unverified contact phone
   */
  async updateProfile(
    payload: string | { name?: string; phoneE164?: string | null }
  ): Promise<UserProfile> {
    const body =
      typeof payload === 'string'
        ? { name: payload.trim() }
        : {
            ...(payload.name !== undefined ? { name: payload.name.trim() } : {}),
            ...(payload.phoneE164 !== undefined ? { phoneE164: payload.phoneE164 } : {}),
          };

    const response = await apiClient.patch('/users/me', body);
    return response.data?.data;
  },

  /**
   * Register device FCM token for push notifications
   */
  async registerFcmToken(fcmToken: string): Promise<void> {
    await apiClient.post('/users/fcm-token', { fcmToken });
  },

  /**
   * Remove device FCM token from backend
   */
  async removeFcmToken(fcmToken: string): Promise<void> {
    await apiClient.delete('/users/fcm-token', { data: { fcmToken } });
  },

  /**
   * Log out of current device session
   */
  async logout(fcmToken?: string): Promise<void> {
    const refreshToken = TokenStorage.getRefreshToken();
    try {
      if (refreshToken) {
        await apiClient.post('/auth/logout', { refreshToken, fcmToken });
      } else if (fcmToken) {
        await apiClient.delete('/users/fcm-token', { data: { fcmToken } });
      }
    } finally {
      TokenStorage.clearTokens();
    }
  },

  async deleteAccount(): Promise<void> {
    await apiClient.delete('/users/me');
    TokenStorage.clearTokens();
  },
};
