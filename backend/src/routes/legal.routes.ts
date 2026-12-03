import { Router } from 'express';

const router = Router();

const SUPPORT_EMAIL = 'abdulrabansari53@gmail.com';

const shieldSvg = `<svg width="26" height="26" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M12 2L4 5.5V11.5C4 16.8 7.4 21.6 12 23C16.6 21.6 20 16.8 20 11.5V5.5L12 2Z" fill="url(#ctGrad)"/><path d="M12 7.5V15.5M8 11.5H16" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round"/><defs><linearGradient id="ctGrad" x1="4" y1="2" x2="20" y2="23" gradientUnits="userSpaceOnUse"><stop stop-color="#1D4ED8"/><stop offset="1" stop-color="#0D9488"/></linearGradient></defs></svg>`;

const baseStyles = `
  * { box-sizing: border-box; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    line-height: 1.65; color: #1e293b; margin: 0; padding: 28px 16px 48px;
    background-color: #f4f7fb;
    background-image:
      radial-gradient(at 10% 10%, #eef4ff 0px, transparent 55%),
      radial-gradient(at 90% 15%, #e6f7f5 0px, transparent 50%),
      radial-gradient(#cbd5e1 1px, transparent 1px);
    background-size: 100% 100%, 100% 100%, 24px 24px;
  }
  .card {
    max-width: 780px; margin: 0 auto; background: #ffffff;
    border: 1px solid #e2e8f0; border-radius: 20px; overflow: hidden;
    box-shadow: 0 18px 40px -18px rgba(15, 23, 42, 0.14);
  }
  .accent-bar { height: 4px; background: linear-gradient(90deg, #1d4ed8, #0d9488); }
  .inner { padding: 28px 28px 24px; }
  .header {
    display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between;
    gap: 16px; padding-bottom: 20px; border-bottom: 1px solid #e2e8f0;
  }
  .brand { display: flex; align-items: center; gap: 12px; }
  .brand-icon {
    width: 46px; height: 46px; border-radius: 12px; background: #eff6ff;
    border: 1px solid #dbeafe; display: flex; align-items: center; justify-content: center;
  }
  h1 { font-size: 22px; margin: 0; color: #0f172a; letter-spacing: -0.02em; }
  .eff-badge {
    display: inline-block; margin-top: 4px; font-size: 12px; font-weight: 600;
    color: #475569; background: #f1f5f9; padding: 2px 10px; border-radius: 999px;
  }
  .tabs {
    display: inline-flex; background: #f1f5f9; padding: 4px; border-radius: 999px;
    border: 1px solid #e2e8f0; gap: 4px;
  }
  .tab {
    text-decoration: none; font-size: 13px; font-weight: 600; color: #475569;
    padding: 6px 14px; border-radius: 999px; transition: all 0.15s ease;
  }
  .tab.active {
    background: #ffffff; color: #1d4ed8;
    box-shadow: 0 1px 3px rgba(15, 23, 42, 0.1);
  }
  .trust-strip {
    display: flex; flex-wrap: wrap; gap: 8px; margin: 18px 0 22px;
  }
  .trust-pill {
    font-size: 12px; font-weight: 600; color: #0f766e; background: #f0fdfa;
    border: 1px solid #ccfbf1; padding: 5px 12px; border-radius: 999px;
  }
  h2 {
    display: flex; align-items: center; gap: 10px; font-size: 17px;
    margin: 24px 0 10px; color: #0f172a;
  }
  .sec-num {
    font-size: 12px; font-weight: 700; color: #1d4ed8; background: #eff6ff;
    border: 1px solid #dbeafe; padding: 2px 8px; border-radius: 999px;
  }
  p, li { font-size: 15px; color: #334155; margin: 8px 0; }
  ul { padding-left: 20px; margin: 8px 0; }
  li { margin-bottom: 6px; }
  .alert {
    background: #fef2f2; border: 1px solid #fecaca; border-left: 4px solid #dc2626;
    padding: 14px 16px; border-radius: 10px; margin: 16px 0; color: #7f1d1d; font-size: 14px;
  }
  a.link { color: #1d4ed8; font-weight: 600; text-decoration: none; }
  a.link:hover { text-decoration: underline; }
  .footer {
    margin-top: 28px; padding-top: 16px; border-top: 1px solid #e2e8f0;
    display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center;
    gap: 10px; font-size: 13px; color: #64748b;
  }
  .footer-badge {
    background: #f8fafc; border: 1px solid #e2e8f0; padding: 4px 12px;
    border-radius: 999px; font-weight: 600; color: #475569;
  }
  @media (max-width: 600px) {
    .inner { padding: 20px 18px; }
    h1 { font-size: 20px; }
  }
`;

function renderPage(opts: {
  title: string;
  active: 'privacy' | 'terms';
  badges: string[];
  body: string;
}): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>MedTracker — ${opts.title}</title>
  <style>${baseStyles}</style>
</head>
<body>
  <div class="card">
    <div class="accent-bar"></div>
    <div class="inner">
      <div class="header">
        <div class="brand">
          <div class="brand-icon">${shieldSvg}</div>
          <div>
            <h1>${opts.title}</h1>
            <span class="eff-badge">MedTracker • Effective: December 2026</span>
          </div>
        </div>
        <nav class="tabs" aria-label="Legal Navigation">
          <a class="tab ${opts.active === 'privacy' ? 'active' : ''}" href="/privacy">Privacy Policy</a>
          <a class="tab ${opts.active === 'terms' ? 'active' : ''}" href="/terms">Terms &amp; Conditions</a>
        </nav>
      </div>

      <div class="trust-strip">
        ${opts.badges.map((b) => `<span class="trust-pill">✓ ${b}</span>`).join('')}
      </div>

      ${opts.body}

      <div class="footer">
        <span class="footer-badge">MedTracker • Crafted by Mohammed Abdul Rab</span>
        <span>Support: <a class="link" href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a></span>
      </div>
    </div>
  </div>
