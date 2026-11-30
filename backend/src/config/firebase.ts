import { initializeApp, getApps, cert, App } from 'firebase-admin/app';
import { env } from './env';
import { logger } from './logger';

let initialized = false;

/**
 * Returns the initialized Firebase Admin app instance, or null if credentials are not configured.
 */
export function getFirebaseAdmin(): App | null {
  const existingApps = getApps();
  if (existingApps.length > 0) {
    return existingApps[0];
  }

  if (initialized) {
    return null;
  }
  initialized = true;

  const projectId = env.FIREBASE_PROJECT_ID;
  const clientEmail = env.FIREBASE_CLIENT_EMAIL;
  const rawPrivateKey = env.FIREBASE_PRIVATE_KEY;

  if (!projectId || !clientEmail || !rawPrivateKey) {
    logger.warn('Firebase Admin SDK credentials not configured; Firebase Auth & FCM disabled.');
    return null;
  }

  const privateKey = rawPrivateKey.replace(/\\n/g, '\n');

  try {
    const app = initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
    });
    logger.info({ projectId }, 'Firebase Admin SDK initialized');
    return app;
  } catch (err) {
    logger.error({ err }, 'Failed to initialize Firebase Admin SDK');
    return null;
  }
}

export const firebaseAdmin = getFirebaseAdmin();
