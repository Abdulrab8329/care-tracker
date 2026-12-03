import { Router } from 'express';

const router = Router();

const baseStyles = `
  body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; line-height: 1.6; color: #1e293b; background: #f8fafc; margin: 0; padding: 20px; }
  .wrap { max-width: 760px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 14px; padding: 24px; }
  h1 { font-size: 24px; margin: 0 0 6px; color: #0f172a; }
  h2 { font-size: 17px; margin: 22px 0 8px; color: #1d4ed8; }
  p, li { font-size: 15px; color: #334155; }
  ul { padding-left: 20px; }
  .meta { font-size: 13px; color: #64748b; margin-bottom: 18px; }
  .alert { background: #fef2f2; border-left: 4px solid #dc2626; padding: 12px 14px; border-radius: 6px; margin: 14px 0; color: #7f1d1d; font-size: 14px; }
  .footer { margin-top: 28px; padding-top: 14px; border-top: 1px solid #e2e8f0; font-size: 13px; color: #64748b; }
  a { color: #2563eb; }
`;

const privacyHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CareTracker — Privacy Policy</title>
  <style>${baseStyles}</style>
</head>
<body>
  <div class="wrap">
    <h1>Privacy Policy</h1>
    <div class="meta">CareTracker (MedTracker) • Effective: December 2026</div>

    <h2>1. Developer & Mission</h2>
    <p>CareTracker is developed by <strong>Mohammed Abdul Rab</strong> (Individual Developer) as a free-of-cost application to help families and humanity manage daily medication reminders and caretaking.</p>
    <p>For privacy questions or data deletion requests, contact: <a href="mailto:caretracker.support@gmail.com">caretracker.support@gmail.com</a>.</p>

    <h2>2. Data Collected & Purpose</h2>
    <ul>
      <li><strong>Google Sign-In Information:</strong> Name, email address, profile avatar, and Google ID used to authenticate your account and connect family invitations.</li>
      <li><strong>Family & Medication Records:</strong> Patient profile name, optional birth year/age, relationship, medicine names, strengths, dosages, schedules, optional medicine photos, and dose logs (taken, skipped, missed) to power reminders and family adherence tracking.</li>
      <li><strong>Notification Tokens & Optional Contact Phone:</strong> Firebase Cloud Messaging (FCM) device tokens to deliver caretaker skip/missed-dose alerts, and an optional unverified contact phone number for family calling.</li>
    </ul>

    <h2>3. Children & Family Profiles</h2>
    <p>CareTracker accounts are intended for users aged <strong>13 and older</strong> (parents and caretakers). Children under 13 cannot create accounts directly. However, parents or legal guardians may create and manage medication reminder profiles for their minor children within their own adult account.</p>

    <h2>4. Affiliate Links & Third-Party Privacy</h2>
    <p>CareTracker may display optional affiliate links to official, reputed pharmacy or medicine brands so users can conveniently purchase medicines and voluntarily support the app at no extra cost.</p>
    <p><strong>Your health data and personal information are NEVER sold, NEVER used for behavioral advertising, and NEVER shared with affiliate partners.</strong> Data is shared only with:</p>
    <ul>
      <li>Family members and caretakers you explicitly invite or connect with.</li>
      <li>Essential cloud infrastructure providers over encrypted HTTPS: Google Identity Services (Auth), Firebase Cloud Messaging (Push), Neon PostgreSQL (Database), and Vercel (API Hosting).</li>
    </ul>

    <h2>5. Data Retention & Account Deletion</h2>
    <p>We retain your medication and adherence records while your account is active. You may request complete deletion of your account and all associated medical records at any time by emailing <a href="mailto:caretracker.support@gmail.com">caretracker.support@gmail.com</a> from your registered email address.</p>

    <div class="footer">CareTracker • Developed by Mohammed Abdul Rab • <a href="/terms">Terms & Conditions</a></div>
  </div>
</body>
</html>`;

const termsHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>CareTracker — Terms & Conditions</title>
  <style>${baseStyles}</style>
</head>
<body>
  <div class="wrap">
    <h1>Terms & Conditions</h1>
    <div class="meta">CareTracker (MedTracker) • Effective: December 2026</div>

    <div class="alert">
      <strong>Important Medical Disclaimer:</strong> CareTracker is a medication reminder and tracking tool only. It is <strong>NOT</strong> a medical device and does not provide medical advice, diagnosis, or treatment.
    </div>

    <h2>1. Free Service & Affiliate Disclosure</h2>
    <p>CareTracker is developed by <strong>Mohammed Abdul Rab</strong> and provided free of cost to help families and humanity. Optional affiliate links to official, reputed medicine brands or pharmacies may appear to help support server and maintenance costs. Any purchases made on third-party sites are governed solely by those merchants' terms and privacy policies and require valid doctor prescriptions where applicable by law.</p>

    <h2>2. User, Parent & Caretaker Responsibility</h2>
    <p>Users, parents, and caretakers are solely responsible for verifying all prescriptions, dosages, and schedules with a qualified physician or pharmacist before starting, stopping, or changing any medication.</p>

    <h2>3. Device & Alarm Limitations</h2>
    <p>Alarms and push notifications depend on your phone's operating system, battery optimization settings, network connectivity, and permissions. CareTracker must not be relied upon for life-critical or emergency medical interventions.</p>

    <h2>4. Account Eligibility & Invite Consent</h2>
    <p>You must be at least <strong>13 years old</strong> to hold an account. You are responsible for keeping your Google account secure and only inviting trusted family members or caretakers to view or manage patient schedules.</p>

    <h2>5. Limitation of Liability & Governing Law</h2>
    <p>To the maximum extent permitted by law, CareTracker and its developer are not liable for missed doses, device/OS notification delays, or third-party pharmacy purchases. These Terms are governed by the laws of <strong>India</strong>.</p>

    <div class="footer">CareTracker • Developed by Mohammed Abdul Rab • <a href="/privacy">Privacy Policy</a></div>
  </div>
</body>
</html>`;

router.get('/privacy', (_req, res) => {
  res.type('html').status(200).send(privacyHtml);
});

router.get('/terms', (_req, res) => {
  res.type('html').status(200).send(termsHtml);
});

export const legalRoutes = router;
