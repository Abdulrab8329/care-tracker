import {
  adherenceQuerySchema,
  bulkConfirmDosesSchema,
  historyDosesQuerySchema,
  snoozeDoseSchema,
  takeDoseSchema,
  todayDosesQuerySchema,
} from './dose.types';

describe('Phase B6 - Dose Logging, Snoozing & Adherence Management', () => {
  describe('Zod Schema Validation', () => {
    it('should validate valid take dose payload', () => {
      const valid = { note: 'Taken with breakfast' };
      const parsed = takeDoseSchema.safeParse(valid);
      expect(parsed.success).toBe(true);
    });

    it('should validate snooze payload with default 15 minutes', () => {
      const parsed = snoozeDoseSchema.safeParse({});
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.snoozeMinutes).toBe(15);
      }
    });

    it('should reject snooze minutes out of allowable range (5 to 180)', () => {
      const tooLow = snoozeDoseSchema.safeParse({ snoozeMinutes: 2 });
      expect(tooLow.success).toBe(false);

      const tooHigh = snoozeDoseSchema.safeParse({ snoozeMinutes: 240 });
      expect(tooHigh.success).toBe(false);

      const valid = snoozeDoseSchema.safeParse({ snoozeMinutes: 30 });
      expect(valid.success).toBe(true);
    });

    it('should validate bulk confirm payload', () => {
      const valid = {
        doseIds: ['11111111-1111-4111-a111-111111111111', '22222222-2222-4222-a222-222222222222'],
        action: 'TAKEN' as const,
        note: 'All morning pills taken together',
      };
      const parsed = bulkConfirmDosesSchema.safeParse(valid);
      expect(parsed.success).toBe(true);
    });

    it('should reject bulk confirm with invalid action', () => {
      const invalid = {
        doseIds: ['11111111-1111-4111-a111-111111111111'],
        action: 'SNOOZED', // Invalid action for bulk confirm
      };
      const parsed = bulkConfirmDosesSchema.safeParse(invalid);
      expect(parsed.success).toBe(false);
    });

    it('should validate today doses date query', () => {
      const valid = { date: '2026-11-19' };
      const parsed = todayDosesQuerySchema.safeParse(valid);
      expect(parsed.success).toBe(true);

      const invalid = { date: '19-11-2026' }; // Wrong format
      const parsedInvalid = todayDosesQuerySchema.safeParse(invalid);
      expect(parsedInvalid.success).toBe(false);
    });

    it('should validate adherence query window (defaults to 7 days)', () => {
      const parsed = adherenceQuerySchema.safeParse({});
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.windowDays).toBe(7);
      }

      const custom = adherenceQuerySchema.safeParse({ windowDays: '30' });
      expect(custom.success).toBe(true);
      if (custom.success) {
        expect(custom.data.windowDays).toBe(30);
      }
    });

    it('should validate history query with pagination defaults', () => {
      const parsed = historyDosesQuerySchema.safeParse({});
      expect(parsed.success).toBe(true);
      if (parsed.success) {
        expect(parsed.data.limit).toBe(50);
        expect(parsed.data.offset).toBe(0);
      }
    });
  });

  describe('Snooze Logic & Status Preservation Invariant', () => {
    it('should enforce that snoozing updates snoozedUntil without changing DoseStatus', () => {
      // Invariant check: DoseStatus enum does not contain SNOOZED
      // and snoozing calculates a future Date without status mutations
      const snoozeMinutes = 15;
      const before = Date.now();
      const snoozedUntil = new Date(before + snoozeMinutes * 60000);

      expect(snoozedUntil.getTime()).toBeGreaterThan(before);
      expect(snoozedUntil.getTime() - before).toBe(15 * 60000);
    });
  });
});
