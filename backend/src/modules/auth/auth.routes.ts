import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { asyncHandler } from '../../middleware/asyncHandler';
import { authenticateToken } from '../../middleware/authenticateToken';
import { authController } from './auth.controller';

const router = Router();

// Rate limiter for OTP requests: 5 requests per 10 minutes per IP/phone
const otpRateLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many OTP requests. Please wait a few minutes before trying again.',
    },
  },
});

// Rate limiter for invitation registration & validation: 10 requests per 15 minutes per IP
const inviteRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: {
      code: 'RATE_LIMIT_EXCEEDED',
      message: 'Too many registration attempts. Please wait a few minutes before trying again.',
    },
  },
});

router.post(
  '/request-otp',
  otpRateLimiter,
  asyncHandler((req, res) => authController.requestOtp(req, res))
);

router.post(
  '/verify-otp',
  asyncHandler((req, res) => authController.verifyOtp(req, res))
);

router.post(
  '/google',
  asyncHandler((req, res) => authController.googleLogin(req, res))
);

router.post(
  '/register-with-invite',
  inviteRateLimiter,
  asyncHandler((req, res) => authController.registerWithInvite(req, res))
);

router.post(
  '/refresh',
  asyncHandler((req, res) => authController.refresh(req, res))
);

router.post(
  '/logout',
  asyncHandler((req, res) => authController.logout(req, res))
);

router.get(
  '/me',
  authenticateToken,
  asyncHandler((req, res) => authController.getMe(req, res))
);

router.patch(
  '/profile',
  authenticateToken,
  asyncHandler((req, res) => authController.updateProfile(req, res))
);

export const authRoutes = router;
