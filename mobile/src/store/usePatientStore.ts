import { createStore } from './createStore';
import { Patient, Caretaker } from '../types/patient';
import { Medicine } from '../types/medicine';
import { DoseEvent, DoseStatus } from '../types/dose';
import { syncPatientDoses } from '../utils/doseGenerator';
import { PatientService } from '../services/api/patientService';
import { MedicineService } from '../services/api/medicineService';
import { DoseService } from '../services/api/doseService';
import { PersistentStorage } from '../services/storage/persistentStorage';
import {
  createOfflineActionEvent,
  enqueueOfflineAction,
} from '../services/notifications/alarmActionHandler';

const CACHE_PATIENTS_KEY = 'offline_cached_patients_v1';
const CACHE_DOSES_KEY = 'offline_cached_today_doses_v1';

interface PatientState {
  patients: Patient[];
  selectedPatientId: string;
  caretakers: Record<string, Caretaker[]>; // patientId -> Caretakers
  medicines: Medicine[];
  todayDoses: DoseEvent[];
  isLoading: boolean;
  isBootstrapped: boolean;
  error: string | null;

  // Actions
  selectPatient: (id: string) => void;
  toggleDeviceAlarm: (patientId: string) => void;
  markDoseStatus: (doseId: string, status: DoseStatus) => void;
  markGroupDosesStatus: (doseIds: string[], status: DoseStatus) => void;
  applyLocalDoseStatus: (doseIds: string[], status: DoseStatus) => void;
  applyLocalSnooze: (doseIds: string[], minutes: number) => void;
  snoozeDose: (doseId: string, minutes: number) => void;
  snoozeGroupDoses: (doseIds: string[], minutes: number) => void;
  addPatient: (patient: Patient) => void;
  updatePatient: (id: string, updates: Partial<Patient>) => void;
  deletePatient: (id: string) => void;
  inviteCaretaker: (patientId: string, caretaker: Caretaker) => void;
  revokeCaretaker: (patientId: string, caretakerId: string) => void;
  addMedicine: (medicine: Medicine) => void;
  updateMedicine: (id: string, updated: Medicine) => void;
  discontinueMedicine: (id: string) => void;
  reactivateMedicine: (id: string) => void;
  syncDoses: (patientId?: string) => void;
  fetchLivePatients: () => Promise<void>;
  fetchLiveTodayDoses: (patientId?: string) => Promise<void>;
  fetchLiveMedicines: (patientId?: string) => Promise<void>;
  fetchLiveCaretakers: (patientId?: string) => Promise<void>;
  bootstrapData: () => Promise<void>;
}

