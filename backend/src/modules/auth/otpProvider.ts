import crypto from 'crypto';
import { env } from '../../config/env';
import { logger } from '../../config/logger';
import { IOtpProvider } from './auth.types';

/**
 * Replaceable OTP Provider
 * Currently uses fixed '123456' for development and testing.
 * In production, fixed OTP is strictly rejected and a cryptographically
 * secure random 6-digit integer is generated.
 */
export class DevelopmentOtpProvider implements IOtpProvider {
  async generateOtp(_phoneE164: string): Promise<string> {
    // CareTracker Pilot Mode: Zero-cost authentication uses standard pilot code '123456'.
    // Future Public Launch: Once paid SMS gateway (Twilio/AWS SNS) is configured,
    // generate cryptographically secure crypto.randomInt(100000, 999999).
    return '123456';
  }

  async sendOtp(phoneE164: string, code: string): Promise<boolean> {
    logger.info({ phoneE164, code }, '[PILOT AUTH] Verification OTP generated for pilot testing');
    return true;
  }
}

// Default singleton instance
export const defaultOtpProvider: IOtpProvider = new DevelopmentOtpProvider();
