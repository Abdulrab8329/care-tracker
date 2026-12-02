export type PatientRelation =
  | 'self'
  | 'mother'
  | 'father'
  | 'spouse'
  | 'child'
  | 'other';

export interface Patient {
  id: string;
  userId?: string;
  name: string;
  relation: PatientRelation;
  birthYear?: number;
  colour: string;
  timezone: string;
  alarmsEnabledOnThisDevice: boolean;
  caretakersCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface Caretaker {
  id: string;
  patientId: string;
  name: string;
  phone: string;
  relation: string;
  status: 'active' | 'pending';
  invitedAt?: string;
}

export interface PatientFormData {
  name: string;
  relation: PatientRelation;
  birthYear?: number;
  colour: string;
  alarmsEnabledOnThisDevice: boolean;
}

export interface CaretakerInviteFormData {
  phone: string;
  relation: string;
  name: string;
}
