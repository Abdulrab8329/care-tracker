export interface User {
  id: string;
  email?: string | null;
  authProvider?: 'GOOGLE' | 'PHONE_OTP';
  avatarUrl?: string | null;
  phone?: string | null;
  name?: string;
  isPhoneVerified?: boolean;
  phoneVerifiedAt?: string | null;
  createdAt: string;
}

export type AuthStep = 'phone' | 'otp' | 'invite' | 'onboarding' | 'authenticated';
