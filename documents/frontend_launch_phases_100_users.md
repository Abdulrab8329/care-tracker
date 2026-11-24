# CareTracker Mobile — Frontend Implementation Plan (100 Users Pilot)

> **Notice:** The comprehensive master full-stack roadmap (Mobile + Backend + Database) is located at [`phases.md`](file:///c:/KrisanTec%20Mobile/CareTracker/phases.md) in the project root. This document serves as the frontend-specific deep-dive reference for [`mobile/`](file:///c:/KrisanTec%20Mobile/CareTracker/mobile).

**Target Platform:** Android First (Bare React Native CLI v0.88.1, React 19)  
**Target Milestone:** 100 Daily Active Users Pilot Launch  
**Design System:** Primary Blue (`#2563EB`), Light Blue (`#EFF6FF`), Slate Background (`#F8FAFC`)  
**Scope:** Strictly Frontend (`mobile/`) — UI, Local Alarms, Offline State, API Client Integration  

---

## 1. Executive Summary & Design System

### 1.1 Color Palette & Theme Tokens
- **Primary Blue:** `#2563EB` (Action buttons, active tabs, brand headers)
- **Primary Pressed:** `#1D4ED8`
- **Light Blue / Surface Soft:** `#EFF6FF` (Selected chips, soft badges)
- **Background:** `#F8FAFC` (App scaffold background)
- **Card Background:** `#FFFFFF` (Surface elevation)
- **Border:** `#E2E8F0` (Card borders, dividers)
- **Main Text:** `#1E293B` (Headings, primary labels)
- **Secondary Text:** `#64748B` (Subtitles, metadata, timestamps)
- **Muted Text:** `#94A3B8` (Placeholders, disabled text)

### 1.2 Status Indicators (Color + Icon + Label)
- **Taken:** `#16A34A` (Green) + Checkmark
- **Due Now:** `#2563EB` (Primary Blue) / `#D97706` (Amber) + Clock
- **Warning / Late:** `#D97706` (Amber) + Alert Circle
- **Missed:** `#DC2626` (Red) + X Circle
- **Skipped:** `#64748B` (Muted Slate) + Minus Circle
- **Upcoming:** `#64748B` (Slate) + Calendar

### 1.3 Patient Color Avatars (Safe From Status Colors)
- `#6C5CE7` (Purple) · `#FF7A59` (Coral) · `#00A6A6` (Teal) · `#E84393` (Pink) · `#0284C7` (Sky Blue) · `#8D6E63` (Brown)

---

## 2. Architecture & Service Decoupling

Screens never call storage or network APIs directly. They consume custom domain hooks from `features/`, which call decoupled abstractions from `services/`:

```
mobile/src/
├── app/                        # App root, Navigation stacks, Global Providers
├── components/                 # Reusable UI kit (Buttons >= 48dp, Cards, Badges)
├── theme/                      # Blue design system tokens, typography, spacing
├── features/                   # auth, patients, medicines, doses, adherence
├── store/                      # Zustand stores (useAuthStore, usePatientStore, etc.)
├── services/                   # api/ (Axios + interceptors), storage/ (MMKV), notifications/
├── utils/                      # date-fns (Asia/Kolkata), schedule math, deterministic hashing
└── types/                      # TypeScript definitions matching Prisma backend schema
```

---

## 3. Frontend Implementation Phases Coordinated with `phases.md`

1. **Phase 0:** Project setup, Inter typography, Blue theme tokens, Navigation skeleton.
2. **Phase 1:** Android Alarm Spike: exact alarms, reboot receiver, notification actions, OEM matrix.
3. **Phase 2:** Phone number entry (+91), 6-digit OTP screen, Keychain token storage, 401 interceptor.
4. **Phase 3:** Patient profile switcher, Add/Edit profile, Caretaker invite UI, alarms toggle.
5. **Phase 4:** Medicine list, Add/Edit form, complex recurrence schedule builder, discontinue flow.
6. **Phase 5:** 4-day rolling window sync, local alarm scheduling with patient-isolated grouping.
7. **Phase 6:** Today screen, "Due Now" grouped dose card, "Take All" button, offline mutation queue.
8. **Phase 7:** Adherence history calendar, multi-patient caretaker family dashboard, doctor report.
9. **Phase 8:** Alarm health diagnostics screen, OEM battery optimization guides, compliance screens.
10. **Phase 9:** Signed release APK/AAB build, ProGuard/R8 verification, Sentry crash reporting.
11. **Phase 10:** Production pilot rollout with 100 real families.
