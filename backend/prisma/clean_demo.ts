import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

const DEMO_PATIENT_IDS = [
  '22222222-2222-4222-a222-222222222221', // Kamala (Mother) [FICTIONAL DEMO]
  '22222222-2222-4222-a222-222222222222', // Ramesh (Self) [FICTIONAL DEMO]
  '22222222-2222-4222-a222-222222222223', // Krishnan (Father) [FICTIONAL DEMO]
];

const DEMO_MEDICINE_IDS = [
  '33333333-3333-4333-a333-333333333331',
  '33333333-3333-4333-a333-333333333332',
  '33333333-3333-4333-a333-333333333333',
  '33333333-3333-4333-a333-333333333334',
];

const DEMO_SCHEDULE_IDS = [
  '44444444-4444-4444-a444-444444444441',
  '44444444-4444-4444-a444-444444444442',
  '44444444-4444-4444-a444-444444444443',
  '44444444-4444-4444-a444-444444444444',
  '44444444-4444-4444-a444-444444444445',
];

async function main() {
  console.log('🧹 Purging fictional demo data from PostgreSQL via atomic transaction...');

  const result = await prisma.$transaction(async (tx) => {
    const doses = await tx.doseEvent.deleteMany({
      where: { patientId: { in: DEMO_PATIENT_IDS } },
    });

    const schedules = await tx.schedule.deleteMany({
      where: {
        OR: [
          { id: { in: DEMO_SCHEDULE_IDS } },
          { medicineId: { in: DEMO_MEDICINE_IDS } },
          { medicine: { patientId: { in: DEMO_PATIENT_IDS } } },
        ],
      },
    });

    const medicines = await tx.medicine.deleteMany({
      where: {
        OR: [
          { id: { in: DEMO_MEDICINE_IDS } },
          { patientId: { in: DEMO_PATIENT_IDS } },
        ],
      },
    });

    const caretakers = await tx.patientCaretaker.deleteMany({
      where: { patientId: { in: DEMO_PATIENT_IDS } },
    });

    const alarms = await tx.devicePatientAlarm.deleteMany({
      where: { patientId: { in: DEMO_PATIENT_IDS } },
    });

    const patients = await tx.patient.deleteMany({
      where: { id: { in: DEMO_PATIENT_IDS } },
    });

    return {
      deletedDosesCount: doses.count,
      deletedSchedulesCount: schedules.count,
      deletedMedicinesCount: medicines.count,
      deletedCaretakersCount: caretakers.count,
      deletedAlarmsCount: alarms.count,
      deletedPatientsCount: patients.count,
    };
  });

  console.log('✅ Purge complete:', result);
}

main()
  .catch((e) => {
    console.error('❌ Error during cleanup:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
