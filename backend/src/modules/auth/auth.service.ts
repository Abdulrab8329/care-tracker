import crypto from 'crypto';
import axios from 'axios';
import jwt from 'jsonwebtoken';
import { getAuth } from 'firebase-admin/auth';
import { AuthProvider, CaretakerRelation, CaretakerStatus, InvitationStatus } from '@prisma/client';
import { env } from '../../config/env';
import { firebaseAdmin } from '../../config/firebase';
import { logger } from '../../config/logger';
import { prisma } from '../../prisma/client';
import { AuthTokens, IOtpProvider, JwtUserPayload, UpdateProfileInput } from './auth.types';
import { defaultOtpProvider } from './otpProvider';
import { normalizeInvitationCode, hashInvitationCode } from '../../utils/invitationCrypto';
import { RegisterWithInviteInput } from '../invitation/invitation.schema';

export class AppError extends Error {
  constructor(
    public statusCode: number,
    message: string,
    public code?: string
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class AuthService {
  constructor(private otpProvider: IOtpProvider = defaultOtpProvider) {}

  /**
   * Generates SHA-256 hash of a string (OTP code or Refresh Token)
   */
  public hashToken(raw: string): string {
    return crypto.createHash('sha256').update(raw).digest('hex');
  }

  /**
   * Issues short-lived JWT access token (15 minutes)
   */
  public generateAccessToken(payload: JwtUserPayload): string {
    return jwt.sign(payload, env.JWT_SECRET, {
      expiresIn: '15m',
    });
  }

  /**
   * Request OTP for a normalized phone number
   */
  async requestOtp(
    phoneE164: string,
    ipAddress?: string
  ): Promise<{ message: string; expiresIn: number; debugOtp?: string }> {
    const code = await this.otpProvider.generateOtp(phoneE164);
    const codeHash = this.hashToken(code);
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes

    // Store hashed OTP
    await prisma.otpCode.create({
      data: {
        phoneE164,
        codeHash,
        expiresAt,
        ipAddress: ipAddress || null,
        attempts: 0,
      },
    });

    // Send through provider (mock in dev, SMS in prod)
    await this.otpProvider.sendOtp(phoneE164, code);

    const response: { message: string; expiresIn: number; debugOtp?: string } = {
      message: 'Verification code sent successfully',
      expiresIn: 300,
    };

    // Only expose debug code in development/test environments
    if (env.NODE_ENV === 'development' || env.NODE_ENV === 'test') {
      response.debugOtp = code;
    }

    return response;
  }

  /**
   * Verify OTP and issue token pair
   */
  async verifyOtp(
    phoneE164: string,
    code: string,
    deviceId?: string
  ): Promise<{
    user: {
      id: string;
      phoneE164: string | null;
      name: string | null;
      isPhoneVerified: boolean;
      phoneVerifiedAt: Date | null;
    };
    tokens: AuthTokens;
  }> {
    const now = new Date();

    // Find latest active, unconsumed OTP for this phone
    const otpRecord = await prisma.otpCode.findFirst({
      where: {
        phoneE164,
        consumedAt: null,
        expiresAt: { gt: now },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!otpRecord) {
      throw new AppError(400, 'Invalid or expired verification code', 'OTP_EXPIRED');
    }

    // Check maximum attempts threshold
    if (otpRecord.attempts >= 5) {
      throw new AppError(
        429,
        'Maximum verification attempts exceeded. Please request a new code.',
        'OTP_ATTEMPTS_EXCEEDED'
      );
    }

    // Verify OTP code hash
    const inputHash = this.hashToken(code);
    if (inputHash !== otpRecord.codeHash) {
      await prisma.otpCode.update({
        where: { id: otpRecord.id },
        data: { attempts: { increment: 1 } },
      });
      throw new AppError(400, 'Invalid verification code', 'INVALID_OTP');
    }

    // Mark OTP consumed to prevent replay attacks
    await prisma.otpCode.update({
      where: { id: otpRecord.id },
      data: { consumedAt: now },
    });

    // Find or create user - Successful OTP verification proves phone number ownership
    const user = await prisma.user.upsert({
      where: { phoneE164 },
      update: {
        lastLoginAt: now,
        isPhoneVerified: true,
        phoneVerifiedAt: now,
      },
      create: {
        phoneE164,
        lastLoginAt: now,
        isPhoneVerified: true,
        phoneVerifiedAt: now,
      },
      select: {
        id: true,
        phoneE164: true,
        name: true,
        isPhoneVerified: true,
        phoneVerifiedAt: true,
      },
    });

    // Generate new session family and tokens
    const familyId = crypto.randomUUID();
    const rawRefreshToken = crypto.randomBytes(40).toString('hex');
    const refreshHash = this.hashToken(rawRefreshToken);
    const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: refreshHash,
        familyId,
        deviceId: deviceId || null,
        expiresAt: refreshExpiresAt,
      },
    });

    const accessToken = this.generateAccessToken({
      userId: user.id,
      phoneE164: user.phoneE164,
    });

    return {
      user,
      tokens: {
        accessToken,
        refreshToken: rawRefreshToken,
        expiresIn: 900,
      },
    };
  }

  /**
   * Refresh Token Rotation with Token Family Reuse Detection
   */
  async refreshSession(
    rawRefreshToken: string,
    deviceId?: string
  ): Promise<AuthTokens> {
    const tokenHash = this.hashToken(rawRefreshToken);

    const tokenRecord = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!tokenRecord) {
      throw new AppError(401, 'Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }

    // REUSE DETECTION: If this token was already revoked, someone is reusing it!
    if (tokenRecord.isRevoked) {
      logger.warn(
        { familyId: tokenRecord.familyId, userId: tokenRecord.userId },
        'SECURITY ALERT: Reused refresh token detected! Revoking entire token family.'
      );
      // Invalidate the entire family session immediately
      await prisma.refreshToken.updateMany({
        where: { familyId: tokenRecord.familyId },
        data: { isRevoked: true },
      });
      throw new AppError(
        401,
        'Security violation: Refresh token reuse detected. Session has been revoked.',
        'TOKEN_REUSE_DETECTED'
      );
    }

    // Check expiration
    if (tokenRecord.expiresAt < new Date()) {
      await prisma.refreshToken.update({
        where: { id: tokenRecord.id },
        data: { isRevoked: true },
      });
      throw new AppError(401, 'Refresh token has expired', 'REFRESH_TOKEN_EXPIRED');
    }

    // Perform transactional rotation
    const newRawRefreshToken = crypto.randomBytes(40).toString('hex');
    const newRefreshHash = this.hashToken(newRawRefreshToken);
    const newExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await prisma.$transaction(async (tx) => {
      // 1. Revoke the old token
      await tx.refreshToken.update({
        where: { id: tokenRecord.id },
        data: { isRevoked: true },
      });

      // 2. Issue replacement token in the SAME family
      await tx.refreshToken.create({
        data: {
          userId: tokenRecord.userId,
          tokenHash: newRefreshHash,
          familyId: tokenRecord.familyId, // Maintains session family lineage
          deviceId: deviceId || tokenRecord.deviceId,
          expiresAt: newExpiresAt,
        },
      });
    });

    const accessToken = this.generateAccessToken({
      userId: tokenRecord.userId,
      phoneE164: tokenRecord.user.phoneE164,
      email: tokenRecord.user.email,
    });

    return {
      accessToken,
      refreshToken: newRawRefreshToken,
      expiresIn: 900,
    };
  }

  /**
   * Revoke current session family on logout and optionally remove device FCM token
   */
  async logout(rawRefreshToken: string, fcmToken?: string): Promise<{ message: string }> {
    const tokenHash = this.hashToken(rawRefreshToken);

    const tokenRecord = await prisma.refreshToken.findUnique({
      where: { tokenHash },
    });

    if (tokenRecord) {
      // Revoke the entire session family for this device session
      await prisma.refreshToken.updateMany({
        where: { familyId: tokenRecord.familyId },
        data: { isRevoked: true },
      });

      if (fcmToken?.trim()) {
        await this.removeFcmToken(tokenRecord.userId, fcmToken.trim());
      }
    }

    return { message: 'Logged out successfully' };
  }

  /**
   * Register a device FCM token for push notifications
   */
  async registerFcmToken(userId: string, fcmToken: string): Promise<{ fcmTokens: string[] }> {
    const trimmed = fcmToken.trim();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { fcmTokens: true },
    });

    if (!user) {
      throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
    }

    if (user.fcmTokens.includes(trimmed)) {
      return { fcmTokens: user.fcmTokens };
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { fcmTokens: [...user.fcmTokens, trimmed] },
      select: { fcmTokens: true },
    });

