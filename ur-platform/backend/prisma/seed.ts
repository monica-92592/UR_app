import { PrismaClient, UserRole } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  await prisma.denialReason.createMany({
    data: [
      { code: 'NMG-MED', label: 'Not medically necessary', category: 'clinical' },
      { code: 'INV-LOC', label: 'Invalid level of care', category: 'placement' },
      { code: 'DOC-INS', label: 'Insufficient documentation', category: 'documentation' },
      { code: 'AUTH-EXH', label: 'Benefit exhausted / out of contract', category: 'benefit' },
    ],
    skipDuplicates: true,
  });

  const passwordHash = await bcrypt.hash('ChangeMe!UR2026', 12);
  await prisma.user.upsert({
    where: { email: 'admin@ur.local' },
    update: {},
    create: {
      email: 'admin@ur.local',
      passwordHash,
      displayName: 'UR Admin',
      role: UserRole.ADMIN,
    },
  });

  await prisma.user.upsert({
    where: { email: 'nurse@ur.local' },
    update: {},
    create: {
      email: 'nurse@ur.local',
      passwordHash,
      displayName: 'Reviewer RN',
      role: UserRole.REVIEWER_RN,
    },
  });

  await prisma.user.upsert({
    where: { email: 'md@ur.local' },
    update: {},
    create: {
      email: 'md@ur.local',
      passwordHash: await bcrypt.hash('ChangeMe!UR2026', 12),
      displayName: 'Reviewer MD',
      role: UserRole.REVIEWER_MD,
    },
  });

  console.log('Seed complete. Dashboard logins (password ChangeMe!UR2026):');
  console.log('  admin@ur.local, nurse@ur.local, md@ur.local, readonly@ur.local');
  await prisma.user.upsert({
    where: { email: 'readonly@ur.local' },
    update: {},
    create: {
      email: 'readonly@ur.local',
      passwordHash: await bcrypt.hash('ChangeMe!UR2026', 12),
      displayName: 'Read Only',
      role: UserRole.READ_ONLY,
    },
  });

  console.log('Create a platform via POST /api/v1/platforms with admin JWT to obtain API keys.');
}

main()
  .then(() => prisma.$disconnect())
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
