import { Caretaker, CaretakerInviteFormData, Patient, PatientFormData, PatientRelation } from '../../types/patient';
import { apiClient } from './apiClient';
import { PersistentStorage } from '../storage/persistentStorage';

function mapRelationToBackend(rel: PatientRelation): string {
  switch (rel) {
    case 'self':
      return 'SELF';
    case 'mother':
      return 'MOTHER';
    case 'father':
      return 'FATHER';
    case 'spouse':
      return 'SPOUSE';
    case 'child':
      return 'CHILD';
    default:
      return 'OTHER';
  }
}

function mapRelationToFrontend(rel: string | null): PatientRelation {
  if (!rel) return 'other';
  const lower = rel.toLowerCase();
  if (['self', 'mother', 'father', 'spouse', 'child', 'other'].includes(lower)) {
    return lower as PatientRelation;
  }
  return 'other';
}

export const PatientService = {
  /**
   * Fetch all patient profiles accessible to the authenticated user.
   */
  async getPatients(): Promise<Patient[]> {
    const response = await apiClient.get('/patients');
    const backendPatients: any[] = response.data?.data || [];

    return Promise.all(
      backendPatients.map(async (p) => {
        const relation = mapRelationToFrontend(p.userRelation);
        const override = await PersistentStorage.getItem(`device_alarm_pref_${p.id}`);
        const alarmsEnabledOnThisDevice =
          override !== null
            ? override === 'true'
            : typeof p.alarmsEnabledOnThisDevice === 'boolean'
            ? p.alarmsEnabledOnThisDevice
            : relation === 'self';

        return {
          id: p.id,
          userId: p.userId || p.createdByUserId || undefined,
          name: p.name,
          relation,
          birthYear: p.birthYear || undefined,
          colour: p.colour,
          timezone: p.timezone || 'Asia/Kolkata',
          alarmsEnabledOnThisDevice,
          caretakersCount: p.caretakersCount || 1,
          createdAt: p.createdAt,
        };
      })
    );
  },

  /**
   * Create a new patient profile.
   */
  async createPatient(data: PatientFormData): Promise<Patient> {
    const payload = {
      name: data.name.trim(),
      birthYear: data.birthYear,
      colour: data.colour,
      timezone: 'Asia/Kolkata',
      creatorRelation: mapRelationToBackend(data.relation),
      deviceId: 'mobile-app-device-1',
    };

    const response = await apiClient.post('/patients', payload);
    const p = response.data?.data;

    return {
      id: p.id,
      name: p.name,
      relation: data.relation,
      birthYear: p.birthYear || undefined,
      colour: p.colour,
      timezone: p.timezone,
      alarmsEnabledOnThisDevice: data.alarmsEnabledOnThisDevice,
      caretakersCount: p.caretakersCount || 1,
      createdAt: p.createdAt,
    };
  },

  /**
   * Update an existing patient profile.
   */
  async updatePatient(patientId: string, data: Partial<PatientFormData>): Promise<Partial<Patient>> {
    const payload: any = {};
    if (data.name !== undefined) payload.name = data.name.trim();
    if (data.birthYear !== undefined) payload.birthYear = data.birthYear;
    if (data.colour !== undefined) payload.colour = data.colour;

    const response = await apiClient.put(`/patients/${patientId}`, payload);
    const updated = response.data?.data;

    return {
      name: updated.name,
      birthYear: updated.birthYear || undefined,
      colour: updated.colour,
      timezone: updated.timezone,
    };
  },

  /**
   * Update device-specific alarm ringing setting for this device only.
   */
  async updateDeviceAlarmPreference(patientId: string, enabled: boolean): Promise<boolean> {
    const response = await apiClient.put(`/patients/${patientId}/alarm-settings`, {
      deviceId: 'mobile-app-device-1',
      alarmsEnabled: enabled,
    });
    return response.data?.data?.alarmsEnabled ?? enabled;
  },

  /**
   * Invite a new caretaker via phone number.
   */
  async inviteCaretaker(
    patientId: string,
    data: CaretakerInviteFormData
  ): Promise<Caretaker> {
    let normalizedPhone = data.phone.trim().replace(/\s+/g, '');
    if (!normalizedPhone.startsWith('+')) {
      normalizedPhone = `+91${normalizedPhone}`;
    }

    const response = await apiClient.post(`/patients/${patientId}/caretakers/invite`, {
      invitedPhone: normalizedPhone,
      relation: 'CAREGIVER',
    });

    const c = response.data?.data;
    return {
      id: c.id,
      patientId: c.patientId,
      name: data.name.trim() || c.phone,
      phone: c.phone,
      relation: c.relation,
      status: 'pending',
      invitedAt: c.createdAt,
    };
  },

  /**
   * Fetch caretakers for a patient.
   */
  async getCaretakers(patientId: string): Promise<Caretaker[]> {
    const response = await apiClient.get(`/patients/${patientId}/caretakers`);
    const backendCaretakers: any[] = response.data?.data || [];

    return backendCaretakers.map((c) => ({
      id: c.id,
      patientId: c.patientId,
      name: c.userName || c.phone,
      phone: c.phone,
      relation: c.relation,
      status: c.status.toLowerCase() as 'active' | 'pending',
      invitedAt: c.createdAt,
    }));
  },

  /**
   * Revoke caretaker access or cancel pending invitation.
   */
  async revokeCaretaker(patientId: string, caretakerId: string): Promise<boolean> {
    await apiClient.delete(`/patients/${patientId}/caretakers/${caretakerId}`);
    return true;
  },
};