export const usePatientStore = createStore<PatientState>((set, get) => ({
  patients: [],
  selectedPatientId: '',
  caretakers: {},
  medicines: [],
  todayDoses: [],
  isLoading: false,
  isBootstrapped: false,
  error: null,

  selectPatient: (id: string) => {
    set({ selectedPatientId: id });
    if (id) {
      get().fetchLiveTodayDoses(id);
      get().fetchLiveMedicines(id);
      get().fetchLiveCaretakers(id);
    }
  },

  toggleDeviceAlarm: (patientId: string) => {
    const current = get().patients.find((p) => p.id === patientId);
    const nextVal = current ? !current.alarmsEnabledOnThisDevice : false;

    PersistentStorage.setItem(`device_alarm_pref_${patientId}`, String(nextVal)).catch(() => {});

    if (current) {
      PatientService.updateDeviceAlarmPreference(patientId, nextVal).catch((e) =>
        console.warn('[PATIENT API] alarm toggle fallback:', e)
      );
    }

    set((state) => ({
      patients: state.patients.map((p) =>
        p.id === patientId ? { ...p, alarmsEnabledOnThisDevice: nextVal } : p
      ),
    }));
  },

  markDoseStatus: (doseId: string, status: DoseStatus) => {
    if (status === 'taken') {
      DoseService.takeDose(doseId).catch(() =>
        enqueueOfflineAction(createOfflineActionEvent(doseId, 'TAKEN'))
      );
    } else if (status === 'skipped') {
      DoseService.skipDose(doseId).catch(() =>
        enqueueOfflineAction(createOfflineActionEvent(doseId, 'SKIPPED'))
      );
    }

    get().applyLocalDoseStatus([doseId], status);
  },

  markGroupDosesStatus: (doseIds: string[], status: DoseStatus) => {
    if (status === 'taken' || status === 'skipped') {
      const patientId = get().selectedPatientId;
      const action = status === 'taken' ? 'TAKEN' : 'SKIPPED';
      DoseService.bulkConfirmDoses(patientId, doseIds, action).catch(() => {
        doseIds.forEach((doseId) =>
          enqueueOfflineAction(createOfflineActionEvent(doseId, action))
        );
      });
    }

    get().applyLocalDoseStatus(doseIds, status);
  },

  applyLocalDoseStatus: (doseIds: string[], status: DoseStatus) => {
    const now = new Date();
    set((state) => {
      const updatedDoses = state.todayDoses.map((d) => {
        if (!doseIds.includes(d.id)) return d;
        const diffMs = now.getTime() - new Date(d.scheduledAt).getTime();
        const isLate = status === 'taken' && diffMs > 30 * 60 * 1000;
        return {
          ...d,
          status,
          isLate: isLate || d.isLate,
          actedAt: now.toISOString(),
          markedByNameSnapshot: 'You',
        };
      });
      PersistentStorage.setItem(CACHE_DOSES_KEY, JSON.stringify(updatedDoses)).catch(() => {});
      return { todayDoses: updatedDoses };
    });
  },

  applyLocalSnooze: (doseIds: string[], minutes: number) => {
    const snoozedTime = new Date(Date.now() + minutes * 60 * 1000);
    set((state) => {
      const updatedDoses = state.todayDoses.map((d) =>
        doseIds.includes(d.id)
          ? { ...d, status: 'upcoming' as DoseStatus, snoozedUntil: snoozedTime.toISOString() }
          : d
      );
      PersistentStorage.setItem(CACHE_DOSES_KEY, JSON.stringify(updatedDoses)).catch(() => {});
      return { todayDoses: updatedDoses };
    });
  },

  snoozeDose: (doseId: string, minutes: number) => {
    DoseService.snoozeDose(doseId, minutes).catch(() =>
      enqueueOfflineAction(createOfflineActionEvent(doseId, 'SNOOZED'))
    );

    get().applyLocalSnooze([doseId], minutes);
  },

  snoozeGroupDoses: (doseIds: string[], minutes: number) => {
    doseIds.forEach((id) => {
      DoseService.snoozeDose(id, minutes).catch(() =>
        enqueueOfflineAction(createOfflineActionEvent(id, 'SNOOZED'))
      );
    });

    get().applyLocalSnooze(doseIds, minutes);
  },

  addPatient: (newPatient: Patient) => {
    set((state) => ({
      patients: [...state.patients, newPatient],
      selectedPatientId: newPatient.id,
      caretakers: {
        ...state.caretakers,
        [newPatient.id]: [
          {
            id: `ctk_self_${Date.now()}`,
            patientId: newPatient.id,
            name: 'You (Creator)',
            phone: '+91 98765 43210',
            relation: newPatient.relation === 'self' ? 'Self' : 'Caretaker',
            status: 'active',
            invitedAt: new Date().toISOString(),
          },
        ],
      },
    }));
  },

  updatePatient: (id: string, updates: Partial<Patient>) => {
    set((state) => ({
      patients: state.patients.map((p) =>
        p.id === id ? { ...p, ...updates, updatedAt: new Date().toISOString() } : p
      ),
    }));
  },

  deletePatient: (id: string) => {
    set((state) => {
      const remaining = state.patients.filter((p) => p.id !== id);
      const nextSelected =
        state.selectedPatientId === id
          ? remaining[0]?.id || ''
          : state.selectedPatientId;
      return {
        patients: remaining,
        selectedPatientId: nextSelected,
      };
    });
  },

  inviteCaretaker: (patientId: string, caretaker: Caretaker) => {
    set((state) => {
      const list = state.caretakers[patientId] || [];
      const updatedList = [...list, caretaker];
      return {
        caretakers: {
          ...state.caretakers,
          [patientId]: updatedList,
        },
        patients: state.patients.map((p) =>
          p.id === patientId ? { ...p, caretakersCount: updatedList.length } : p
        ),
      };
    });
  },

  revokeCaretaker: (patientId: string, caretakerId: string) => {
    set((state) => {
      const list = state.caretakers[patientId] || [];
      const updatedList = list.filter((c) => c.id !== caretakerId);
      return {
        caretakers: {
          ...state.caretakers,
          [patientId]: updatedList,
        },
        patients: state.patients.map((p) =>
          p.id === patientId ? { ...p, caretakersCount: updatedList.length } : p
        ),
      };
    });
  },

  addMedicine: (newMed: Medicine) => {
    set((state) => {
      const updatedMeds = [...state.medicines, newMed];
      const today = new Date();
      const updatedDoses = syncPatientDoses(
        newMed.patientId,
        updatedMeds,
        state.todayDoses,
        [today]
      );
      return {
        medicines: updatedMeds,
        todayDoses: updatedDoses,
      };
    });
  },

  updateMedicine: (id: string, updatedMed: Medicine) => {
    set((state) => {
      const updatedMeds = state.medicines.map((m) =>
        m.id === id ? updatedMed : m
      );
      // Strip non-taken doses for this medicine so fetchLiveTodayDoses populates canonical backend doses
      const updatedDoses = state.todayDoses.filter(
        (d) => d.medicineId !== id || d.status === 'taken'
      );
      return {
        medicines: updatedMeds,
        todayDoses: updatedDoses,
      };
    });
  },

  discontinueMedicine: (id: string) => {
    set((state) => {
      const targetMed = state.medicines.find((m) => m.id === id);
      if (!targetMed) return state;

      const todayStr = new Date().toISOString().split('T')[0];
      const updatedMeds = state.medicines.map((m) =>
        m.id === id
          ? {
              ...m,
              status: 'discontinued' as const,
              discontinuedAt: new Date().toISOString(),
              schedules: m.schedules.map((sch) => ({
                ...sch,
                endDate: todayStr,
              })),
            }
          : m
      );

      // Requirement 4: Past / taken / skipped doses are NEVER removed.
      // Only future unconfirmed ('upcoming') doses for this discontinued medicine are removed.
      const updatedDoses = state.todayDoses.filter((d) => {
        if (d.medicineId !== id) return true;
        // Keep if already acted upon (taken or skipped)
        return d.status === 'taken' || d.status === 'skipped';
      });

      return {
        medicines: updatedMeds,
        todayDoses: updatedDoses,
      };
    });
  },

  reactivateMedicine: (id: string) => {
    set((state) => {
      const targetMed = state.medicines.find((m) => m.id === id);
      if (!targetMed) return state;

      const todayStr = new Date().toISOString().split('T')[0];
      const updatedMeds = state.medicines.map((m) =>
        m.id === id
          ? {
              ...m,
              status: 'active' as const,
              discontinuedAt: undefined,
              schedules: m.schedules.map((sch) => ({
                ...sch,
                startDate: todayStr,
                endDate: undefined,
              })),
            }
          : m
      );

      const today = new Date();
      const updatedDoses = syncPatientDoses(
        targetMed.patientId,
        updatedMeds,
        state.todayDoses,
        [today]
      );

      return {
        medicines: updatedMeds,
        todayDoses: updatedDoses,
      };
    });
  },

  syncDoses: (patientId?: string) => {
    set((state) => {
      const targetPatientId = patientId || state.selectedPatientId;
      const today = new Date();
      const updatedDoses = syncPatientDoses(
        targetPatientId,
        state.medicines,
        state.todayDoses,
        [today]
      );
      return {
        todayDoses: updatedDoses,
      };
    });
  },

  fetchLivePatients: async () => {
    try {
      const livePatients = await PatientService.getPatients();
      PersistentStorage.setItem(CACHE_PATIENTS_KEY, JSON.stringify(livePatients || [])).catch(() => {});
      set((state) => {
        const nextSelected =
          livePatients.find((p) => p.id === state.selectedPatientId)?.id ||
          (livePatients.length > 0 ? livePatients[0].id : '');
        return {
          patients: livePatients || [],
          selectedPatientId: nextSelected,
        };
      });
    } catch (e: any) {
      console.warn('[PATIENT API] fetchLivePatients fallback:', e?.message || e);
    }
  },

  fetchLiveTodayDoses: async (patientId?: string) => {
    const targetId = patientId || get().selectedPatientId;
    if (!targetId) return;
    try {
      const liveDoses = await DoseService.getTodayDoses(targetId);
      PersistentStorage.setItem(CACHE_DOSES_KEY, JSON.stringify(liveDoses || [])).catch(() => {});
      set({ todayDoses: liveDoses || [] });
    } catch (e: any) {
      console.warn('[DOSE API] fetchLiveTodayDoses fallback:', e?.message || e);
    }
  },

  fetchLiveMedicines: async (patientId?: string) => {
    const targetId = patientId || get().selectedPatientId;
    if (!targetId) return;
    try {
      const liveMeds = await MedicineService.getMedicines(targetId);
      set((state) => ({
        medicines: [
          ...state.medicines.filter((m) => m.patientId !== targetId),
          ...(liveMeds || []),
        ],
      }));
    } catch (e: any) {
      console.warn('[MEDICINE API] fetchLiveMedicines fallback:', e?.message || e);
    }
  },

  fetchLiveCaretakers: async (patientId?: string) => {
    const targetId = patientId || get().selectedPatientId;
    if (!targetId) return;
    try {
      const liveCaretakers = await PatientService.getCaretakers(targetId);
      set((state) => ({
        caretakers: {
          ...state.caretakers,
          [targetId]: liveCaretakers || [],
        },
      }));
    } catch (e: any) {
      console.warn('[CARETAKER API] fetchLiveCaretakers fallback:', e?.message || e);
    }
  },

  bootstrapData: async () => {
    set({ isLoading: true, error: null });
    try {
      if (get().patients.length === 0) {
        const [cachedPatientsRaw, cachedDosesRaw] = await Promise.all([
          PersistentStorage.getItem(CACHE_PATIENTS_KEY).catch(() => null),
          PersistentStorage.getItem(CACHE_DOSES_KEY).catch(() => null),
        ]);
        const cachedPatients: Patient[] = cachedPatientsRaw ? JSON.parse(cachedPatientsRaw) : [];
        const cachedDoses: DoseEvent[] = cachedDosesRaw ? JSON.parse(cachedDosesRaw) : [];
        if (cachedPatients.length > 0) {
          set({
            patients: cachedPatients,
            selectedPatientId: get().selectedPatientId || cachedPatients[0].id,
            todayDoses: cachedDoses,
            isBootstrapped: true,
          });
        }
      }

      const livePatients = await PatientService.getPatients();
      PersistentStorage.setItem(CACHE_PATIENTS_KEY, JSON.stringify(livePatients || [])).catch(() => {});
      const currentSelected = get().selectedPatientId;
      const targetPatientId =
        livePatients.find((p) => p.id === currentSelected)?.id ||
        (livePatients.length > 0 ? livePatients[0].id : '');

      set({
        patients: livePatients || [],
        selectedPatientId: targetPatientId,
        isBootstrapped: true,
      });

      if (targetPatientId) {
        await Promise.allSettled([
          get().fetchLiveTodayDoses(targetPatientId),
          get().fetchLiveMedicines(targetPatientId),
          get().fetchLiveCaretakers(targetPatientId),
        ]);
      }
    } catch (err: any) {
      console.warn('[STORE] bootstrapData error:', err?.message || err);
      set({ error: err?.message || 'Failed to sync with server', isBootstrapped: true });
    } finally {
      set({ isLoading: false });
    }
  },
}));
