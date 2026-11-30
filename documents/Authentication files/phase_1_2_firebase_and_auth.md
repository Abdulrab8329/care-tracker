# Phases 1 & 2: Firebase Infrastructure & Google Authentication

> **Parent Index:** [phases.md](file:///c:/KrisanTec%20Mobile/CareTracker/documents/Authentication%20files/phases.md)  
> **Source Specification:** [caretracker_auth_notification_technical_spec.md](file:///c:/KrisanTec%20Mobile/CareTracker/documents/Authentication%20files/caretracker_auth_notification_technical_spec.md)  
> **Priority:** P0 (Mandatory)  
> **Status:** `Not Started`  

---

## Tracking Summary

| Phase | Title | Priority | Status |
| :--- | :--- | :--- | :--- |
| **Phase 1** | Firebase Project & Android Credentials Infrastructure | P0 (Mandatory) | `Not Started` |
| **Phase 2** | Authentication Engine — Google Sign-In + Optional Contact Phone | P0 (Mandatory) | `Not Started` |

---

## Prisma Database Schema Updates (Auth & User)

Apply these updates to `backend/prisma/schema.prisma` to support Google Sign-In, optional contact phone numbers, and multi-device FCM tokens:

```prisma
// 1. Update AuthProvider enum
enum AuthProvider {
  GOOGLE
  PHONE_OTP   // Preserved for backward compatibility with existing records
}

// 2. Update User model
model User {
  id              String       @id @default(uuid())
  email           String?      @unique @map("email")
  authProvider    AuthProvider @default(GOOGLE) @map("auth_provider")
  googleId        String?      @unique @map("google_id")
  avatarUrl       String?      @map("avatar_url")
  phoneE164       String?      @map("phone_e164") // Optional contact phone (no OTP verification)
  fcmTokens       String[]     @default([]) @map("fcm_tokens") // Multiple devices support

  // Existing relations preserved...
  patientsCreated Patient[]    @relation("PatientCreatedBy")
  caretakerOf     PatientCaretaker[]
  refreshTokens   RefreshToken[]
  auditLogs       AuditLog[]

  createdAt       DateTime     @default(now()) @map("created_at")
  updatedAt       DateTime     @updatedAt @map("updated_at")

  @@map("users")
}
```

- [ ] Update `backend/prisma/schema.prisma` with `AuthProvider` and `User` fields
- [ ] Run Prisma migration / `prisma db push` and regenerate Prisma Client

---

## Phase 1: Firebase Project & Android Credentials Infrastructure

**Objective:** Provision the free-tier Firebase Project, register Android app package, configure signing fingerprints, and install server-side credentials.

### Action Items

1. **Firebase Console Configuration:**
   - [ ] Create project `CareTracker` on [console.firebase.google.com](https://console.firebase.google.com).
   - [ ] Add an Android App with package name: `com.caretrackermobile`.
   - [ ] Generate debug & release SHA-1 and SHA-256 fingerprints via PowerShell:
     ```powershell
     cd mobile/android; ./gradlew signingReport
     ```
   - [ ] Paste the SHA-1 and SHA-256 fingerprints into Firebase Project Settings.

2. **Android Configuration Files:**
   - [ ] Download `google-services.json` from Firebase Console and place it into `mobile/android/app/google-services.json`.
   - [ ] Update `mobile/android/build.gradle`:
     ```groovy
     dependencies {
         classpath("com.google.gms:google-services:4.4.2")
     }
     ```
   - [ ] Update `mobile/android/app/build.gradle`:
     ```groovy
     apply plugin: "com.google.gms.google-services"
     ```

3. **Backend Firebase Admin SDK Setup:**
   - [ ] In Firebase Console: **Project Settings → Service Accounts → Generate new private key**.
   - [ ] Store the JSON credentials securely as environment variables on Vercel (and local `.env`):
     - `FIREBASE_PROJECT_ID`
     - `FIREBASE_CLIENT_EMAIL`
     - `FIREBASE_PRIVATE_KEY`
   - [ ] Initialize `firebase-admin` in `backend/src/config/firebase.ts`.

---

## Phase 2: Authentication Engine — Google Sign-In + Optional Contact Phone

**Objective:** Deliver instant one-tap Google Sign-In for mobile users with verified server token validation, and allow saving an optional contact phone number without OTP verification.

### Architectural Context
- **1-Tap Authentication:** Since 99% of Android devices already have an active Google Account configured, users tap **"Continue with Google"**, select their Gmail ID, and log in under 1 second.
- **Zero OTP Friction:** Eliminates SMS DLT registration/costs and Nodemailer email OTP flows.
- **Optional Contact Phone:** First-time users can optionally enter a mobile number (`phoneE164`) as a contact detail only (no OTP verification).

### Action Items

1. **Mobile Google Sign-In Library:**
   - [ ] Install `@react-native-google-signin/google-signin`.
   - [ ] Configure Web Client ID in `mobile/src/services/auth/googleAuth.ts`:
     ```ts
     GoogleSignin.configure({
       webClientId: '<FIREBASE_WEB_CLIENT_ID>.apps.googleusercontent.com',
       offlineAccess: true,
     });
     ```

2. **Mobile Login UI Overhaul (`LoginScreen.tsx`):**
   - [ ] Place a prominent **"Continue with Google"** button with official Google branding as the single, clean login entry point.
   - [ ] Wire up Google Sign-In flow on button press:
     ```ts
     await GoogleSignin.hasPlayServices();
     const signInResult = await GoogleSignin.signIn();
     const { idToken } = await GoogleSignin.getTokens();
     // Send idToken to backend:
     await authService.loginWithGoogle(idToken);
     ```
   - [ ] Remove SMS/Email OTP UI steps so elderly users only ever need 1 tap.

3. **Optional Contact Phone Prompt:**
   - [ ] For first-time users (or in Profile Settings), provide an optional **"Contact Mobile Number"** input (`phoneE164`) with a **"Skip for now"** option.
   - [ ] Save directly to the user's profile via `PATCH /v1/users/me` with **no OTP verification required**.

4. **Backend Google Auth Endpoint (`POST /v1/auth/google`):**
   - [ ] Accept `{ idToken, deviceId, fcmToken }`.
   - [ ] Verify `idToken` cryptographically with `firebase-admin.auth().verifyIdToken(idToken)`.
   - [ ] Upsert user by `email`:
     - If user exists: link `googleId`, update avatar and name, and append `fcmToken`.
     - If user is new: create user with `authProvider: 'GOOGLE'`.
   - [ ] Return standard JWT access token (15m) + refresh token (30d).

5. **Persistent Session Management:**
   - [ ] Store tokens via native `SharedPreferences` (`setItem('access_token', token)`) so sessions survive app swipe-away and phone reboot permanently until explicit logout.

---

## Verification Checklist
- [ ] Debug & release builds compile cleanly with `google-services.json`.
- [ ] Tapping "Continue with Google" returns a valid `idToken` on physical Android device.
- [ ] `POST /v1/auth/google` verifies `idToken`, creates/updates user in Neon PostgreSQL, and returns JWTs.
- [ ] Optional contact phone saves via `PATCH /v1/users/me` without OTP.
- [ ] App session persists across force-close and device reboot.