    return { fcmTokens: updated.fcmTokens };
  }

  /**
   * Remove a device FCM token (e.g. on logout or account switch)
   */
  async removeFcmToken(userId: string, fcmToken: string): Promise<{ fcmTokens: string[] }> {
    const trimmed = fcmToken.trim();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { fcmTokens: true },
    });

    if (!user) {
      return { fcmTokens: [] };
    }

    const filtered = user.fcmTokens.filter((t) => t !== trimmed);
    if (filtered.length === user.fcmTokens.length) {
      return { fcmTokens: user.fcmTokens };
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { fcmTokens: filtered },
      select: { fcmTokens: true },
    });

    return { fcmTokens: updated.fcmTokens };
  }

  /**
   * Verify Google/Firebase ID token, upsert user, and issue JWT session tokens
   */
  async loginWithGoogle(
    idToken: string,
    deviceId?: string,
    fcmToken?: string
  ): Promise<{
    user: {
      id: string;
      email: string | null;
      authProvider: AuthProvider;
      avatarUrl: string | null;
      phoneE164: string | null;
      name: string | null;
      isPhoneVerified: boolean;
      phoneVerifiedAt: Date | null;
    };
    tokens: AuthTokens;
    isNewUser: boolean;
  }> {
    let googleId: string;
    let email: string | undefined;
    let name: string | undefined;
    let avatarUrl: string | undefined;

    // 1. Try Firebase Admin ID token verification first, then fallback to Google OAuth2 tokeninfo
    let verifiedViaFirebase = false;
    if (firebaseAdmin) {
      try {
        const decoded = await getAuth(firebaseAdmin).verifyIdToken(idToken);
        googleId = decoded.firebase?.identities?.['google.com']?.[0] || decoded.uid;
        email = decoded.email;
        name = decoded.name;
        avatarUrl = decoded.picture;
        verifiedViaFirebase = true;
      } catch {
        // Fallback below for raw Google Sign-In OAuth2 idTokens
      }
    }

    if (!verifiedViaFirebase) {
      try {
        const { data } = await axios.get('https://oauth2.googleapis.com/tokeninfo', {
          params: { id_token: idToken },
          timeout: 8000,
        });

        const validIssuers = ['accounts.google.com', 'https://accounts.google.com'];
        const expectedAudience =
          process.env.GOOGLE_WEB_CLIENT_ID ||
          '233098438290-jugqq9h7dhrv2ok6onsci67l6h6r2agv.apps.googleusercontent.com';

        if (!validIssuers.includes(data.iss) || data.aud !== expectedAudience) {
          throw new AppError(401, 'Invalid Google token audience or issuer', 'INVALID_GOOGLE_TOKEN');
        }

        if (data.email_verified !== 'true' && data.email_verified !== true) {
          throw new AppError(401, 'Google email is not verified', 'UNVERIFIED_GOOGLE_EMAIL');
        }

        googleId = data.sub;
        email = data.email;
        name = data.name;
        avatarUrl = data.picture;
      } catch (err: any) {
        if (err instanceof AppError) throw err;
        logger.warn({ err: err?.message }, 'Google ID token verification failed');
        throw new AppError(401, 'Invalid or expired Google ID token', 'INVALID_GOOGLE_TOKEN');
      }
    }

    if (!email) {
      throw new AppError(400, 'Google account did not provide an email address', 'EMAIL_REQUIRED');
    }

    const now = new Date();
    const existingUser = await prisma.user.findFirst({
      where: {
        deletedAt: null,
        OR: [{ googleId: googleId! }, { email }],
      },
    });

    const isNewUser = !existingUser;

    let user;
    if (existingUser) {
      const nextFcmTokens =
        fcmToken && !existingUser.fcmTokens.includes(fcmToken)
          ? [...existingUser.fcmTokens, fcmToken]
          : existingUser.fcmTokens;

      user = await prisma.user.update({
        where: { id: existingUser.id },
        data: {
          googleId: googleId!,
          email,
          authProvider: AuthProvider.GOOGLE,
          avatarUrl: avatarUrl || existingUser.avatarUrl,
          name: existingUser.name || name || null,
          fcmTokens: nextFcmTokens,
          lastLoginAt: now,
        },
        select: {
          id: true,
          email: true,
          authProvider: true,
          avatarUrl: true,
          phoneE164: true,
          name: true,
          isPhoneVerified: true,
          phoneVerifiedAt: true,
        },
      });
    } else {
      user = await prisma.user.create({
        data: {
          email,
          googleId: googleId!,
          authProvider: AuthProvider.GOOGLE,
          avatarUrl: avatarUrl || null,
          name: name || null,
          fcmTokens: fcmToken ? [fcmToken] : [],
          lastLoginAt: now,
        },
        select: {
          id: true,
          email: true,
          authProvider: true,
          avatarUrl: true,
          phoneE164: true,
          name: true,
          isPhoneVerified: true,
          phoneVerifiedAt: true,
        },
      });
    }

    const familyId = crypto.randomUUID();
    const rawRefreshToken = crypto.randomBytes(40).toString('hex');
    const refreshHash = this.hashToken(rawRefreshToken);
    const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: refreshHash,
        familyId,
        deviceId: deviceId || null,
        expiresAt: refreshExpiresAt,
      },
    });

    const accessToken = this.generateAccessToken({
      userId: user.id,
      phoneE164: user.phoneE164,
      email: user.email,
    });

    return {
      user,
      tokens: {
        accessToken,
        refreshToken: rawRefreshToken,
        expiresIn: 900,
      },
      isNewUser,
    };
  }

  /**
   * Fetch authenticated user profile
   */
  async getMe(userId: string) {
    const user = await prisma.user.findUnique({
      where: { id: userId, deletedAt: null },
      select: {
        id: true,
        email: true,
        authProvider: true,
        avatarUrl: true,
        phoneE164: true,
        name: true,
        isPhoneVerified: true,
        phoneVerifiedAt: true,
        createdAt: true,
        lastLoginAt: true,
      },
    });

    if (!user) {
      throw new AppError(404, 'User profile not found', 'USER_NOT_FOUND');
    }

    return user;
  }

  /**
   * Update authenticated user's name and/or optional unverified contact phone
   */
  async updateProfile(userId: string, input: UpdateProfileInput) {
    const data: { name?: string; phoneE164?: string | null; isPhoneVerified?: boolean } = {};

    if (input.name !== undefined) {
      data.name = input.name.trim();
    }

    if (input.phoneE164 !== undefined) {
      if (input.phoneE164) {
        const conflict = await prisma.user.findFirst({
          where: {
            phoneE164: input.phoneE164,
            id: { not: userId },
            deletedAt: null,
          },
        });
        if (conflict) {
          throw new AppError(409, 'This phone number is already linked to another account', 'PHONE_IN_USE');
        }
      }
      data.phoneE164 = input.phoneE164;
      data.isPhoneVerified = false;
    }

    const user = await prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        email: true,
        authProvider: true,
        avatarUrl: true,
        phoneE164: true,
        name: true,
        isPhoneVerified: true,
        phoneVerifiedAt: true,
        createdAt: true,
        lastLoginAt: true,
      },
    });

    return user;
  }

  /**
   * Register a new user using an invitation code without SMS OTP.
   * Atomic operation: Validates code, marks code ACCEPTED, creates unverified user,
   * creates active PatientCaretaker link, creates session tokens, and returns payload.
   */
  async registerWithInvite(input: RegisterWithInviteInput): Promise<{
    user: {
      id: string;
      phoneE164: string | null;
      name: string | null;
      isPhoneVerified: boolean;
      phoneVerifiedAt: Date | null;
    };
    tokens: AuthTokens;
    patient: {
      id: string;
      name: string;
      colour: string;
      userRelation: CaretakerRelation;
    };
  }> {
    const { code, name, phoneE164, deviceId } = input;
    const normalized = normalizeInvitationCode(code);
    const codeHash = hashInvitationCode(normalized);
    const now = new Date();

    return await prisma.$transaction(async (tx) => {
      // 1. Atomic conditional update: prevents concurrent double-redemption
      const updateResult = await tx.patientInvitation.updateMany({
        where: {
          inviteCodeHash: codeHash,
          status: InvitationStatus.PENDING,
          expiresAt: { gt: now },
        },
        data: {
          status: InvitationStatus.ACCEPTED,
          acceptedAt: now,
        },
      });

      if (updateResult.count === 0) {
        const existing = await tx.patientInvitation.findUnique({
          where: { inviteCodeHash: codeHash },
        });

        if (!existing) {
          throw new AppError(404, 'Invitation code not found', 'INVITATION_NOT_FOUND');
        }
        if (existing.status === InvitationStatus.ACCEPTED) {
          // Idempotent recovery: If this invitation was already redeemed by THIS EXACT phone number,
          // recover gracefully and issue fresh tokens instead of throwing 409
          if (existing.acceptedByUserId) {
            const acceptedUser = await tx.user.findUnique({
              where: { id: existing.acceptedByUserId },
            });

            if (acceptedUser && acceptedUser.phoneE164 === phoneE164) {
              const familyId = crypto.randomUUID();
              const rawRefreshToken = crypto.randomBytes(40).toString('hex');
              const refreshHash = this.hashToken(rawRefreshToken);
              const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

              await tx.refreshToken.create({
                data: {
                  userId: acceptedUser.id,
                  tokenHash: refreshHash,
                  familyId,
                  deviceId: deviceId || null,
                  expiresAt: refreshExpiresAt,
                },
              });

              const accessToken = this.generateAccessToken({
                userId: acceptedUser.id,
                phoneE164: acceptedUser.phoneE164,
              });

              const patient = await tx.patient.findUniqueOrThrow({
                where: { id: existing.patientId },
              });

              return {
                user: {
                  id: acceptedUser.id,
                  phoneE164: acceptedUser.phoneE164,
                  name: acceptedUser.name,
                  isPhoneVerified: acceptedUser.isPhoneVerified,
                  phoneVerifiedAt: acceptedUser.phoneVerifiedAt,
                },
                tokens: {
                  accessToken,
                  refreshToken: rawRefreshToken,
                  expiresIn: 900,
                },
                patient: {
                  id: patient.id,
                  name: patient.name,
                  colour: patient.colour,
                  userRelation: existing.relation,
                },
              };
            }
          }

          throw new AppError(
            409,
            'This invitation code has already been redeemed',
            'INVITATION_ALREADY_USED'
          );
        }
        if (existing.status === InvitationStatus.REVOKED) {
          throw new AppError(410, 'This invitation code has been revoked', 'INVITATION_REVOKED');
        }
        if (existing.expiresAt <= now) {
          throw new AppError(410, 'This invitation code has expired', 'INVITATION_EXPIRED');
        }
        throw new AppError(409, 'Invitation code unavailable', 'INVITATION_CONFLICT');
      }

      // 2. Fetch invitation details with patient
      const invitation = await tx.patientInvitation.findUniqueOrThrow({
        where: { inviteCodeHash: codeHash },
        include: { patient: true },
      });

      // 3. Exact Phone Match Enforcement (Correction 3)
      if (invitation.invitedPhone && invitation.invitedPhone !== phoneE164) {
        throw new AppError(
          403,
          'This invitation code was sent to a different phone number',
          'INVITATION_PHONE_MISMATCH'
        );
      }

      // 4. Find or create user. New users remain isPhoneVerified = FALSE until OTP (Correction 5)
      // Existing users preserve their verification status (Correction 1)
      const existingUser = await tx.user.findUnique({
        where: { phoneE164 },
      });

      let user;
      if (existingUser) {
        user = await tx.user.update({
          where: { id: existingUser.id },
          data: {
            name: existingUser.name || name.trim(),
            lastLoginAt: now,
          },
          select: {
            id: true,
            phoneE164: true,
            name: true,
            isPhoneVerified: true,
            phoneVerifiedAt: true,
          },
        });
      } else {
        user = await tx.user.create({
          data: {
            phoneE164,
            name: name.trim(),
            isPhoneVerified: false,
            phoneVerifiedAt: null,
            lastLoginAt: now,
          },
          select: {
            id: true,
            phoneE164: true,
            name: true,
            isPhoneVerified: true,
            phoneVerifiedAt: true,
          },
        });
      }

      // Associate user with invitation record
      await tx.patientInvitation.update({
        where: { id: invitation.id },
        data: { acceptedByUserId: user.id },
      });

      // 5. Revocation Safeguard: Do NOT silently reactivate previously revoked caretakers (Correction 2)
      const existingLink = await tx.patientCaretaker.findFirst({
        where: {
          patientId: invitation.patientId,
          userId: user.id,
        },
      });

      if (existingLink) {
        if (existingLink.status === CaretakerStatus.REVOKED) {
          throw new AppError(
            403,
            'Your caretaking access for this patient was previously revoked and cannot be reactivated via invitation.',
            'CARETAKER_PREVIOUSLY_REVOKED'
          );
        }
        if (existingLink.status === CaretakerStatus.ACTIVE) {
          throw new AppError(
            400,
            'You are already an active caretaker for this patient',
            'CARETAKER_ALREADY_ACTIVE'
          );
        }
      }

      // 6. Create active PatientCaretaker relationship
      await tx.patientCaretaker.create({
        data: {
          patientId: invitation.patientId,
          userId: user.id,
          relation: invitation.relation,
          status: CaretakerStatus.ACTIVE,
        },
      });

      // 7. If deviceId provided, register default alarm setting for this patient
      if (deviceId) {
        await tx.devicePatientAlarm.upsert({
          where: {
            deviceId_patientId: {
              deviceId,
              patientId: invitation.patientId,
            },
          },
          create: {
            deviceId,
            patientId: invitation.patientId,
            alarmsEnabled: true,
          },
          update: {
            alarmsEnabled: true,
          },
        });
      }

      // 8. Session Family & Refresh Token creation (Correction 4)
      const familyId = crypto.randomUUID();
      const rawRefreshToken = crypto.randomBytes(40).toString('hex');
      const refreshHash = this.hashToken(rawRefreshToken);
      const refreshExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days

      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: refreshHash,
          familyId,
          deviceId: deviceId || null,
          expiresAt: refreshExpiresAt,
        },
      });

      const accessToken = this.generateAccessToken({
        userId: user.id,
        phoneE164: user.phoneE164,
      });

      // 9. Audit Log
      await tx.auditLog.create({
        data: {
          userId: user.id,
          patientId: invitation.patientId,
          action: 'REGISTER_WITH_INVITE',
          entityType: 'USER',
          entityId: user.id,
          metadata: {
            invitationId: invitation.id,
            relation: invitation.relation,
          },
        },
      });

      return {
        user,
        tokens: {
          accessToken,
          refreshToken: rawRefreshToken,
          expiresIn: 900,
        },
        patient: {
          id: invitation.patient.id,
          name: invitation.patient.name,
          colour: invitation.patient.colour,
          userRelation: invitation.relation,
        },
      };
    });
  }

  async deleteAccount(userId: string): Promise<{ deleted: true }> {
    await prisma.$transaction(async (tx) => {
      const ownedPatients = await tx.patient.findMany({
        where: { createdByUserId: userId },
        select: { id: true },
      });
      const ownedIds = ownedPatients.map((p) => p.id);

      if (ownedIds.length > 0) {
        await tx.doseEvent.deleteMany({ where: { patientId: { in: ownedIds } } });
        await tx.schedule.deleteMany({ where: { medicine: { patientId: { in: ownedIds } } } });
        await tx.medicine.deleteMany({ where: { patientId: { in: ownedIds } } });
        await tx.devicePatientAlarm.deleteMany({ where: { patientId: { in: ownedIds } } });
        await tx.patientCaretaker.deleteMany({ where: { patientId: { in: ownedIds } } });
        await tx.patientInvitation.deleteMany({ where: { patientId: { in: ownedIds } } });
        await tx.auditLog.deleteMany({ where: { patientId: { in: ownedIds } } });
        await tx.patient.deleteMany({ where: { id: { in: ownedIds } } });
      }

      await tx.patientInvitation.deleteMany({ where: { inviterUserId: userId } });
      await tx.patientCaretaker.deleteMany({ where: { userId } });
      await tx.refreshToken.deleteMany({ where: { userId } });
      await tx.auditLog.deleteMany({ where: { userId } });
      await tx.user.delete({ where: { id: userId } });
    });

    return { deleted: true };
  }
}

export const authService = new AuthService();
