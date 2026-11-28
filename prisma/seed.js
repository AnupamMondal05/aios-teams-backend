import bcrypt from 'bcryptjs';
import { Buffer } from 'node:buffer';
import { PrismaClient, TeamRole } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const { SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, SEED_ADMIN_NAME, SEED_TEAM_NAME } = process.env;

  if (!SEED_ADMIN_EMAIL && !SEED_ADMIN_PASSWORD && !SEED_ADMIN_NAME && !SEED_TEAM_NAME) {
    console.info('No seed account configured; skipping seed data.');
    return;
  }

  if (!SEED_ADMIN_EMAIL || !SEED_ADMIN_PASSWORD || !SEED_ADMIN_NAME || !SEED_TEAM_NAME) {
    throw new Error('Set SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, SEED_ADMIN_NAME, and SEED_TEAM_NAME together.');
  }
  if (
    SEED_ADMIN_PASSWORD.length < 12 ||
    Buffer.byteLength(SEED_ADMIN_PASSWORD, 'utf8') > 72
  ) {
    throw new Error('SEED_ADMIN_PASSWORD must be at least 12 characters and at most 72 UTF-8 bytes.');
  }

  const email = SEED_ADMIN_EMAIL.trim().toLowerCase();
  const passwordHash = await bcrypt.hash(SEED_ADMIN_PASSWORD, 12);

  await prisma.$transaction(async (tx) => {
    const user = await tx.user.upsert({
      where: { email },
      update: { name: SEED_ADMIN_NAME, passwordHash },
      create: { email, name: SEED_ADMIN_NAME, passwordHash }
    });

    let team = await tx.team.findFirst({
      where: { name: SEED_TEAM_NAME, createdById: user.id }
    });

    if (!team) {
      team = await tx.team.create({
        data: { name: SEED_TEAM_NAME, createdById: user.id }
      });
    }

    await tx.teamMember.upsert({
      where: { teamId_userId: { teamId: team.id, userId: user.id } },
      update: { role: TeamRole.ADMIN },
      create: { teamId: team.id, userId: user.id, role: TeamRole.ADMIN }
    });
  });

  console.info('Seed account and team are ready.');
}

main()
  .catch((error) => {
    console.error(`Seed failed (${error.name}).`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
