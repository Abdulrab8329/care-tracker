import { CaretakerRelation, CaretakerStatus } from '@prisma/client';
import { prisma } from '../../prisma/client';
import { requirePatientAccess } from './patient.guard';
import {
  createPatientSchema,
  inviteCaretakerSchema,
  updateDeviceAlarmSchema,
} from './patient.types';

// Mock Prisma for guard unit tests
jest.mock('../../prisma/client', () => ({
  prisma: {
    patient: {
      findFirst: jest.fn(),
    },
  },
}));

describe('Phase B4 - Patient & Caretaker Management', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Zod Schema Validation', () => {
    it('should validate valid patient creation payload', () => {
      const valid = {
        name: 'Kamala',
        birthYear: 1958,
        colour: '#EF4444',
        timezone: 'Asia/Kolkata',
        creatorRelation: CaretakerRelation.MOTHER,
      };

      const parsed = createPatientSchema.safeParse(valid);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.name).toBe('Kamala');
        expect(parsed.data.creatorRelation).toBe(CaretakerRelation.MOTHER);
      }
    });

    it('should reject invalid hex color format', () => {
      const invalid = {
        name: 'Kamala',
        colour: 'red-coral', // not a valid hex
      };

      const parsed = createPatientSchema.safeParse(invalid);
      expect(parsed.success).toBe(false);
    });

    it('should reject future birth year', () => {
      const invalid = {
        name: 'Kamala',
        birthYear: 2099,
      };

      const parsed = createPatientSchema.safeParse(invalid);
      expect(parsed.success).toBe(false);
    });

    it('should validate E.164 phone number for caretaker invitation', () => {
      const valid = {
        invitedPhone: '+919876543210',
        relation: CaretakerRelation.CAREGIVER,
      };

      const parsed = inviteCaretakerSchema.safeParse(valid);
      expect(parsed.success).toBe(true);
    });

    it('should reject non-E.164 phone number for caretaker invitation', () => {
      const invalid = {
        invitedPhone: '9876543210', // Missing leading '+'
        relation: CaretakerRelation.CAREGIVER,
      };

      const parsed = inviteCaretakerSchema.safeParse(invalid);
      expect(parsed.success).toBe(false);
    });

    it('should validate device alarm preferences payload', () => {
      const valid = {
        deviceId: 'device-xyz-123',
        alarmsEnabled: false,
      };

      const parsed = updateDeviceAlarmSchema.safeParse(valid);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.alarmsEnabled).toBe(false);
      }
    });
  });

  describe('requirePatientAccess Authorization Guard', () => {
    const guard = requirePatientAccess('id');

    it('should return 401 if user is not authenticated', async () => {
      const req: any = { params: { id: 'patient-123' } };
      const res: any = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
      const next = jest.fn();

      await guard(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 400 if patientId parameter is missing', async () => {
      const req: any = {
        user: { userId: 'user-1' },
        params: {},
      };
      const res: any = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
      const next = jest.fn();

      await guard(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 404 if patient is not found or soft-deleted', async () => {
      (prisma.patient.findFirst as jest.Mock).mockResolvedValue(null);

      const req: any = {
        user: { userId: 'user-1' },
        params: { id: 'patient-404' },
      };
      const res: any = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
      const next = jest.fn();

      await guard(req, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(next).not.toHaveBeenCalled();
    });

    it('should return 403 if user is neither creator nor active caretaker', async () => {
      (prisma.patient.findFirst as jest.Mock).mockResolvedValue({
        id: 'patient-123',
        createdByUserId: 'other-user',
        caretakers: [], // Not in active caretakers
      });

      const req: any = {
        user: { userId: 'unauthorized-user' },
        params: { id: 'patient-123' },
      };
      const res: any = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
      const next = jest.fn();

      await guard(req, res, next);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(next).not.toHaveBeenCalled();
    });

    it('should allow access if user is the patient creator', async () => {
      const mockPatient = {
        id: 'patient-123',
        name: 'Kamala',
        createdByUserId: 'user-creator',
        caretakers: [],
      };
      (prisma.patient.findFirst as jest.Mock).mockResolvedValue(mockPatient);

      const req: any = {
        user: { userId: 'user-creator' },
        params: { id: 'patient-123' },
      };
      const res: any = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
      const next = jest.fn();

      await guard(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(req.patient).toBeDefined();
      expect(req.patient.id).toBe('patient-123');
      expect(res.status).not.toHaveBeenCalled();
    });

    it('should allow access if user is an active caretaker', async () => {
      const mockPatient = {
        id: 'patient-123',
        name: 'Kamala',
        createdByUserId: 'other-user',
        caretakers: [
          {
            id: 'ct-1',
            userId: 'user-caretaker',
            status: CaretakerStatus.ACTIVE,
          },
        ],
      };
      (prisma.patient.findFirst as jest.Mock).mockResolvedValue(mockPatient);

      const req: any = {
        user: { userId: 'user-caretaker' },
        params: { id: 'patient-123' },
      };
      const res: any = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
      const next = jest.fn();

      await guard(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(req.patient).toBeDefined();
      expect(res.status).not.toHaveBeenCalled();
    });
  });
});
