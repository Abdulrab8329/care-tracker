/**
 * CareTracker Database Seed Script
 * =============================================================================
 * ENVIRONMENT: DEVELOPMENT ONLY
 *
 * All seeded patient profiles, medicines, schedules, and dose events are
 * STRICTLY FICTIONAL DEMONSTRATION DATA for development and UI testing.
 * =============================================================================
 */

import {
  PrismaClient,
  CaretakerRelation,
  CaretakerStatus,
  MedicineType,
  FoodInstruction,
  RecurrenceType,
  DoseStatus,
  ScheduleStatus,
  MedicineStatus,
} from '@prisma/client';

const prisma = new PrismaClient();

// Deterministic UUIDs for repeatable development seeding
const SEED_IDS = {
  userRamesh: '11111111-1111-4111-a111-111111111111',
  patientKamala: '22222222-2222-4222-a222-222222222221',
  patientRamesh: '22222222-2222-4222-a222-222222222222',
  patientKrishnan: '22222222-2222-4222-a222-222222222223',
  medMetformin: '33333333-3333-4333-a333-333333333331',
  medAmlodipine: '33333333-3333-4333-a333-333333333332',
  medAtorvastatin: '33333333-3333-4333-a333-333333333333',
  medVitaminD3: '33333333-3333-4333-a333-333333333334',
  schedMetforminMorning: '44444444-4444-4444-a444-444444444441',
  schedMetforminNight: '44444444-4444-4444-a444-444444444442',
  schedAmlodipine: '44444444-4444-4444-a444-444444444443',
  schedAtorvastatin: '44444444-4444-4444-a444-444444444444',
  schedVitaminD3: '44444444-4444-4444-a444-444444444445',
};

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Seed script aborted: Refusing to run seed script in production!');
  }

  console.log('🌱 Starting CareTracker development database seed...');

  // 1. Primary Test User: Ramesh (+919876543210)
  const userRamesh = await prisma.user.upsert({
    where: { id: SEED_IDS.userRamesh },
    update: {
      phoneE164: '+919876543210',
      name: 'Ramesh Kumar [FICTIONAL DEMO]',
    },
    create: {
      id: SEED_IDS.userRamesh,
      phoneE164: '+919876543210',
      name: 'Ramesh Kumar [FICTIONAL DEMO]',
    },
  });
  console.log(`✓ User seeded: ${userRamesh.name} (${userRamesh.phoneE164})`);

  // 2. Patients (Kamala - Mother, Ramesh - Self, Krishnan - Father)
  const patientsData = [
    {
      id: SEED_IDS.patientKamala,
      name: 'Kamala (Mother) [FICTIONAL DEMO]',
      birthYear: 1958,
      colour: '#EF4444', // Red/Coral
      timezone: 'Asia/Kolkata',
      createdByUserId: userRamesh.id,
    },
    {
      id: SEED_IDS.patientRamesh,
      name: 'Ramesh (Self) [FICTIONAL DEMO]',
      birthYear: 1985,
      colour: '#2563EB', // Blue
      timezone: 'Asia/Kolkata',
      createdByUserId: userRamesh.id,
    },
    {
      id: SEED_IDS.patientKrishnan,
      name: 'Krishnan (Father) [FICTIONAL DEMO]',
      birthYear: 1953,
      colour: '#10B981', // Green
      timezone: 'Asia/Kolkata',
      createdByUserId: userRamesh.id,
    },
  ];

  for (const p of patientsData) {
    await prisma.patient.upsert({
      where: { id: p.id },
      update: p,
      create: p,
    });
  }
  console.log(`✓ ${patientsData.length} demonstration patients seeded`);

  // 3. Caretaker Relationships
  const caretakersData = [
    {
      patientId: SEED_IDS.patientKamala,
      userId: userRamesh.id,
      relation: CaretakerRelation.MOTHER,
      status: CaretakerStatus.ACTIVE,
    },
    {
      patientId: SEED_IDS.patientRamesh,
      userId: userRamesh.id,
      relation: CaretakerRelation.SELF,
      status: CaretakerStatus.ACTIVE,
    },
    {
      patientId: SEED_IDS.patientKrishnan,
      userId: userRamesh.id,
      relation: CaretakerRelation.FATHER,
      status: CaretakerStatus.ACTIVE,
    },
  ];

  for (const c of caretakersData) {
    const existing = await prisma.patientCaretaker.findFirst({
      where: { patientId: c.patientId, userId: c.userId },
    });
    if (existing) {
      await prisma.patientCaretaker.update({
        where: { id: existing.id },
        data: c,
      });
    } else {
      await prisma.patientCaretaker.create({
        data: c,
      });
    }
  }

  // Demonstration pending invite for Kamala
  const pendingInvitePhone = '+919876543211';
  const existingPending = await prisma.patientCaretaker.findFirst({
    where: {
      patientId: SEED_IDS.patientKamala,
      invitedPhone: pendingInvitePhone,
      status: CaretakerStatus.PENDING,
    },
  });
  if (!existingPending) {
    await prisma.patientCaretaker.create({
      data: {
        patientId: SEED_IDS.patientKamala,
        invitedPhone: pendingInvitePhone,
        relation: CaretakerRelation.CAREGIVER,
        status: CaretakerStatus.PENDING,
      },
    });
  }
  console.log('✓ Caretaker relationships & pending invitations seeded');

  // 4. Device Alarm Preferences (device_patient_alarms)
  const mockDeviceId = 'mock-dev-device-001';
  for (const p of patientsData) {
    await prisma.devicePatientAlarm.upsert({
      where: {
        deviceId_patientId: {
          deviceId: mockDeviceId,
          patientId: p.id,
        },
      },
      update: { alarmsEnabled: true },
      create: {
        deviceId: mockDeviceId,
        patientId: p.id,
        alarmsEnabled: true,
      },
    });
  }
  console.log('✓ Device-specific alarm preferences seeded');

  // 5. Medicines
  const medicinesData = [
    {
      id: SEED_IDS.medMetformin,
      patientId: SEED_IDS.patientKamala,
      name: 'Metformin [FICTIONAL DEMO]',
      type: MedicineType.TABLET,
      strengthText: '500mg',
      foodInstruction: FoodInstruction.AFTER,
      prescribedBy: 'Dr. V. Raman',
      clinicName: 'Apollo Heart & Diabetes Centre',
      notes: 'Take after meals. Do not skip morning dose.',
      status: MedicineStatus.ACTIVE,
    },
    {
      id: SEED_IDS.medAmlodipine,
      patientId: SEED_IDS.patientKamala,
      name: 'Amlodipine [FICTIONAL DEMO]',
      type: MedicineType.TABLET,
      strengthText: '5mg',
      foodInstruction: FoodInstruction.BEFORE,
      prescribedBy: 'Dr. V. Raman',
      clinicName: 'Apollo Heart & Diabetes Centre',
      notes: 'For blood pressure control.',
      status: MedicineStatus.ACTIVE,
    },
    {
      id: SEED_IDS.medAtorvastatin,
      patientId: SEED_IDS.patientKamala,
      name: 'Atorvastatin [FICTIONAL DEMO]',
      type: MedicineType.TABLET,
      strengthText: '20mg',
      foodInstruction: FoodInstruction.AFTER,
      prescribedBy: 'Dr. V. Raman',
      clinicName: 'Apollo Heart & Diabetes Centre',
      notes: 'Take at bedtime.',
      status: MedicineStatus.ACTIVE,
    },
    {
      id: SEED_IDS.medVitaminD3,
      patientId: SEED_IDS.patientKrishnan,
      name: 'Vitamin D3 [FICTIONAL DEMO]',
      type: MedicineType.CAPSULE,
      strengthText: '60,000 IU',
      foodInstruction: FoodInstruction.WITH,
      prescribedBy: 'Dr. S. Nair',
      clinicName: 'Orthopedic Care Clinic',
      notes: 'Once weekly capsule with breakfast.',
      status: MedicineStatus.ACTIVE,
    },
  ];

  for (const m of medicinesData) {
    await prisma.medicine.upsert({
      where: { id: m.id },
      update: m,
      create: m,
    });
  }
  console.log(`✓ ${medicinesData.length} demonstration medicines seeded`);

  // 6. Schedules (Versioned, calendar-only start_date)
  const calendarToday = new Date();
  calendarToday.setUTCHours(0, 0, 0, 0);

  const schedulesData = [
    {
      id: SEED_IDS.schedMetforminMorning,
      medicineId: SEED_IDS.medMetformin,
      status: ScheduleStatus.ACTIVE,
      recurrenceType: RecurrenceType.DAILY,
      timeOfDay: '08:00',
      doseAmount: '1 tablet',
      slotLabel: 'Morning',
      startDate: calendarToday,
    },
    {
      id: SEED_IDS.schedMetforminNight,
      medicineId: SEED_IDS.medMetformin,
      status: ScheduleStatus.ACTIVE,
      recurrenceType: RecurrenceType.DAILY,
      timeOfDay: '20:00',
      doseAmount: '1 tablet',
      slotLabel: 'Night',
      startDate: calendarToday,
    },
    {
      id: SEED_IDS.schedAmlodipine,
      medicineId: SEED_IDS.medAmlodipine,
      status: ScheduleStatus.ACTIVE,
      recurrenceType: RecurrenceType.DAILY,
      timeOfDay: '09:00',
      doseAmount: '1 tablet',
      slotLabel: 'Morning',
      startDate: calendarToday,
    },
    {
      id: SEED_IDS.schedAtorvastatin,
      medicineId: SEED_IDS.medAtorvastatin,
      status: ScheduleStatus.ACTIVE,
      recurrenceType: RecurrenceType.DAILY,
      timeOfDay: '21:00',
      doseAmount: '1 tablet',
      slotLabel: 'Night',
      startDate: calendarToday,
    },
    {
      id: SEED_IDS.schedVitaminD3,
      medicineId: SEED_IDS.medVitaminD3,
      status: ScheduleStatus.ACTIVE,
      recurrenceType: RecurrenceType.SPECIFIC_WEEKDAYS,
      selectedWeekdays: [0], // Sunday
      timeOfDay: '10:00',
      doseAmount: '1 capsule',
      slotLabel: 'Morning',
      startDate: calendarToday,
    },
  ];

  for (const s of schedulesData) {
    await prisma.schedule.upsert({
      where: { id: s.id },
      update: s,
      create: s,
    });
  }
  console.log(`✓ ${schedulesData.length} versioned schedules seeded`);

  // 7. Dose Events for Today
  const todayMorning8 = new Date();
  todayMorning8.setHours(8, 0, 0, 0);

  const todayMorning9 = new Date();
  todayMorning9.setHours(9, 0, 0, 0);

  const todayNight20 = new Date();
  todayNight20.setHours(20, 0, 0, 0);

  const todayNight21 = new Date();
  todayNight21.setHours(21, 0, 0, 0);

  const doseEventsData = [
    {
      patientId: SEED_IDS.patientKamala,
      medicineId: SEED_IDS.medMetformin,
      scheduleId: SEED_IDS.schedMetforminMorning,
      scheduledAt: todayMorning8,
      status: DoseStatus.TAKEN,
      actedAt: new Date(todayMorning8.getTime() + 15 * 60000), // 08:15
      markedByUserId: userRamesh.id,
      markedByNameSnapshot: 'Ramesh Kumar [FICTIONAL DEMO]',
      medicineNameSnapshot: 'Metformin [FICTIONAL DEMO]',
      medicineStrengthSnapshot: '500mg',
      doseSnapshot: '1 tablet',
      foodSnapshot: 'AFTER',
      note: 'Taken after idli breakfast',
    },
    {
      patientId: SEED_IDS.patientKamala,
      medicineId: SEED_IDS.medAmlodipine,
      scheduleId: SEED_IDS.schedAmlodipine,
      scheduledAt: todayMorning9,
      status: DoseStatus.TAKEN,
      actedAt: new Date(todayMorning9.getTime() + 5 * 60000), // 09:05
      markedByUserId: userRamesh.id,
      markedByNameSnapshot: 'Ramesh Kumar [FICTIONAL DEMO]',
      medicineNameSnapshot: 'Amlodipine [FICTIONAL DEMO]',
      medicineStrengthSnapshot: '5mg',
      doseSnapshot: '1 tablet',
      foodSnapshot: 'BEFORE',
      note: 'BP was 128/82 this morning',
    },
    {
      patientId: SEED_IDS.patientKamala,
      medicineId: SEED_IDS.medMetformin,
      scheduleId: SEED_IDS.schedMetforminNight,
      scheduledAt: todayNight20,
      status: DoseStatus.UPCOMING,
      medicineNameSnapshot: 'Metformin [FICTIONAL DEMO]',
      medicineStrengthSnapshot: '500mg',
      doseSnapshot: '1 tablet',
      foodSnapshot: 'AFTER',
    },
    {
      patientId: SEED_IDS.patientKamala,
      medicineId: SEED_IDS.medAtorvastatin,
      scheduleId: SEED_IDS.schedAtorvastatin,
      scheduledAt: todayNight21,
      status: DoseStatus.UPCOMING,
      medicineNameSnapshot: 'Atorvastatin [FICTIONAL DEMO]',
      medicineStrengthSnapshot: '20mg',
      doseSnapshot: '1 tablet',
      foodSnapshot: 'AFTER',
    },
  ];

  for (const d of doseEventsData) {
    await prisma.doseEvent.upsert({
      where: {
        scheduleId_scheduledAt: {
          scheduleId: d.scheduleId,
          scheduledAt: d.scheduledAt,
        },
      },
      update: d,
      create: d,
    });
  }
  console.log(`✓ ${doseEventsData.length} demonstration dose events seeded for today`);

  console.log('✅ CareTracker development seed finished successfully.');
}

main()
  .catch((e) => {
    console.error('❌ Error during seed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
