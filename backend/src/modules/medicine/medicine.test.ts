import { FoodInstruction, MedicineType, RecurrenceType } from '@prisma/client';
import axios from 'axios';
import {
  createUtcTimestamp,
  generateScheduleOccurrences,
  isScheduledOnDate,
} from './doseGenerator';
import { createMedicineSchema, scheduleItemSchema, confirmImageSchema } from './medicine.types';
import { cloudinaryService, CLOUDINARY_FOLDER } from '../../config/cloudinary';

describe('Phase B5 - Medicine & Versioned Schedule Management', () => {
  describe('Zod Schema Validation', () => {
    it('should validate complete medicine payload with daily schedule', () => {
      const valid = {
        name: 'Metformin',
        type: MedicineType.TABLET,
        strengthText: '500mg',
        foodInstruction: FoodInstruction.AFTER,
        prescribedBy: 'Dr. V. Raman',
        clinicName: 'Apollo Clinic',
        notes: 'Take with water',
        schedules: [
          {
            recurrenceType: RecurrenceType.DAILY,
            timeOfDay: '08:00',
            doseAmount: '1 tablet',
            slotLabel: 'Morning',
            startDate: '2026-11-19',
          },
          {
            recurrenceType: RecurrenceType.DAILY,
            timeOfDay: '20:00',
            doseAmount: '1 tablet',
            slotLabel: 'Night',
            startDate: '2026-11-19',
          },
        ],
      };

      const parsed = createMedicineSchema.safeParse(valid);
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.schedules).toHaveLength(2);
      }
    });

    it('should reject invalid time format (must be HH:mm 24-hour)', () => {
      const invalid = {
        recurrenceType: RecurrenceType.DAILY,
        timeOfDay: '8:00', // Missing leading zero
        doseAmount: '1 tablet',
        startDate: '2026-11-19',
      };

      const parsed = scheduleItemSchema.safeParse(invalid);
      expect(parsed.success).toBe(false);
    });

    it('should require intervalDays when recurrenceType is EVERY_N_DAYS', () => {
      const invalid = {
        recurrenceType: RecurrenceType.EVERY_N_DAYS,
        timeOfDay: '08:00',
        doseAmount: '1 tablet',
        startDate: '2026-11-19',
        // missing intervalDays
      };

      const parsed = scheduleItemSchema.safeParse(invalid);
      expect(parsed.success).toBe(false);
    });

    it('should require selectedWeekdays when recurrenceType is SPECIFIC_WEEKDAYS', () => {
      const invalid = {
        recurrenceType: RecurrenceType.SPECIFIC_WEEKDAYS,
        timeOfDay: '10:00',
        doseAmount: '1 capsule',
        startDate: '2026-11-19',
        selectedWeekdays: [], // Empty
      };

      const parsed = scheduleItemSchema.safeParse(invalid);
      expect(parsed.success).toBe(false);
    });
  });

  describe('Dose Generator & Recurrence Engine', () => {
    const timeZone = 'Asia/Kolkata';

    it('should calculate accurate UTC timestamp from local date and time in Asia/Kolkata (+05:30)', () => {
      // 08:00 AM IST on 2026-11-19 is 02:30 AM UTC on 2026-11-19
      const utcDate = createUtcTimestamp('2026-11-19', '08:00', timeZone);
      expect(utcDate.toISOString()).toBe('2026-11-19T02:30:00.000Z');
    });

    it('should match DAILY schedule on any calendar date', () => {
      const rule = {
        recurrenceType: RecurrenceType.DAILY,
        timeOfDay: '08:00',
        startDate: '2026-11-01',
      };

      expect(isScheduledOnDate(rule, '2026-11-19', timeZone)).toBe(true);
      expect(isScheduledOnDate(rule, '2026-11-20', timeZone)).toBe(true);
      expect(isScheduledOnDate(rule, '2026-10-31', timeZone)).toBe(false); // Before startDate
    });

    it('should match WEEKDAYS schedule only on Monday through Friday', () => {
      const rule = {
        recurrenceType: RecurrenceType.WEEKDAYS,
        timeOfDay: '09:00',
        startDate: '2026-11-01',
      };

      // 2026-11-20 is Friday -> true
      expect(isScheduledOnDate(rule, '2026-11-20', timeZone)).toBe(true);
      // 2026-11-21 is Saturday -> false
      expect(isScheduledOnDate(rule, '2026-11-21', timeZone)).toBe(false);
      // 2026-11-22 is Sunday -> false
      expect(isScheduledOnDate(rule, '2026-11-22', timeZone)).toBe(false);
      // 2026-11-23 is Monday -> true
      expect(isScheduledOnDate(rule, '2026-11-23', timeZone)).toBe(true);
    });

    it('should match SPECIFIC_WEEKDAYS schedule on selected days (e.g. Sunday = 0)', () => {
      const rule = {
        recurrenceType: RecurrenceType.SPECIFIC_WEEKDAYS,
        selectedWeekdays: [0], // Sunday
        timeOfDay: '10:00',
        startDate: '2026-11-01',
      };

      // 2026-11-22 is Sunday -> true
      expect(isScheduledOnDate(rule, '2026-11-22', timeZone)).toBe(true);
      // 2026-11-23 is Monday -> false
      expect(isScheduledOnDate(rule, '2026-11-23', timeZone)).toBe(false);
    });

    it('should match EVERY_N_DAYS schedule every N days from anchor date', () => {
      const rule = {
        recurrenceType: RecurrenceType.EVERY_N_DAYS,
        intervalDays: 2,
        anchorDate: '2026-11-10',
        startDate: '2026-11-10',
        timeOfDay: '12:00',
      };

      // 2026-11-10 (+0 days) -> true
      expect(isScheduledOnDate(rule, '2026-11-10', timeZone)).toBe(true);
      // 2026-11-11 (+1 day) -> false
      expect(isScheduledOnDate(rule, '2026-11-11', timeZone)).toBe(false);
      // 2026-11-12 (+2 days) -> true
      expect(isScheduledOnDate(rule, '2026-11-12', timeZone)).toBe(true);
      // 2026-11-14 (+4 days) -> true
      expect(isScheduledOnDate(rule, '2026-11-14', timeZone)).toBe(true);
    });

    it('generateScheduleOccurrences should produce exact count for window', () => {
      const rule = {
        recurrenceType: RecurrenceType.DAILY,
        timeOfDay: '08:00',
        startDate: '2026-11-01',
      };

      const fromDate = new Date('2026-11-19T00:00:00Z');
      const occurrences = generateScheduleOccurrences(rule, timeZone, 6, fromDate); // 7 days (day 0 to day 6)
      expect(occurrences).toHaveLength(7);
      occurrences.forEach((occ) => {
        expect(occ instanceof Date).toBe(true);
        expect(occ.getUTCMinutes()).toBe(30); // 08:00 IST -> 02:30 UTC
      });
    });
  });

  describe('Cloudinary Image Upload Security & Parameters', () => {
    const testMedicineId = '11111111-2222-3333-4444-555555555555';

    afterEach(() => {
      jest.restoreAllMocks();
    });

    it('should generate valid signed upload parameters with no folder prefix in publicId', () => {
      const params = cloudinaryService.generateUploadSignature(testMedicineId);

      expect(params.cloudName).toBe('dencwqk4p');
      expect(params.apiKey).toBe('663315732599689');
      expect(params.folder).toBe(CLOUDINARY_FOLDER);
      // publicId must contain only the filename: med_<medicineId>_<timestamp>
      expect(params.publicId).toMatch(new RegExp(`^med_${testMedicineId}_\\d+$`));
      // publicId must NOT have duplicate folder prefix or contain folder name
      expect(params.publicId).not.toContain(CLOUDINARY_FOLDER);
      expect(params.publicId.startsWith('caretracker/')).toBe(false);
      expect(params.uploadUrl).toBe('https://api.cloudinary.com/v1_1/dencwqk4p/image/upload');
      // Signature must be a 40-character hex string (SHA-1)
      expect(params.signature).toMatch(/^[a-f0-9]{40}$/);
    });

    it('should validate confirmImageSchema inputs', () => {
      const valid = { publicId: `${CLOUDINARY_FOLDER}/med_${testMedicineId}_1234567890` };
      expect(confirmImageSchema.safeParse(valid).success).toBe(true);

      const invalidEmpty = { publicId: '' };
      expect(confirmImageSchema.safeParse(invalidEmpty).success).toBe(false);
    });

    it('verifyAsset should successfully confirm a valid medicine asset from Cloudinary', async () => {
      const validPublicId = `${CLOUDINARY_FOLDER}/med_${testMedicineId}_1795115522`;
      jest.spyOn(axios, 'get').mockResolvedValueOnce({
        data: {
          public_id: validPublicId,
          secure_url: `https://res.cloudinary.com/dencwqk4p/image/upload/v123/${validPublicId}.jpg`,
          resource_type: 'image',
          format: 'jpg',
          bytes: 1024 * 500, // 500 KB
          width: 800,
          height: 600,
        },
      });

      const verified = await cloudinaryService.verifyAsset(testMedicineId, validPublicId);
      expect(verified.publicId).toBe(validPublicId);
      expect(verified.format).toBe('jpg');
      expect(verified.bytes).toBe(1024 * 500);
      expect(verified.secureUrl).toContain('res.cloudinary.com');
      expect(verified.width).toBe(800);
      expect(verified.height).toBe(600);
    });

    it('verifyAsset should reject an asset belonging to another medicine', async () => {
      const anotherMedicinePublicId = `${CLOUDINARY_FOLDER}/med_99999999-8888-7777-6666-555555555555_1795115522`;

      await expect(
        cloudinaryService.verifyAsset(testMedicineId, anotherMedicinePublicId)
      ).rejects.toThrow('Asset public ID does not belong to the requested medicine');
    });

    it('verifyAsset should reject duplicate folder prefix in public ID', async () => {
      const duplicateFolderPublicId = `${CLOUDINARY_FOLDER}/${CLOUDINARY_FOLDER}/med_${testMedicineId}_1795115522`;

      await expect(
        cloudinaryService.verifyAsset(testMedicineId, duplicateFolderPublicId)
      ).rejects.toThrow('Duplicate folder prefix detected in asset public ID');
    });

    it('verifyAsset should reject an unexpected folder in public ID', async () => {
      const wrongFolderPublicId = `other_folder/med_${testMedicineId}_1795115522`;

      await expect(
        cloudinaryService.verifyAsset(testMedicineId, wrongFolderPublicId)
      ).rejects.toThrow('Asset public ID does not belong to the requested medicine');
    });

    it('verifyAsset should reject public ID with invalid non-numeric suffix', async () => {
      const invalidSuffixPublicId = `${CLOUDINARY_FOLDER}/med_${testMedicineId}_malicious_suffix`;

      await expect(
        cloudinaryService.verifyAsset(testMedicineId, invalidSuffixPublicId)
      ).rejects.toThrow('Asset public ID has an invalid format');
    });
  });
});
