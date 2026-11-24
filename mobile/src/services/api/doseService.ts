import { DoseEvent, DoseStatus } from '../../types/dose';
import { apiClient } from './apiClient';

function formatLocalTime(isoString: string): string {
  try {
    const d = new Date(isoString);
    let hours = d.getHours();
    const minutes = d.getMinutes();
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12;
    hours = hours ? hours : 12; // 0 becomes 12
    const minStr = minutes < 10 ? `0${minutes}` : `${minutes}`;
    return `${hours < 10 ? `0${hours}` : hours}:${minStr} ${ampm}`;
  } catch {
    return '08:00 AM';
  }
}

function mapBackendDoseToFrontend(d: any): DoseEvent {
  const scheduledAtStr = typeof d.scheduledAt === 'string' ? d.scheduledAt : new Date(d.scheduledAt).toISOString();

  return {
    id: d.id,
    patientId: d.patientId,
    medicineId: d.medicineId,
    scheduleId: d.scheduleId,
    timingId: `tm_${d.scheduleId}`,
    medicineName: d.medicineNameSnapshot || 'Medicine',
    medicineType: d.medicineType?.toLowerCase() || 'tablet',
    strengthText: d.medicineStrengthSnapshot || '',
    doseQuantity: d.doseSnapshot || '1 dose',
    foodInstruction: d.foodSnapshot ? d.foodSnapshot.toLowerCase() : 'none',
    scheduledTime: formatLocalTime(scheduledAtStr),
    scheduledAt: scheduledAtStr,
    status: d.status.toLowerCase() as DoseStatus,
    isLate: d.isLate,
    snoozedUntil: d.snoozedUntil ? (typeof d.snoozedUntil === 'string' ? d.snoozedUntil : new Date(d.snoozedUntil).toISOString()) : undefined,
    note: d.note || undefined,
    actedAt: d.actedAt ? (typeof d.actedAt === 'string' ? d.actedAt : new Date(d.actedAt).toISOString()) : undefined,
    markedByNameSnapshot: d.markedByNameSnapshot || undefined,
    imageUrl: d.imageUrl || undefined,
  };
}

export const DoseService = {
  /**
   * Fetch today's dose events for a patient.
   */
  async getTodayDoses(patientId: string, date?: string): Promise<DoseEvent[]> {
    const response = await apiClient.get(`/patients/${patientId}/doses/today`, {
      params: date ? { date } : {},
    });
    const backendDoses: any[] = response.data?.data?.doses || [];
    return backendDoses.map(mapBackendDoseToFrontend);
  },

  /**
   * Fetch paginated dose event history.
   */
  async getDoseHistory(
    patientId: string,
    params?: { startDate?: string; endDate?: string; medicineId?: string; limit?: number; offset?: number }
  ): Promise<{ total: number; doses: DoseEvent[] }> {
    const response = await apiClient.get(`/patients/${patientId}/doses/history`, {
      params,
    });
    const data = response.data?.data;
    return {
      total: data?.total || 0,
      doses: (data?.items || []).map(mapBackendDoseToFrontend),
    };
  },

  /**
   * Mark a dose as TAKEN.
   */
  async takeDose(doseId: string, note?: string): Promise<DoseEvent> {
    const response = await apiClient.post(`/doses/${doseId}/take`, { note });
    return mapBackendDoseToFrontend(response.data?.data);
  },

  /**
   * Mark a dose as SKIPPED.
   */
  async skipDose(doseId: string, note?: string): Promise<DoseEvent> {
    const response = await apiClient.post(`/doses/${doseId}/skip`, { note });
    return mapBackendDoseToFrontend(response.data?.data);
  },

  /**
   * Snooze a dose by N minutes (preserves existing status).
   */
  async snoozeDose(doseId: string, snoozeMinutes: number = 15): Promise<DoseEvent> {
    const response = await apiClient.post(`/doses/${doseId}/snooze`, { snoozeMinutes });
    return mapBackendDoseToFrontend(response.data?.data);
  },

  /**
   * Bulk confirm multiple doses (e.g. all Morning pills).
   */
  async bulkConfirmDoses(
    patientId: string,
    doseIds: string[],
    action: 'TAKEN' | 'SKIPPED',
    note?: string
  ): Promise<{ updatedCount: number; action: string }> {
    const response = await apiClient.post(`/patients/${patientId}/doses/bulk-confirm`, {
      doseIds,
      action,
      note,
    });
    return response.data?.data;
  },

  /**
   * Fetch adherence statistics over a time window.
   */
  async getAdherenceStats(patientId: string, windowDays: number = 7) {
    const response = await apiClient.get(`/patients/${patientId}/doses/adherence`, {
      params: { windowDays },
    });
    return response.data?.data;
  },
};
