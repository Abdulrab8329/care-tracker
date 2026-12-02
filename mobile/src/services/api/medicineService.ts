import { FoodInstruction, Medicine, MedicineFormData, MedicineType, RecurrenceType, Schedule } from '../../types/medicine';
import { apiClient } from './apiClient'; 

function mapRecurrenceToBackend(r: RecurrenceType): string {
  switch (r) {
    case 'daily':
      return 'DAILY';
    case 'weekdays':
      return 'WEEKDAYS';
    case 'every_n_days':
      return 'EVERY_N_DAYS';
    case 'specific_weekdays':
      return 'SPECIFIC_WEEKDAYS';
    default:
      return 'DAILY';
  }
}

function mapRecurrenceToFrontend(r: string): RecurrenceType {
  const lower = r.toLowerCase();
  if (['daily', 'weekdays', 'every_n_days', 'specific_weekdays'].includes(lower)) {
    return lower as RecurrenceType;
  }
  return 'daily';
}

function mapFoodToBackend(f: FoodInstruction): string {
  return f.toUpperCase();
}

function mapFoodToFrontend(f: string): FoodInstruction {
  const lower = f.toLowerCase();
  if (['none', 'before', 'after', 'with'].includes(lower)) {
    return lower as FoodInstruction;
  }
  return 'none';
}

function mapTypeToBackend(t: MedicineType): string {
  return t.toUpperCase();
}

function mapTypeToFrontend(t: string): MedicineType {
  const lower = t.toLowerCase();
  if (['tablet', 'capsule', 'syrup', 'drops', 'injection', 'inhaler', 'other'].includes(lower)) {
    return lower as MedicineType;
  }
  return 'tablet';
}

function mapBackendMedicineToFrontend(m: any): Medicine {
  const schedules: Schedule[] = (m.activeSchedules || m.schedules || []).map((s: any) => ({
    id: s.id,
    medicineId: s.medicineId || m.id,
    recurrenceType: mapRecurrenceToFrontend(s.recurrenceType),
    intervalDays: s.intervalDays || undefined,
    selectedWeekdays: s.selectedWeekdays || undefined,
    timings: [
      {
        id: `tm_${s.id}`,
        time: s.timeOfDay,
        dosageQuantity: s.doseAmount || '1 dose',
        label: s.slotLabel || undefined,
      },
    ],
    timesOfDay: [s.timeOfDay],
    startDate: typeof s.startDate === 'string' ? s.startDate.split('T')[0] : new Date(s.startDate).toISOString().split('T')[0],
    endDate: s.endDate ? (typeof s.endDate === 'string' ? s.endDate.split('T')[0] : new Date(s.endDate).toISOString().split('T')[0]) : undefined,
    anchorDate: s.anchorDate ? (typeof s.anchorDate === 'string' ? s.anchorDate.split('T')[0] : new Date(s.anchorDate).toISOString().split('T')[0]) : undefined,
  }));

  return {
    id: m.id,
    patientId: m.patientId,
    name: m.name,
    type: mapTypeToFrontend(m.type),
    strengthText: m.strengthText,
    foodInstruction: mapFoodToFrontend(m.foodInstruction),
    prescribedBy: m.prescribedBy || undefined,
    clinicName: m.clinicName || undefined,
    notes: m.notes || undefined,
    status: m.status?.toLowerCase() === 'discontinued' ? 'discontinued' : 'active',
    discontinuedAt: m.discontinuedAt || undefined,
    imageUrl: m.imageUrl || undefined,
    imagePublicId: m.imagePublicId || undefined,
    imageFormat: m.imageFormat || undefined,
    imageSizeBytes: m.imageSizeBytes || undefined,
    schedules,
    createdAt: m.createdAt,
    updatedAt: m.updatedAt,
  };
}

