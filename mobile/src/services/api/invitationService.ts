import { apiClient } from './apiClient';
import { TokenStorage } from './tokenStorage';
import { UserProfile } from './authService';

export interface InvitationValidationResult {
  valid: boolean;
  patient: {
    id: string;
    name: string;
    colour: string;
  };
  inviterName: string;
  relation: string;
  requiresPhoneMatch: boolean;
  targetPhone: string | null;
}

export interface RegisterWithInviteResult {
  user: UserProfile & { isPhoneVerified: boolean; phoneVerifiedAt: string | null };
  tokens: {
    accessToken: string;
    refreshToken: string;
    expiresIn: number;
  };
  patient: {
    id: string;
    name: string;
    colour: string;
    userRelation: string;
  };
}

export interface CreatedInvitation {
  invitationId: string;
  code: string;
  relation: string;
  expiresAt: string;
  invitedPhone: string | null;
  invitedEmail?: string | null;
  patient: {
    id: string;
    name: string;
    colour: string;
  };
}

export interface PendingInviteForMe {
  inviteId: string;
  patientId: string;
  patientName: string;
  patientColour: string;
  inviterName: string;
  relation: string;
  expiresAt: string;
}

export const InvitationService = {
  /**
   * Pre-flight public validation of an invitation code
   */
  async validate(code: string): Promise<InvitationValidationResult> {
    const response = await apiClient.post('/invitations/validate', { code: code.trim() });
    return response.data?.data;
  },

  /**
   * Register a new user using an invitation code without SMS OTP
   */
  async registerWithInvite(
    code: string,
    name: string,
    phoneE164: string,
    deviceId?: string
  ): Promise<RegisterWithInviteResult> {
    const response = await apiClient.post('/auth/register-with-invite', {
      code: code.trim(),
      name: name.trim(),
      phoneE164: phoneE164.trim(),
      deviceId,
    });

    const data: RegisterWithInviteResult = response.data?.data;
    if (data?.tokens) {
      TokenStorage.setTokens(data.tokens.accessToken, data.tokens.refreshToken);
    }
    return data;
  },

  /**
   * Existing authenticated user connects to a patient profile using an invitation code
   */
  async acceptInvitationByCode(code: string): Promise<{ message: string; patient: any }> {
    const response = await apiClient.post('/invites/accept', { code: code.trim() });
    return response.data?.data;
  },

  async acceptInvitationById(inviteId: string): Promise<{ message: string; patient: any }> {
    const response = await apiClient.post('/invites/accept', { inviteId });
    return response.data?.data;
  },

  async getPendingForMe(): Promise<PendingInviteForMe[]> {
    const response = await apiClient.get('/invites/pending');
    return response.data?.data || [];
  },

  /**
   * Caretaker generates a new invitation code (optionally bound to a Gmail address)
   */
  async createInvitation(
    patientId: string,
    relation: string = 'OTHER',
    invitedEmail?: string
  ): Promise<CreatedInvitation> {
    const payload: { relation: string; invitedEmail?: string } = { relation };
    if (invitedEmail?.trim()) {
      payload.invitedEmail = invitedEmail.trim().toLowerCase();
    }

    const response = await apiClient.post(`/patients/${patientId}/invitations`, payload);
    return response.data?.data;
  },

  /**
   * List pending non-expired invitations for a patient
   */
  async getPendingInvitations(patientId: string): Promise<any[]> {
    const response = await apiClient.get(`/patients/${patientId}/invitations`);
    return response.data?.data || [];
  },

  /**
   * Revoke an unused invitation code
   */
  async revokeInvitation(patientId: string, invitationId: string): Promise<boolean> {
    await apiClient.delete(`/patients/${patientId}/invitations/${invitationId}`);
    return true;
  },
};
