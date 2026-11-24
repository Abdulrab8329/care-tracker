export interface User {
  id: string;
  phone: string;
  name?: string;
  isPhoneVerified?: boolean;
  phoneVerifiedAt?: string | null;
  createdAt: string;
}

export type AuthStep = 'phone' | 'otp' | 'invite' | 'onboarding' | 'authenticated';
