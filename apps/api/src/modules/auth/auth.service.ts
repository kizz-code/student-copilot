import bcrypt from 'bcryptjs';
import type { ChangePasswordInput, LoginInput, RegisterInput, UserDTO } from '@copilot/shared';
import { AppError, conflict, forbidden, unauthorized } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { createSession, hashToken } from '../../lib/session';

const BCRYPT_ROUNDS = 12;
// Used to keep login timing similar whether or not the email exists.
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-password', BCRYPT_ROUNDS);

export async function register(input: RegisterInput, userAgent?: string) {
  const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) throw conflict('An account with this email already exists. Try signing in instead.');
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
  const user = await prisma.user.create({
    data: { email: input.email, name: input.name, passwordHash, lastLoginAt: new Date(), profile: { create: {} } },
    include: { profile: { select: { onboardingCompleted: true } } },
  });
  const session = await createSession(user.id, userAgent);
  return { user: toUserDTO(user), session };
}

export async function login(input: LoginInput, userAgent?: string) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    include: { profile: { select: { onboardingCompleted: true } } },
  });
  const valid = await bcrypt.compare(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) throw unauthorized('Incorrect email or password.');
  if (!user.isActive) throw forbidden('This account has been deactivated. Contact an administrator.');
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  const session = await createSession(user.id, userAgent);
  return { user: toUserDTO(user), session };
}

export async function logoutByToken(token: string) {
  await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
}

export async function getMe(userId: string): Promise<UserDTO> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: { profile: { select: { onboardingCompleted: true } } },
  });
  if (!user) throw unauthorized();
  return toUserDTO(user);
}

export async function changePassword(userId: string, input: ChangePasswordInput, userAgent?: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await bcrypt.compare(input.currentPassword, user.passwordHash))) {
    throw new AppError(400, 'INVALID_PASSWORD', 'Your current password is incorrect.', { currentPassword: ['Incorrect password'] });
  }
  if (input.currentPassword === input.newPassword) {
    throw new AppError(400, 'BAD_REQUEST', 'Choose a new password that differs from the current one.', {
      newPassword: ['Must differ from the current password'],
    });
  }
  const passwordHash = await bcrypt.hash(input.newPassword, BCRYPT_ROUNDS);
  // Revoke every session, the current one included, and hand this device a fresh token.
  return prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { passwordHash } });
    await tx.session.deleteMany({ where: { userId } });
    return createSession(userId, userAgent, tx);
  });
}

export async function deleteAccount(userId: string, password: string) {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: userId } });
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    throw new AppError(400, 'INVALID_PASSWORD', 'Your password is incorrect.', { password: ['Incorrect password'] });
  }
  if (user.role === 'ADMIN') {
    const admins = await prisma.user.count({ where: { role: 'ADMIN', isActive: true } });
    if (admins <= 1) throw forbidden('You are the only administrator; this account cannot be deleted.');
  }
  // Cascades remove the profile, sessions, roadmaps, documents, quizzes and attempts.
  await prisma.user.delete({ where: { id: userId } });
}

export function toUserDTO(user: {
  id: string;
  name: string;
  email: string;
  role: 'STUDENT' | 'ADMIN';
  createdAt: Date;
  profile: { onboardingCompleted: boolean } | null;
}): UserDTO {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    onboardingCompleted: user.profile?.onboardingCompleted ?? false,
    createdAt: user.createdAt.toISOString(),
  };
}
