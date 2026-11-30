import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';

export const GOOGLE_WEB_CLIENT_ID =
  '233098438290-jugqq9h7dhrv2ok6onsci67l6h6r2agv.apps.googleusercontent.com';

let configured = false;

export function configureGoogleSignIn(): void {
  if (configured) return;
  GoogleSignin.configure({
    webClientId: GOOGLE_WEB_CLIENT_ID,
    offlineAccess: true,
  });
  configured = true;
}

export async function signInWithGoogle(): Promise<{ idToken: string }> {
  configureGoogleSignIn();
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

  const response = await GoogleSignin.signIn();
  if (response.type === 'cancelled') {
    const err = new Error('Google Sign-In was cancelled');
    (err as any).code = statusCodes.SIGN_IN_CANCELLED;
    throw err;
  }

  let idToken = response.data?.idToken ?? null;
  if (!idToken) {
    const tokens = await GoogleSignin.getTokens();
    idToken = tokens.idToken;
  }

  if (!idToken) {
    throw new Error('Failed to obtain Google ID token');
  }

  return { idToken };
}

export async function signOutFromGoogle(): Promise<void> {
  try {
    configureGoogleSignIn();
    await GoogleSignin.signOut();
  } catch {
    // Ignore if user wasn't signed in with Google
  }
}
