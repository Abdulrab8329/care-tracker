import { prisma } from '../src/prisma';

async function main() {
  const users = await prisma.user.findMany({
    select: { id: true, name: true, phoneE164: true },
  });
  console.log('=== USERS ===');
  console.log(JSON.stringify(users, null, 2));

  const patients = await prisma.patient.findMany({
    select: { id: true, name: true, createdByUserId: true },
  });
  console.log('=== PATIENTS ===');
  console.log(JSON.stringify(patients, null, 2));
}

main().finally(() => prisma.$disconnect());
