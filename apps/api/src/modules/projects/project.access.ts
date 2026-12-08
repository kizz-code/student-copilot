import type { Prisma, Project } from '@prisma/client';
import type { Difficulty, ProjectDTO, ProjectDomain, ProjectType } from '@copilot/shared';

/** Projects a user may see: the curated catalog plus AI ideas generated for that user. */
export function visibleProjectWhere(userId: string): Prisma.ProjectWhereInput {
  return { OR: [{ source: 'CURATED', ownerId: null }, { ownerId: userId }] };
}

/** Candidates for ranking: curated catalog + AI ideas this user accepted (saved) earlier. */
export function candidateProjectWhere(userId: string): Prisma.ProjectWhereInput {
  return { OR: [{ source: 'CURATED', ownerId: null }, { ownerId: userId, accepted: true }] };
}

export function toProjectDTO(p: Project): ProjectDTO {
  return {
    id: p.id,
    title: p.title,
    description: p.description,
    domain: p.domain as ProjectDomain,
    difficulty: p.difficulty as Difficulty,
    requiredSkills: p.requiredSkills,
    estimatedWeeks: p.estimatedWeeks,
    learningOutcomes: p.learningOutcomes,
    techStack: p.techStack,
    prerequisites: p.prerequisites,
    extensions: p.extensions,
    projectType: p.projectType as ProjectType,
    source: p.source,
    createdAt: p.createdAt.toISOString(),
  };
}

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function projectText(p: Pick<Project, 'title' | 'description' | 'domain' | 'learningOutcomes' | 'techStack' | 'requiredSkills'>): string {
  return `${p.title}. ${p.description} Domain: ${p.domain}. Outcomes: ${p.learningOutcomes.join('; ')}. Skills: ${p.requiredSkills.join(', ')}. Stack: ${p.techStack.join(', ')}.`;
}
