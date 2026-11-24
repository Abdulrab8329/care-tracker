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
    if (env.NODE_ENV === 'development' || env.NODE_ENV === 'test') {
      return '123456';
    }

    // Production: Cryptographically secure 6-digit code
    const randomInt = crypto.randomInt(100000, 999999);
    return randomInt.toString();
  }

  async sendOtp(phoneE164: string, code: string): Promise<boolean> {
    if (env.NODE_ENV === 'development' || env.NODE_ENV === 'test') {
      logger.info({ phoneE164, code }, '[DEV AUTH] Mock SMS OTP generated for development');
      return true;
    }

    // In production, an external SMS provider (e.g., Twilio/AWS SNS) would be invoked here.
    logger.warn({ phoneE164 }, 'SMS gateway provider not yet configured for production');
    return true;
  }
}

// Default singleton instance
export const defaultOtpProvider: IOtpProvider = new DevelopmentOtpProvider();
