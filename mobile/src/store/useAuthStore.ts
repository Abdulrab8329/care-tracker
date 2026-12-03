import { createStore } from './createStore';
import { User, AuthStep } from '../types/auth';
import { AuthService } from '../services/api/authService';
import { InvitationService } from '../services/api/invitationService';
import { TokenStorage } from '../services/api/tokenStorage';
import { PersistentStorage } from '../services/storage/persistentStorage';
import { signInWithGoogle, signOutFromGoogle } from '../services/auth/googleAuth';
import { getFcmTokenSafe, syncFcmToken } from '../services/notifications/fcmService';
import notifee from '@notifee/react-native';
import { NativeAlarmService } from '../services/notifications/nativeAlarmService';

interface AuthState {
  user: User | null;
  isAuthenticated: boolean;
  currentStep: AuthStep;
  pendingPhone: string;
  otpCountdown: number;

  // Actions
  initAuth: () => Promise<void>;
  setStep: (step: AuthStep) => void;
  loginWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  loginWithGoogleAndAcceptInvite: (code: string) => Promise<{ success: boolean; error?: string }>;
  requestOtp: (phone: string) => Promise<void>;
  verifyOtp: (code: string) => Promise<boolean>;
  registerWithInvite: (code: string, name: string, phone: string) => Promise<{ success: boolean; error?: string }>;
  resendOtp: () => Promise<void>;
  completeOnboarding: (setupType: 'self' | 'family' | 'both', userName?: string, contactPhone?: string) => void;
  updateProfile: (name: string) => Promise<boolean>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

export const useAuthStore = createStore<AuthState>((set, get) => ({
  user: null,
  isAuthenticated: false,
  currentStep: 'phone',
  pendingPhone: '',
  otpCountdown: 30,

  initAuth: async () => {
    try {
      const tokens = await TokenStorage.restoreTokens();
      const userJson = await PersistentStorage.getItem('auth_user');
      if (tokens.accessToken && userJson) {
        const user: User = JSON.parse(userJson);
        set({
          user,
          isAuthenticated: true,
          currentStep: 'authenticated',
        });
        return;
      }
    } catch (e) {
      console.warn('[AUTH] Error initializing auth from storage:', e);
    }
  },

  setStep: (step: AuthStep) => {
    set({ currentStep: step });
  },

  loginWithGoogle: async () => {
    try {
      const { idToken } = await signInWithGoogle();
      const fcmToken = await getFcmTokenSafe();
      const result = await AuthService.loginWithGoogle(
        idToken,
        'mobile-app-device-1',
        fcmToken ?? undefined
      );

      if (result?.user) {
        const loggedInUser: User = {
          id: result.user.id,
          email: result.user.email,
          authProvider: result.user.authProvider,
          avatarUrl: result.user.avatarUrl,
          phone: result.user.phoneE164,
          name: result.user.name || undefined,
          isPhoneVerified: result.user.isPhoneVerified,
          phoneVerifiedAt: result.user.phoneVerifiedAt,
          createdAt: result.user.createdAt,
        };

        PersistentStorage.setItem('auth_user', JSON.stringify(loggedInUser)).catch(() => {});
        syncFcmToken().catch(() => {});

        const needsOnboarding = Boolean(result.isNewUser || !loggedInUser.phone);
        set({
          user: loggedInUser,
          isAuthenticated: !needsOnboarding,
          currentStep: needsOnboarding ? 'onboarding' : 'authenticated',
        });

        return { success: true };
      }

      return { success: false, error: 'Google login failed. Please try again.' };
    } catch (err: any) {
      if (err?.code === 'SIGN_IN_CANCELLED') {
        return { success: false, error: 'Google Sign-In was cancelled.' };
      }
      const msg =
        err?.response?.data?.error?.message ||
        err?.message ||
        'Unable to sign in with Google right now.';
      return { success: false, error: msg };
    }
  },

  loginWithGoogleAndAcceptInvite: async (code: string) => {
    try {
      const { idToken } = await signInWithGoogle();
      const fcmToken = await getFcmTokenSafe();
      const result = await AuthService.loginWithGoogle(
        idToken,
        'mobile-app-device-1',
        fcmToken ?? undefined
      );

      if (!result?.user) {
        return { success: false, error: 'Google login failed. Please try again.' };
      }

      await InvitationService.acceptInvitationByCode(code);

      const loggedInUser: User = {
        id: result.user.id,
        email: result.user.email,
        authProvider: result.user.authProvider,
        avatarUrl: result.user.avatarUrl,
        phone: result.user.phoneE164,
        name: result.user.name || undefined,
        isPhoneVerified: result.user.isPhoneVerified,
        phoneVerifiedAt: result.user.phoneVerifiedAt,
        createdAt: result.user.createdAt,
      };

      PersistentStorage.setItem('auth_user', JSON.stringify(loggedInUser)).catch(() => {});
      syncFcmToken().catch(() => {});

      set({
        user: loggedInUser,
        isAuthenticated: true,
        currentStep: 'authenticated',
      });

      return { success: true };
    } catch (err: any) {
      if (err?.code === 'SIGN_IN_CANCELLED') {
        return { success: false, error: 'Google Sign-In was cancelled.' };
      }
      const msg =
        err?.response?.data?.error?.message ||
        err?.message ||
        'Unable to join with invitation code.';
      return { success: false, error: msg };
    }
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
        const newUser: User = {
          id: result.user.id,
          phone: result.user.phoneE164,
          name: result.user.name || name,
          isPhoneVerified: result.user.isPhoneVerified,
          phoneVerifiedAt: result.user.phoneVerifiedAt,
          createdAt: result.user.createdAt,
        };

        PersistentStorage.setItem('auth_user', JSON.stringify(newUser)).catch(() => {});

        set({
          user: newUser,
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
        const verifiedUser: User = {
          id: result.user.id,
          phone: result.user.phoneE164,
          name: result.user.name || 'User',
          createdAt: result.user.createdAt,
        };

        PersistentStorage.setItem('auth_user', JSON.stringify(verifiedUser)).catch(() => {});

        set({
          user: verifiedUser,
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

  completeOnboarding: (_setupType: 'self' | 'family' | 'both', userName?: string, contactPhone?: string) => {
    const phone = get().pendingPhone || '';
    const currentUser = get().user;
    const finalName = userName?.trim() || currentUser?.name || 'User';

    let normalizedContactPhone: string | undefined;
    if (contactPhone?.trim()) {
      const digits = contactPhone.trim().replace(/\s+/g, '');
      normalizedContactPhone = digits.startsWith('+') ? digits : `+91${digits}`;
    }

    if (userName?.trim() || normalizedContactPhone) {
      AuthService.updateProfile({
        ...(userName?.trim() ? { name: userName.trim() } : {}),
        ...(normalizedContactPhone ? { phoneE164: normalizedContactPhone } : {}),
      }).catch((e) => console.warn('[AUTH] Onboarding profile save error:', e));
    }

    const finalUser: User = {
      id: currentUser?.id || `usr_${Date.now()}`,
      email: currentUser?.email,
      authProvider: currentUser?.authProvider,
      avatarUrl: currentUser?.avatarUrl,
      phone: normalizedContactPhone || currentUser?.phone || phone || null,
      name: finalName,
      createdAt: currentUser?.createdAt || new Date().toISOString(),
    };

    PersistentStorage.setItem('auth_user', JSON.stringify(finalUser)).catch(() => {});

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
      const updatedUser: User = {
        id: updated.id,
        phone: updated.phoneE164,
        name: updated.name || trimmed,
        createdAt: updated.createdAt,
      };

      PersistentStorage.setItem('auth_user', JSON.stringify(updatedUser)).catch(() => {});

      set({ user: updatedUser });
      return true;
    } catch (e) {
      console.warn('[AUTH] updateProfile API fallback:', e);
      set((state) => {
        if (!state.user) return { user: null };
        const u = { ...state.user, name: trimmed };
        PersistentStorage.setItem('auth_user', JSON.stringify(u)).catch(() => {});
        return { user: u };
      });
      return false;
    }
  },

  logout: async () => {
    try {
      const fcmToken = await getFcmTokenSafe();
      await AuthService.logout(fcmToken ?? undefined);
      await signOutFromGoogle();
    } catch (e) {
      console.warn('[AUTH] Logout API error:', e);
    } finally {
      TokenStorage.clearTokens();
      PersistentStorage.removeItem('auth_user').catch(() => {});
      set({
        user: null,
        isAuthenticated: false,
        currentStep: 'phone',
        pendingPhone: '',
      });
    }
  },

  deleteAccount: async () => {
    await AuthService.deleteAccount();
    await signOutFromGoogle().catch(() => {});
    await NativeAlarmService.clearAllAlarms().catch(() => {});
    await notifee.cancelAllNotifications().catch(() => {});
    TokenStorage.clearTokens();
    PersistentStorage.removeItem('auth_user').catch(() => {});
    set({
      user: null,
      isAuthenticated: false,
      currentStep: 'phone',
      pendingPhone: '',
    });
  },
}));
