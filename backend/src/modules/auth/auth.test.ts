import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env';
import { authenticateToken } from '../../middleware/authenticateToken';
import { AuthService } from './auth.service';
import { DevelopmentOtpProvider } from './otpProvider';

describe('Phase B3 - Authentication & Session Management', () => {
  describe('OTP Provider & Development Mode', () => {
    it('should generate fixed 123456 code in development and test environments', async () => {
      const provider = new DevelopmentOtpProvider();
      const code = await provider.generateOtp('+919876543210');
      expect(code).toBe('123456');
    });

    it('should generate a 6-digit code in production environment', async () => {
      const originalEnv = env.NODE_ENV;
      try {
        (env as any).NODE_ENV = 'production';
        const provider = new DevelopmentOtpProvider();
        const code = await provider.generateOtp('+919876543210');
        expect(code).toHaveLength(6);
        expect(code).not.toBe('');
        expect(/^\d{6}$/.test(code)).toBe(true);
      } finally {
        (env as any).NODE_ENV = originalEnv;
      }
    });
  });

  describe('JWT Access Token Generation & Middleware', () => {
    const authService = new AuthService();

    it('should generate valid 15-minute JWT access token with userId and phoneE164', () => {
      const payload = {
        userId: 'user-uuid-1234',
        phoneE164: '+919876543210',
      };

      const token = authService.generateAccessToken(payload);
      expect(typeof token).toBe('string');

      const decoded = jwt.verify(token, env.JWT_SECRET) as any;
      expect(decoded.userId).toBe(payload.userId);
      expect(decoded.phoneE164).toBe(payload.phoneE164);
      // Expiration should be within 15 minutes (900 seconds)
      expect(decoded.exp - decoded.iat).toBe(900);
    });

    it('authenticateToken middleware should attach req.user on valid Bearer token', () => {
      const token = authService.generateAccessToken({
        userId: 'test-user-id',
        phoneE164: '+919876543210',
      });

      const req: any = {
        headers: {
          authorization: `Bearer ${token}`,
        },
      };
      const res: any = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
      const next = jest.fn();

      authenticateToken(req, res, next);

      expect(next).toHaveBeenCalledTimes(1);
      expect(req.user).toEqual({
        userId: 'test-user-id',
        phoneE164: '+919876543210',
      });
      expect(res.status).not.toHaveBeenCalled();
    });

    it('authenticateToken middleware should return 401 when Authorization header is missing', () => {
      const req: any = { headers: {} };
      const res: any = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
      const next = jest.fn();

      authenticateToken(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.objectContaining({
            code: 'UNAUTHORIZED',
          }),
        })
      );
      expect(next).not.toHaveBeenCalled();
    });

    it('authenticateToken middleware should return 401 on expired token', () => {
      const expiredToken = jwt.sign(
        { userId: 'u1', phoneE164: '+919876543210' },
        env.JWT_SECRET,
        { expiresIn: '-1s' }
      );

      const req: any = {
        headers: {
          authorization: `Bearer ${expiredToken}`,
        },
      };
      const res: any = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn(),
      };
      const next = jest.fn();

      authenticateToken(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.objectContaining({
            code: 'TOKEN_EXPIRED',
          }),
        })
      );
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('Refresh Token Rotation & Reuse Detection Logic', () => {
    it('should hash tokens deterministically using SHA-256', () => {
      const authService = new AuthService();
      const rawToken = 'super-secret-refresh-token-bytes';
      const hash1 = authService.hashToken(rawToken);
      const hash2 = authService.hashToken(rawToken);

      expect(hash1).toBe(hash2);
      expect(hash1).toHaveLength(64); // SHA-256 hex digest length
      expect(hash1).toBe(
        crypto.createHash('sha256').update(rawToken).digest('hex')
      );
    });
  });
});