</body>
</html>`;
}

const privacyHtml = renderPage({
  title: 'Privacy Policy',
  active: 'privacy',
  badges: ['Zero Data Sold', 'Encrypted HTTPS', 'Family-Controlled'],
  body: `
    <h2><span class="sec-num">01</span> Developer &amp; Mission</h2>
    <p>MedTracker is developed by <strong>Mohammed Abdul Rab</strong> (Individual Developer) as a free-of-cost application to help families and humanity manage daily medication reminders and caretaking.</p>
    <p>For privacy questions or data deletion requests, contact: <a class="link" href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a>.</p>

    <h2><span class="sec-num">02</span> Data Collected &amp; Purpose</h2>
    <ul>
      <li><strong>Google Sign-In Information:</strong> Name, email address, profile avatar, and Google ID used to authenticate your account and connect family invitations.</li>
      <li><strong>Family &amp; Medication Records:</strong> Patient profile name, optional birth year/age, relationship, medicine names, strengths, dosages, schedules, optional medicine photos, and dose logs (taken, skipped, missed) to power reminders and family adherence tracking.</li>
      <li><strong>Notification Tokens &amp; Optional Contact Phone:</strong> Firebase Cloud Messaging (FCM) device tokens to deliver caretaker skip/missed-dose alerts, and an optional unverified contact phone number for family calling.</li>
    </ul>

    <h2><span class="sec-num">03</span> Children &amp; Family Profiles</h2>
    <p>MedTracker accounts are intended for users aged <strong>13 and older</strong> (parents and caretakers). Children under 13 cannot create accounts directly. However, parents or legal guardians may create and manage medication reminder profiles for their minor children within their own adult account.</p>

    <h2><span class="sec-num">04</span> Affiliate Links &amp; Third-Party Privacy</h2>
    <p>MedTracker may display optional affiliate links to official, reputed pharmacy or medicine brands so users can conveniently purchase medicines and voluntarily support the app at no extra cost.</p>
    <p><strong>Your health data and personal information are NEVER sold, NEVER used for behavioral advertising, and NEVER shared with affiliate partners.</strong> Data is shared only with:</p>
    <ul>
      <li>Family members and caretakers you explicitly invite or connect with.</li>
      <li>Essential cloud infrastructure providers over encrypted HTTPS: Google Identity Services (Auth), Firebase Cloud Messaging (Push), Neon PostgreSQL (Database), and Vercel (API Hosting).</li>
    </ul>

    <h2><span class="sec-num">05</span> Data Retention &amp; Account Deletion</h2>
    <p>We retain your medication and adherence records while your account is active. You may delete your account and all associated medical records directly inside the app (<strong>Profile → Delete Account</strong>) or by emailing <a class="link" href="mailto:${SUPPORT_EMAIL}">${SUPPORT_EMAIL}</a> from your registered email address.</p>
  `,
});

const termsHtml = renderPage({
  title: 'Terms & Conditions',
  active: 'terms',
  badges: ['Reminder Tool Only', '100% Free Forever', 'Doctor-Verified Care'],
  body: `
    <div class="alert">
      <strong>Important Medical Disclaimer:</strong> MedTracker is a medication reminder and tracking tool only. It is <strong>NOT</strong> a medical device and does not provide medical advice, diagnosis, or treatment.
    </div>

    <h2><span class="sec-num">01</span> Free Service &amp; Affiliate Disclosure</h2>
    <p>MedTracker is developed by <strong>Mohammed Abdul Rab</strong> and provided free of cost to help families and humanity. Optional affiliate links to official, reputed medicine brands or pharmacies may appear to help support server and maintenance costs. Any purchases made on third-party sites are governed solely by those merchants' terms and privacy policies and require valid doctor prescriptions where applicable by law.</p>

    <h2><span class="sec-num">02</span> User, Parent &amp; Caretaker Responsibility</h2>
    <p>Users, parents, and caretakers are solely responsible for verifying all prescriptions, dosages, and schedules with a qualified physician or pharmacist before starting, stopping, or changing any medication.</p>

    <h2><span class="sec-num">03</span> Device &amp; Alarm Limitations</h2>
    <p>Alarms and push notifications depend on your phone's operating system, battery optimization settings, network connectivity, and permissions. MedTracker must not be relied upon for life-critical or emergency medical interventions.</p>

    <h2><span class="sec-num">04</span> Account Eligibility &amp; Invite Consent</h2>
    <p>You must be at least <strong>13 years old</strong> to hold an account. You are responsible for keeping your Google account secure and only inviting trusted family members or caretakers to view or manage patient schedules.</p>

    <h2><span class="sec-num">05</span> Limitation of Liability &amp; Governing Law</h2>
    <p>To the maximum extent permitted by law, MedTracker and its developer are not liable for missed doses, device/OS notification delays, or third-party pharmacy purchases. These Terms are governed by the laws of <strong>India</strong>.</p>
  `,
});

router.get('/privacy', (_req, res) => {
  res.type('html').status(200).send(privacyHtml);
});

router.get('/terms', (_req, res) => {
  res.type('html').status(200).send(termsHtml);
});

export const legalRoutes = router;
