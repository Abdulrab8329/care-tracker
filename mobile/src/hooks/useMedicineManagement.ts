import { useState, useCallback, useMemo, useEffect } from 'react';
import { usePatientStore } from '../store/usePatientStore';
import { Medicine, MedicineFormData } from '../types/medicine';
import { MedicineService } from '../services/api/medicineService';

export function useMedicineManagement() {
  const selectedPatientId = usePatientStore((s) => s.selectedPatientId);
  const patients = usePatientStore((s) => s.patients);
  const medicines = usePatientStore((s) => s.medicines);
  const addMedicineToStore = usePatientStore((s) => s.addMedicine);
  const updateMedicineInStore = usePatientStore((s) => s.updateMedicine);
  const discontinueMedicineInStore = usePatientStore((s) => s.discontinueMedicine);
  const reactivateMedicineInStore = usePatientStore((s) => s.reactivateMedicine);
  const fetchLiveMedicines = usePatientStore((s) => s.fetchLiveMedicines);
  const fetchLiveTodayDoses = usePatientStore((s) => s.fetchLiveTodayDoses);
  const syncDoses = usePatientStore((s) => s.syncDoses);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'active' | 'discontinued'>('active');

  const currentPatient = useMemo(
    () => patients.find((p) => p.id === selectedPatientId) || patients[0],
    [patients, selectedPatientId]
  );

  useEffect(() => {
    if (currentPatient?.id) {
      fetchLiveMedicines(currentPatient.id);
    }
  }, [currentPatient?.id, fetchLiveMedicines]);

  const refreshMedicines = useCallback(async () => {
    if (currentPatient?.id) {
      await fetchLiveMedicines(currentPatient.id);
    }
  }, [currentPatient?.id, fetchLiveMedicines]);

  /**
   * Filter medicines by active patient, status, and search query
   */
  const patientMedicines = useMemo(() => {
    if (!currentPatient) return [];
    return medicines.filter((m) => {
      if (m.patientId !== currentPatient.id) return false;
      if (m.status !== statusFilter) return false;
      if (searchQuery.trim().length > 0) {
        const q = searchQuery.toLowerCase();
        const matchesName = m.name.toLowerCase().includes(q);
        const matchesStrength = m.strengthText?.toLowerCase().includes(q);
        const matchesDoctor = m.prescribedBy?.toLowerCase().includes(q);
        return matchesName || matchesStrength || matchesDoctor;
      }
      return true;
    });
  }, [medicines, currentPatient, statusFilter, searchQuery]);

  /**
   * Count of active and discontinued medicines for the current patient
   */
  const activeCount = useMemo(
    () => medicines.filter((m) => m.patientId === currentPatient?.id && m.status === 'active').length,
    [medicines, currentPatient]
  );

  const discontinuedCount = useMemo(
    () => medicines.filter((m) => m.patientId === currentPatient?.id && m.status === 'discontinued').length,
    [medicines, currentPatient]
  );

  /**
   * Validate Medicine Form
   */
  const validateForm = (data: MedicineFormData): string | null => {
    if (!data.name || data.name.trim().length < 2) {
      return 'Medicine name must have at least 2 characters';
    }
    if (!data.strengthText || data.strengthText.trim().length < 1) {
      return 'Please specify the dosage / strength (e.g. 500 mg, 1 tablet, 5 ml)';
    }
    if (!data.timings || data.timings.length === 0) {
      return 'Please configure at least one dosage timing';
    }
    for (let i = 0; i < data.timings.length; i++) {
      const t = data.timings[i];
      if (!t.time || !t.time.includes(':')) {
        return `Please select a valid time for dose #${i + 1}`;
      }
      if (!t.dosageQuantity || t.dosageQuantity.trim().length === 0) {
        return `Please specify quantity for dose #${i + 1} (e.g. 1 tablet)`;
      }
    }
    if (data.recurrenceType === 'specific_weekdays') {
      if (!data.selectedWeekdays || data.selectedWeekdays.length === 0) {
        return 'Please select at least one day of the week';
      }
    }
    if (data.recurrenceType === 'every_n_days') {
      if (!data.intervalDays || data.intervalDays < 1) {
        return 'Please enter a valid day interval (e.g. 2 for alternate days)';
      }
    }
    return null;
  };

  /**
   * Add a new medicine
   */
  const addMedicine = useCallback(
    async (data: MedicineFormData): Promise<Medicine | null> => {
      if (!currentPatient) {
        setError('No active patient selected');
        return null;
      }

      const valError = validateForm(data);
      if (valError) {
        setError(valError);
        return null;
      }

      setLoading(true);
      setError(null);
      try {
        const newMed = await MedicineService.createMedicine(currentPatient.id, data);
        addMedicineToStore(newMed);
        await fetchLiveTodayDoses(currentPatient.id);
        return newMed;
      } catch (err: any) {
        setError(err.message || 'Failed to add medicine');
        return null;
      } finally {
        setLoading(false);
      }
    },
    [currentPatient, addMedicineToStore]
  );

  /**
   * Edit an existing medicine
   */
  const updateMedicine = useCallback(
    async (
      medicineId: string,
      data: MedicineFormData
    ): Promise<boolean> => {
      const existing = medicines.find((m) => m.id === medicineId);
      if (!existing) {
        setError('Medicine not found');
        return false;
      }

      const valError = validateForm(data);
      if (valError) {
        setError(valError);
        return false;
      }

      setLoading(true);
      setError(null);
      try {
        const updated = await MedicineService.updateMedicine(
          medicineId,
          data,
          existing
        );
        updateMedicineInStore(medicineId, updated);
        if (currentPatient?.id) {
          await fetchLiveTodayDoses(currentPatient.id);
        }
        return true;
      } catch (err: any) {
        setError(err.message || 'Failed to update medicine');
        return false;
      } finally {
        setLoading(false);
      }
    },
    [medicines, updateMedicineInStore]
  );

  /**
   * Discontinue medicine
   */
  const discontinueMedicine = useCallback(
    async (medicineId: string): Promise<boolean> => {
      setLoading(true);
      setError(null);
      try {
        await MedicineService.discontinueMedicine(medicineId);
        discontinueMedicineInStore(medicineId);
        if (currentPatient?.id) {
          await fetchLiveTodayDoses(currentPatient.id);
        }
        return true;
      } catch (err: any) {
        setError(err.message || 'Failed to discontinue medicine');
        return false;
      } finally {
        setLoading(false);
      }
    },
    [discontinueMedicineInStore]
  );

  /**
   * Reactivate medicine
   */
  const reactivateMedicine = useCallback(
    async (medicineId: string): Promise<boolean> => {
      setLoading(true);
      setError(null);
      try {
        await MedicineService.reactivateMedicine(medicineId);
        reactivateMedicineInStore(medicineId);
        if (currentPatient?.id) {
          await fetchLiveTodayDoses(currentPatient.id);
        }
        return true;
      } catch (err: any) {
        setError(err.message || 'Failed to reactivate medicine');
        return false;
      } finally {
        setLoading(false);
      }
    },
    [reactivateMedicineInStore]
  );

  return {
    currentPatient,
    patientMedicines,
    activeCount,
    discontinuedCount,
    loading,
    error,
    setError,
    searchQuery,
    setSearchQuery,
    statusFilter,
    setStatusFilter,
    addMedicine,
    updateMedicine,
    discontinueMedicine,
    reactivateMedicine,
    refreshMedicines,
    syncDoses,
  };
}
