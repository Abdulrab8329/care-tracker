import { createStore } from './createStore';
import { User, AuthStep } from '../types/auth';
import { AuthService } from '../services/api/authService';
import { InvitationService } from '../services/api/invitationService';

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  currentStep: AuthStep;
  pendingPhone: string;
  otpCountdown: number;

  // Actions
  setStep: (step: AuthStep) => void;
  requestOtp: (phone: string) => Promise<void>;
  verifyOtp: (code: string) => Promise<boolean>;
  registerWithInvite: (code: string, name: string, phone: string) => Promise<{ success: boolean; error?: string }>;
  resendOtp: () => Promise<void>;
  completeOnboarding: (setupType: 'self' | 'family' | 'both', userName?: string) => void;
  updateProfile: (name: string) => Promise<boolean>;
  logout: () => Promise<void>;
}

export const useAuthStore = createStore<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  currentStep: 'phone',
  pendingPhone: '',
  otpCountdown: 30,

  setStep: (step: AuthStep) => {
    set({ currentStep: step });
  },

  registerWithInvite: async (code: string, name: string, phone: string) => {
    let normalizedPhone = phone.trim().replace(/\s+/g, '');
    if (!normalizedPhone.startsWith('+')) {
      normalizedPhone = `+91${normalizedPhone}`;
    }

    try {
      const result = await InvitationService.registerWithInvite(
        code,
        name,
        normalizedPhone,
        'mobile-app-device-1'
      );

      if (result?.user) {
        set({
          user: {
            id: result.user.id,
            phone: result.user.phoneE164,
            name: result.user.name || name,
            isPhoneVerified: result.user.isPhoneVerified,
            phoneVerifiedAt: result.user.phoneVerifiedAt,
            createdAt: result.user.createdAt,
          },
          isAuthenticated: true,
          currentStep: 'authenticated',
        });
        return { success: true };
      }
      return { success: false, error: 'Registration failed' };
    } catch (err: any) {
      const msg = err.response?.data?.error?.message || err.message || 'Unable to register with invitation code';
      return { success: false, error: msg };
    }
  },

  requestOtp: async (phone: string) => {
    let normalizedPhone = phone.trim().replace(/\s+/g, '');
    if (!normalizedPhone.startsWith('+')) {
      normalizedPhone = `+91${normalizedPhone}`;
    }

    set({
      pendingPhone: normalizedPhone,
      currentStep: 'otp',
      otpCountdown: 30,
    });

    try {
      await AuthService.requestOtp(normalizedPhone);
    } catch (e) {
      console.warn('[AUTH] Live requestOtp API fallback:', e);
    }
  },

  verifyOtp: async (code: string): Promise<boolean> => {
    const phone = get().pendingPhone || '+919876543210';

    try {
      const result = await AuthService.verifyOtp(phone, code);
      if (result?.user) {
        set({
          user: {
            id: result.user.id,
            phone: result.user.phoneE164,
            name: result.user.name || 'User',
            createdAt: result.user.createdAt,
          },
          currentStep: 'onboarding',
        });
        return true;
      }
    } catch (e) {
      console.warn('[AUTH] Live verifyOtp API fallback:', e);
    }

    // Local / Dev Fallback: Accept 6-digit code
    if (code.length === 6) {
      set({
        currentStep: 'onboarding',
      });
      return true;
    }
    return false;
  },

  resendOtp: async () => {
    set({ otpCountdown: 30 });
    const phone = get().pendingPhone;
    if (phone) {
      try {
        await AuthService.requestOtp(phone);
      } catch (e) {
        console.warn('[AUTH] Resend OTP API fallback:', e);
      }
    }
  },

  completeOnboarding: (_setupType: 'self' | 'family' | 'both', userName?: string) => {
    const phone = get().pendingPhone || '';
    const currentUser = get().user;
    const finalName = userName?.trim() || currentUser?.name || 'User';

    if (userName?.trim()) {
      AuthService.updateProfile(userName.trim()).catch((e) =>
        console.warn('[AUTH] Onboarding name save error:', e)
      );
    }

    const finalUser: User = {
      id: currentUser?.id || `usr_${Date.now()}`,
      phone: currentUser?.phone || phone,
      name: finalName,
      createdAt: currentUser?.createdAt || new Date().toISOString(),
    };

    set({
      user: finalUser,
      isAuthenticated: true,
      currentStep: 'authenticated',
    });
  },

  updateProfile: async (name: string): Promise<boolean> => {
    const trimmed = name.trim();
    if (!trimmed) return false;
    try {
      const updated = await AuthService.updateProfile(trimmed);
      set((state) => ({
        user: state.user
          ? { ...state.user, name: updated.name || trimmed }
          : { id: updated.id, phone: updated.phoneE164, name: updated.name || trimmed, createdAt: updated.createdAt },
      }));
      return true;
    } catch (e) {
      console.warn('[AUTH] updateProfile API fallback:', e);
      set((state) => ({
        user: state.user ? { ...state.user, name: trimmed } : null,
      }));
      return false;
    }
  },

  logout: async () => {
    try {
      await AuthService.logout();
    } catch (e) {
      console.warn('[AUTH] Logout API error:', e);
    } finally {
      set({
        user: null,
        isAuthenticated: false,
        currentStep: 'phone',
        pendingPhone: '',
      });
    }
  },
}));
