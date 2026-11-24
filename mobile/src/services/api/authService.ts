import { apiClient } from './apiClient';
import { TokenStorage } from './tokenStorage';

export interface UserProfile {
  id: string;
  phoneE164: string;
  name: string | null;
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
   * Fetch authenticated user profile
   */
  async getMe(): Promise<UserProfile> {
    const response = await apiClient.get('/auth/me');
    return response.data?.data;
  },

  /**
   * Update authenticated user's name
   */
  async updateProfile(name: string): Promise<UserProfile> {
    const response = await apiClient.patch('/auth/profile', { name: name.trim() });
    return response.data?.data;
  },

  /**
   * Log out of current device session
   */
  async logout(): Promise<void> {
    const refreshToken = TokenStorage.getRefreshToken();
    try {
      if (refreshToken) {
        await apiClient.post('/auth/logout', { refreshToken });
      }
    } finally {
      TokenStorage.clearTokens();
    }
  },
};
