/**
 * Seeds the curated sample project catalog and (optionally) an administrator account.
 *   npm run db:seed
 * Safe to run repeatedly: projects are upserted by slug.
 * The admin is created only when ADMIN_EMAIL and ADMIN_PASSWORD are set in the environment.
 */
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { SEED_PROJECTS } from './seed-projects';

const prisma = new PrismaClient();

function slugify(title: string) {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
}

async function main() {
  for (const project of SEED_PROJECTS) {
    const slug = `curated-${slugify(project.title)}`;
    await prisma.project.upsert({
      where: { slug },
      update: { ...project, source: 'CURATED', ownerId: null, accepted: true },
      create: { ...project, slug, source: 'CURATED', ownerId: null, accepted: true },
    });
  }
  console.log(`[seed] upserted ${SEED_PROJECTS.length} curated sample projects`);

  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (email && password) {
    if (password.length < 8) throw new Error('ADMIN_PASSWORD must be at least 8 characters');
    const existing = await prisma.user.findUnique({ where: { email }, select: { role: true } });
    if (existing?.role === 'ADMIN') {
      console.log(`[seed] administrator account already exists: ${email}`);
    } else if (existing) {
      // Someone registered this address before seeding; promoting it would hand them admin rights.
      console.warn(`[seed] WARNING: ${email} already belongs to a non-admin account. It was not promoted; choose another ADMIN_EMAIL.`);
    } else {
      await prisma.user.create({
        data: {
          email,
          name: process.env.ADMIN_NAME?.trim() || 'Administrator',
          passwordHash: await bcrypt.hash(password, 12),
          role: 'ADMIN',
          profile: { create: { onboardingCompleted: true } },
        },
      });
      console.log(`[seed] administrator account created: ${email}`);
    }
  } else {
    console.log('[seed] ADMIN_EMAIL/ADMIN_PASSWORD not set - skipping administrator account');
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
