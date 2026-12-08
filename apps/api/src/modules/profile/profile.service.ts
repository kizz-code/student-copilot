import { recommendationInputSchema, type ProfileDTO, type ProfileUpdateInput, type ProjectDomain } from '@copilot/shared';
import { prisma } from '../../lib/prisma';

export async function getProfile(userId: string): Promise<ProfileDTO> {
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    include: { profile: true, skills: { orderBy: { createdAt: 'asc' } } },
  });
  const p = user.profile;
  const prefs = p?.recommendationPrefs ? recommendationInputSchema.safeParse(p.recommendationPrefs) : null;
  return {
    name: user.name,
    email: user.email,
    institution: p?.institution ?? null,
    program: p?.program ?? null,
    yearOfStudy: p?.yearOfStudy ?? null,
    bio: p?.bio ?? null,
    learningGoals: p?.learningGoals ?? null,
    weeklyHours: p?.weeklyHours ?? null,
    interests: p?.interests ?? [],
    preferredDomains: (p?.preferredDomains ?? []) as ProjectDomain[],
    skills: user.skills.map((s) => ({ name: s.name, level: s.level })),
    onboardingCompleted: p?.onboardingCompleted ?? false,
    lastRecommendationPreferences: prefs?.success ? prefs.data : null,
  };
}

export async function updateProfile(userId: string, input: ProfileUpdateInput): Promise<ProfileDTO> {
  const profileData = {
    institution: input.institution ?? null,
    program: input.program ?? null,
    yearOfStudy: input.yearOfStudy ?? null,
    bio: input.bio ?? null,
    learningGoals: input.learningGoals ?? null,
    weeklyHours: input.weeklyHours ?? null,
    interests: input.interests,
    preferredDomains: input.preferredDomains,
    ...(input.completeOnboarding ? { onboardingCompleted: true } : {}),
  };
  await prisma.$transaction([
    prisma.user.update({ where: { id: userId }, data: { name: input.name } }),
    prisma.profile.upsert({ where: { userId }, update: profileData, create: { userId, ...profileData } }),
    prisma.userSkill.deleteMany({ where: { userId } }),
    prisma.userSkill.createMany({ data: input.skills.map((s) => ({ userId, name: s.name, level: s.level })) }),
  ]);
  return getProfile(userId);
}