export const MedicineService = {
  /**
   * Fetch active medicines for a given patient.
   */
  async getMedicines(patientId: string): Promise<Medicine[]> {
    const response = await apiClient.get(`/patients/${patientId}/medicines`);
    const backendMeds: any[] = response.data?.data || [];
    return backendMeds.map(mapBackendMedicineToFrontend);
  },

  /**
   * Fetch a single medicine with schedule history.
   */
  async getMedicineById(medicineId: string): Promise<Medicine> {
    const response = await apiClient.get(`/medicines/${medicineId}`);
    return mapBackendMedicineToFrontend(response.data?.data);
  },

  /**
   * Create a new medicine prescription and its schedule(s).
   */
  async createMedicine(
    patientId: string,
    data: MedicineFormData
  ): Promise<Medicine> {
    const todayStr = new Date().toISOString().split('T')[0];
    const timings = data.timings && data.timings.length > 0 ? data.timings : [{ time: '08:00', dosageQuantity: '1 dose', label: 'Morning' }];

    const schedules = timings.map((t) => ({
      recurrenceType: mapRecurrenceToBackend(data.recurrenceType),
      intervalDays: data.intervalDays,
      selectedWeekdays: data.selectedWeekdays,
      timeOfDay: t.time,
      doseAmount: t.dosageQuantity || '1 dose',
      slotLabel: t.label || undefined,
      startDate: data.startDate || todayStr,
      endDate: data.endDate || undefined,
      anchorDate: data.startDate || todayStr,
    }));

    const payload = {
      name: data.name.trim(),
      type: mapTypeToBackend(data.type),
      strengthText: data.strengthText.trim(),
      foodInstruction: mapFoodToBackend(data.foodInstruction),
      prescribedBy: data.prescribedBy?.trim() || undefined,
      clinicName: data.clinicName?.trim() || undefined,
      notes: data.notes?.trim() || undefined,
      schedules,
    };

    const response = await apiClient.post(`/patients/${patientId}/medicines`, payload);
    return mapBackendMedicineToFrontend(response.data?.data);
  },

  /**
   * Update an existing medicine prescription and schedule.
   */
  async updateMedicine(
    medicineId: string,
    data: MedicineFormData,
    existingMedicine: Medicine
  ): Promise<Medicine> {
    // 1. Update static medicine metadata
    const payload = {
      name: data.name.trim(),
      type: mapTypeToBackend(data.type),
      strengthText: data.strengthText.trim(),
      foodInstruction: mapFoodToBackend(data.foodInstruction),
      prescribedBy: data.prescribedBy?.trim() || undefined,
      clinicName: data.clinicName?.trim() || undefined,
      notes: data.notes?.trim() || undefined,
    };

    const updateResponse = await apiClient.put(`/medicines/${medicineId}`, payload);
    let latestBackendMed = updateResponse.data?.data;

    // 2. Sync all schedules if any timing, dosage, or recurrence changed
    const nextTimings =
      data.timings && data.timings.length > 0
        ? data.timings
        : [{ time: '08:00', dosageQuantity: '1 dose', label: 'Morning' }];

    const existingSchedules = existingMedicine.schedules || [];
    const schedulesChanged =
      existingSchedules.length !== nextTimings.length ||
      nextTimings.some((t, idx) => {
        const prev = existingSchedules[idx];
        const prevTiming = prev?.timings?.[0];
        return (
          !prev ||
          prevTiming?.time !== t.time ||
          prevTiming?.dosageQuantity !== t.dosageQuantity ||
          prev.recurrenceType !== data.recurrenceType
        );
      });

    if (schedulesChanged) {
      const todayStr = new Date().toISOString().split('T')[0];
      const schedulesPayload = nextTimings.map((t) => ({
        recurrenceType: mapRecurrenceToBackend(data.recurrenceType),
        intervalDays: data.intervalDays,
        selectedWeekdays: data.selectedWeekdays,
        timeOfDay: t.time,
        doseAmount: t.dosageQuantity || '1 dose',
        slotLabel: t.label || undefined,
        startDate: data.startDate || todayStr,
        endDate: data.endDate || undefined,
        anchorDate: data.startDate || todayStr,
      }));

      const syncResponse = await apiClient.put(`/medicines/${medicineId}/schedules`, {
        schedules: schedulesPayload,
      });
      if (syncResponse.data?.data) {
        latestBackendMed = syncResponse.data.data;
      }
    }

    return mapBackendMedicineToFrontend(latestBackendMed);
  },

  /**
   * Discontinue medicine: archives schedule and cancels future unconfirmed doses.
   */
  async discontinueMedicine(medicineId: string): Promise<boolean> {
    await apiClient.delete(`/medicines/${medicineId}`);
    return true;
  },

  /**
   * Reactivate a previously discontinued medicine.
   */
  async reactivateMedicine(medicineId: string): Promise<boolean> {
    await apiClient.put(`/medicines/${medicineId}`, {
      status: 'ACTIVE',
    });
    return true;
  },

  /**
   * Trigger dose generation for an upcoming window.
   */
  async generateDoses(patientId: string, daysAhead: number = 7): Promise<number> {
    const response = await apiClient.post(`/patients/${patientId}/medicines/generate-doses`, {
      daysAhead,
    });
    return response.data?.data?.generatedCount || 0;
  },

  /**
   * Request upload signature from backend for uploading a medicine image.
   */
  async getUploadSignature(medicineId: string): Promise<{
    uploadUrl: string;
    apiKey: string;
    timestamp: number;
    signature: string;
    folder: string;
    publicId: string;
    cloudName: string;
  }> {
    const response = await apiClient.post(`/medicines/${medicineId}/image/upload-signature`);
    return response.data?.data;
  },

  /**
   * Directly upload an image binary to Cloudinary using parameters from upload signature.
   */
  async uploadToCloudinary(
    uploadParams: {
      uploadUrl: string;
      apiKey: string;
      timestamp: number;
      signature: string;
      folder: string;
      publicId: string;
    },
    file: { uri: string; type?: string; fileName?: string }
  ): Promise<{ secure_url: string; public_id: string; format?: string; bytes?: number }> {
    const formData = new FormData();
    formData.append('file', {
      uri: file.uri,
      type: file.type || 'image/jpeg',
      name: file.fileName || 'photo.jpg',
    } as any);
    formData.append('api_key', uploadParams.apiKey);
    formData.append('timestamp', String(uploadParams.timestamp));
    formData.append('signature', uploadParams.signature);
    formData.append('folder', uploadParams.folder);
    formData.append('public_id', uploadParams.publicId);

    const response = await fetch(uploadParams.uploadUrl, {
      method: 'POST',
      body: formData,
      headers: {
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Cloudinary upload failed (${response.status}): ${errText}`);
    }

    return await response.json();
  },

  /**
   * Confirm image upload with backend after Cloudinary upload succeeds.
   */
  async confirmImageUpload(medicineId: string, publicId: string): Promise<Medicine> {
    const response = await apiClient.post(`/medicines/${medicineId}/image/confirm`, { publicId });
    return mapBackendMedicineToFrontend(response.data?.data);
  },

  /**
   * Delete medicine image.
   */
  async deleteMedicineImage(medicineId: string): Promise<boolean> {
    await apiClient.delete(`/medicines/${medicineId}/image`);
    return true;
  },
};
