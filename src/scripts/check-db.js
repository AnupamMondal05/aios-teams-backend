import '../config/env.js';
import { prisma } from '../config/database.js';

try {
  await prisma.$queryRaw`SELECT 1`;
  console.info('Database connectivity check passed.');
} catch (error) {
  console.error(`Database connectivity check failed (${error.name}).`);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
