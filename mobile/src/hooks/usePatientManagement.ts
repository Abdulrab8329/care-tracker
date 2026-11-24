import { useState, useCallback } from 'react';
import { usePatientStore } from '../store/usePatientStore';
import { PatientService } from '../services/api/patientService';
import { Patient, PatientFormData, CaretakerInviteFormData } from '../types/patient';

export function usePatientManagement() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const patients = usePatientStore((s) => s.patients);
  const selectedPatientId = usePatientStore((s) => s.selectedPatientId);
  const caretakers = usePatientStore((s) => s.caretakers);
  const selectPatient = usePatientStore((s) => s.selectPatient);
  const addPatientToStore = usePatientStore((s) => s.addPatient);
  const updatePatientInStore = usePatientStore((s) => s.updatePatient);
  const toggleDeviceAlarmInStore = usePatientStore((s) => s.toggleDeviceAlarm);
  const inviteCaretakerInStore = usePatientStore((s) => s.inviteCaretaker);
  const revokeCaretakerInStore = usePatientStore((s) => s.revokeCaretaker);

  const selectedPatient =
    patients.find((p) => p.id === selectedPatientId) || patients[0];

  /**
   * Validate Patient Form Data
   */
  const validatePatientForm = (data: PatientFormData): string | null => {
    if (!data.name || data.name.trim().length < 2) {
      return 'Please enter a valid patient name (minimum 2 characters)';
    }
    if (data.birthYear) {
      const currentYear = new Date().getFullYear();
      if (data.birthYear < 1900 || data.birthYear > currentYear) {
        return `Please enter a valid birth year between 1900 and ${currentYear}`;
      }
    }
    if (!data.colour) {
      return 'Please choose an avatar badge color';
    }
    return null;
  };

  /**
   * Create a new Patient profile
   */
  const createPatient = useCallback(
    async (data: PatientFormData): Promise<Patient | null> => {
      const valError = validatePatientForm(data);
      if (valError) {
        setError(valError);
        throw new Error(valError);
      }

      setLoading(true);
      setError(null);
      try {
        const newPatient = await PatientService.createPatient(data);
        addPatientToStore(newPatient);
        return newPatient;
      } catch (err: any) {
        const msg = err.response?.data?.error?.message || err.message || 'Failed to create patient profile';
        setError(msg);
        throw new Error(msg);
      } finally {
        setLoading(false);
      }
    },
    [addPatientToStore]
  );

  /**
   * Update an existing Patient profile
   */
  const updatePatient = useCallback(
    async (
      patientId: string,
      data: Partial<PatientFormData>
    ): Promise<boolean> => {
      if (data.name !== undefined && data.name.trim().length < 2) {
        const msg = 'Patient name must have at least 2 characters';
        setError(msg);
        throw new Error(msg);
      }

      setLoading(true);
      setError(null);
      try {
        const updates = await PatientService.updatePatient(patientId, data);
        updatePatientInStore(patientId, updates);
        return true;
      } catch (err: any) {
        const msg = err.response?.data?.error?.message || err.message || 'Failed to update patient';
        setError(msg);
        throw new Error(msg);
      } finally {
        setLoading(false);
      }
    },
    [updatePatientInStore]
  );

  /**
   * Toggle device-specific alarm preference independently for a single patient
   */
  const toggleDeviceAlarm = useCallback(
    async (patientId: string): Promise<boolean> => {
      const target = patients.find((p) => p.id === patientId);
      if (!target) return false;

      const nextVal = !target.alarmsEnabledOnThisDevice;
      try {
        // Optimistic update
        toggleDeviceAlarmInStore(patientId);
        await PatientService.updateDeviceAlarmPreference(patientId, nextVal);
        return true;
      } catch {
        // Revert on failure
        toggleDeviceAlarmInStore(patientId);
        setError('Failed to update alarm setting for this device');
        return false;
      }
    },
    [patients, toggleDeviceAlarmInStore]
  );

  /**
   * Validate Caretaker Invitation Form
   */
  const validateCaretakerForm = (data: CaretakerInviteFormData): string | null => {
    const cleanPhone = data.phone.replace(/\D/g, '');
    if (cleanPhone.length < 10) {
      return 'Please enter a valid 10-digit mobile number';
    }
    if (!data.name || data.name.trim().length < 2) {
      return 'Please enter the caretaker name';
    }
    return null;
  };

  /**
   * Send Caretaker Invitation
   */
  const inviteCaretaker = useCallback(
    async (
      patientId: string,
      data: CaretakerInviteFormData
    ): Promise<boolean> => {
      const valError = validateCaretakerForm(data);
      if (valError) {
        setError(valError);
        return false;
      }

      setLoading(true);
      setError(null);
      try {
        const newCaretaker = await PatientService.inviteCaretaker(patientId, data);
        inviteCaretakerInStore(patientId, newCaretaker);
        return true;
      } catch (err: any) {
        setError(err.message || 'Failed to invite caretaker');
        return false;
      } finally {
        setLoading(false);
      }
    },
    [inviteCaretakerInStore]
  );

  /**
   * Revoke Caretaker Access
   */
  const revokeCaretaker = useCallback(
    async (patientId: string, caretakerId: string): Promise<boolean> => {
      setLoading(true);
      setError(null);
      try {
        await PatientService.revokeCaretaker(patientId, caretakerId);
        revokeCaretakerInStore(patientId, caretakerId);
        return true;
      } catch (err: any) {
        setError(err.message || 'Failed to revoke caretaker access');
        return false;
      } finally {
        setLoading(false);
      }
    },
    [revokeCaretakerInStore]
  );

  return {
    patients,
    selectedPatient,
    selectedPatientId,
    caretakers,
    loading,
    error,
    clearError: () => setError(null),
    selectPatient,
    createPatient,
    updatePatient,
    toggleDeviceAlarm,
    inviteCaretaker,
    revokeCaretaker,
  };
}
