import type { Prisma, Project } from '@prisma/client';
import { z } from 'zod';
import {
  aiProjectIdeaSchema,
  type AiProjectIdea,
  type RecommendationDTO,
  type RecommendationInput,
  type RecommendationRequest,
  type RecommendationResultDTO,
} from '@copilot/shared';
import { getAi } from '../../ai';
import { PROJECTS_SYSTEM, projectIdeasPrompt, type ProjectIdeasMockContext } from '../../ai/prompts';
import { extractJson, formatZodIssues } from '../../ai/structured';
import { env } from '../../config/env';
import { AiError, AppError } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { similarityToQuery } from '../../nlp/embeddings';
import { jaccard, normalizeText, tokenize } from '../../nlp/text';
import { preferenceQueryText, scoreProject, type Weights } from '../../recommendation/scoring';
import { candidateProjectWhere, projectText, slugify, toProjectDTO } from './project.access';

export function configuredWeights(): Weights {
  return {
    skillMatch: env.RECOMMEND_WEIGHT_SKILL,
    domainInterest: env.RECOMMEND_WEIGHT_DOMAIN,
    difficultyFit: env.RECOMMEND_WEIGHT_DIFFICULTY,
    objectiveAlignment: env.RECOMMEND_WEIGHT_OBJECTIVE,
    timeFeasibility: env.RECOMMEND_WEIGHT_TIME,
  };
}

interface Ranked {
  project: Project;
  result: ReturnType<typeof scoreProject>;
}

/** Ranks projects for a profile (Content-Based Filtering + semantic similarity). Caches new embeddings. */
export async function rankProjects(prefs: RecommendationInput, projects: Project[]) {
  const query = preferenceQueryText(prefs);
  const weights = configuredWeights();
  let semantic: (number | null)[] = projects.map(() => null);
  let mode: 'sentence-transformer' | 'tfidf' = 'tfidf';
  if (query && projects.length) {
    const sims = await similarityToQuery(
      query,
      projects.map((p) => ({ text: projectText(p), embedding: p.embedding })),
    );
    semantic = sims.calibrated;
    mode = sims.mode;
    await cacheEmbeddings(projects, sims.newEmbeddings);
  }
  const ranked: Ranked[] = projects
    .map((project, i) => ({ project, result: scoreProject(prefs, project, semantic[i], weights, mode) }))
    .sort((a, b) => b.result.score - a.result.score);
  return { ranked, mode, weights };
}

async function cacheEmbeddings(projects: Project[], vectors: (number[] | null)[]) {
  const updates = projects
    .map((p, i) => ({ id: p.id, v: vectors[i] }))
    .filter((x): x is { id: string; v: number[] } => Array.isArray(x.v) && x.v.length > 0);
  if (!updates.length) return;
  await prisma
    .$transaction(updates.map((u) => prisma.project.update({ where: { id: u.id }, data: { embedding: u.v, embeddingModel: env.EMBEDDINGS_MODEL } })))
    .catch((e) => console.warn('[recommend] could not cache embeddings:', (e as Error).message));
}

function toRecommendation(r: Ranked, savedIds: Set<string>, origin: 'database' | 'ai'): RecommendationDTO {
  return {
    project: toProjectDTO(r.project),
    score: r.result.score,
    breakdown: r.result.breakdown,
    reasons: origin === 'ai' && r.project.aiRationale ? [r.project.aiRationale, ...r.result.reasons] : r.result.reasons,
    skillGaps: r.result.skillGaps,
    matchedSkills: r.result.matchedSkills,
    saved: savedIds.has(r.project.id),
    origin,
  };
}

export async function recommend(userId: string, request: RecommendationRequest): Promise<RecommendationResultDTO> {
  const { preferences: prefs, filters } = request;
  const where: Prisma.ProjectWhereInput = {
    AND: [candidateProjectWhere(userId), filters.domain ? { domain: filters.domain } : {}, filters.difficulty ? { difficulty: filters.difficulty } : {}],
  };
  const [projects, saved] = await Promise.all([
    prisma.project.findMany({ where }),
    prisma.savedProject.findMany({ where: { userId }, select: { projectId: true } }),
    prisma.profile.upsert({
      where: { userId },
      update: { recommendationPrefs: prefs as unknown as Prisma.InputJsonValue },
      create: { userId, recommendationPrefs: prefs as unknown as Prisma.InputJsonValue },
    }),
  ]);
  const savedIds = new Set(saved.map((s) => s.projectId));

  const { ranked, mode, weights } = await rankProjects(prefs, projects);
  const relevant = ranked.filter((r) => r.result.score >= env.RECOMMEND_MIN_SCORE);
  const recommendations = relevant.slice(0, env.RECOMMEND_MAX_RESULTS).map((r) => toRecommendation(r, savedIds, 'database'));

  // Hybrid step: if the database does not offer enough relevant choices, ask the LLM for more.
  let generated: RecommendationDTO[] = [];
  let aiFallbackError: string | null = null;
  let rejectedGenerated: { title: string; reason: string }[] = [];
  const aiFallbackTriggered = relevant.length < env.RECOMMEND_MIN_RESULTS;
  if (aiFallbackTriggered) {
    const count = Math.min(5, Math.max(3, env.RECOMMEND_MIN_RESULTS - relevant.length));
    try {
      const out = await generateIdeas(userId, prefs, count, ranked.slice(0, 15).map((r) => r.project.title), filters);
      generated = out.accepted.map((r) => toRecommendation(r, savedIds, 'ai'));
      rejectedGenerated = out.rejected;
    } catch (error) {
      // Keep the valid database recommendations and report the AI failure.
      aiFallbackError = error instanceof AppError ? error.message : 'AI idea generation failed.';
    }
  }

  return {
    recommendations,
    generated,
    meta: {
      candidatesConsidered: projects.length,
      relevantCount: relevant.length,
      threshold: env.RECOMMEND_MIN_SCORE,
      minResults: env.RECOMMEND_MIN_RESULTS,
      aiFallbackTriggered,
      aiFallbackError,
      rejectedGenerated,
      similarityMode: mode,
      weights,
    },
  };
}

/** "Generate More Ideas": always asks the LLM, excluding titles the student has already seen. */
export async function generateMore(
  userId: string,
  prefs: RecommendationInput,
  excludeTitles: string[],
  count: number,
  filters: RecommendationRequest['filters'] = {},
) {
  const saved = await prisma.savedProject.findMany({ where: { userId }, select: { projectId: true } });
  const out = await generateIdeas(userId, prefs, count, excludeTitles, filters);
  return {
    generated: out.accepted.map((r) => toRecommendation(r, new Set(saved.map((s) => s.projectId)), 'ai')),
    rejected: out.rejected,
  };
}

const ideasEnvelope = z.object({ ideas: z.array(z.unknown()).min(1) });
const DUPLICATE_THRESHOLD = 0.6;

function titleTokens(title: string) {
  return new Set(tokenize(title).filter((t) => t.length > 2 && !['app', 'system', 'based', 'using', 'with', 'for', 'the'].includes(t)));
}

/**
 * Asks the LLM for ideas and keeps only those that are schema-valid, not duplicates of
 * existing/known titles or of each other, inside the active filters, and relevant enough
 * (scored with the same content-based scorer). Accepted ideas are stored for this user as
 * AI_GENERATED, unaccepted (accepted=false) until the student saves one.
 */
export async function generateIdeas(
  userId: string,
  prefs: RecommendationInput,
  count: number,
  excludeTitles: string[],
  filters: RecommendationRequest['filters'],
) {
  const ai = getAi();
  const scopedPrefs: RecommendationInput = {
    ...prefs,
    preferredDomains: filters.domain ? [filters.domain] : prefs.preferredDomains,
    difficulty: filters.difficulty ?? prefs.difficulty,
  };
  const existing = await prisma.project.findMany({ where: candidateProjectWhere(userId), select: { title: true } });
  const knownTitles = [...new Set([...excludeTitles, ...existing.map((p) => p.title)])];
  const promptExcludes = excludeTitles.length ? excludeTitles.slice(0, 40) : existing.slice(0, 40).map((p) => p.title);
  const mockContext: ProjectIdeasMockContext = { prefs: scopedPrefs, count, excludeTitles: knownTitles };

  const raw = await ai.complete({
    task: 'project-ideas',
    system: PROJECTS_SYSTEM,
    prompt: projectIdeasPrompt(scopedPrefs, count, promptExcludes),
    mockContext,
    maxTokens: 16_000,
  });

  let envelope;
  try {
    envelope = ideasEnvelope.parse(extractJson(raw));
  } catch {
    throw new AiError('AI_INVALID_OUTPUT', 'The AI service returned project ideas in an unexpected format.');
  }

  const rejected: { title: string; reason: string }[] = [];
  const valid: AiProjectIdea[] = [];
  const known = knownTitles.map((t) => ({ t, tokens: titleTokens(t) }));
  for (const item of envelope.ideas) {
    const parsed = aiProjectIdeaSchema.safeParse(item);
    const title = typeof item === 'object' && item && 'title' in item ? String((item as { title: unknown }).title).slice(0, 120) : '(untitled)';
    if (!parsed.success) {
      rejected.push({ title, reason: `Incomplete or malformed: ${formatZodIssues(parsed.error.issues, 2).join('; ')}` });
      continue;
    }
    const idea = parsed.data;
    const tokens = titleTokens(idea.title);
    const norm = normalizeText(idea.title);
    const dupe = [...known, ...valid.map((v) => ({ t: v.title, tokens: titleTokens(v.title) }))].find(
      (k) => (norm !== '' && normalizeText(k.t) === norm) || jaccard(tokens, k.tokens) >= DUPLICATE_THRESHOLD,
    );
    if (dupe) {
      rejected.push({ title: idea.title, reason: `Duplicate of "${dupe.t}"` });
      continue;
    }
    if (filters.domain && idea.domain !== filters.domain) {
      rejected.push({ title: idea.title, reason: `Outside the selected domain (${idea.domain})` });
      continue;
    }
    if (filters.difficulty && idea.difficulty !== filters.difficulty) {
      rejected.push({ title: idea.title, reason: `Outside the selected difficulty (${idea.difficulty})` });
      continue;
    }
    valid.push(idea);
  }

  if (!valid.length) {
    return { accepted: [] as Ranked[], rejected };
  }

  // Persist as unaccepted, owner-scoped records so they can be saved by id later.
  const stored = await prisma.$transaction(
    valid.map((idea) =>
      prisma.project.create({
        data: {
          slug: `${slugify(idea.title)}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
          title: idea.title,
          description: idea.description,
          domain: idea.domain,
          difficulty: idea.difficulty,
          requiredSkills: idea.requiredSkills,
          estimatedWeeks: idea.estimatedWeeks,
          learningOutcomes: idea.learningOutcomes,
          techStack: idea.techStack,
          prerequisites: idea.prerequisites,
          extensions: idea.extensions,
          projectType: idea.projectType,
          source: 'AI_GENERATED',
          ownerId: userId,
          accepted: false,
          aiRationale: idea.whyItFits,
        },
      }),
    ),
  );

  const { ranked } = await rankProjects(prefs, stored);
  const accepted: Ranked[] = [];
  const irrelevant: string[] = [];
  for (const r of ranked) {
    if (r.result.score >= env.RECOMMEND_AI_MIN_SCORE) accepted.push(r);
    else {
      rejected.push({ title: r.project.title, reason: `Not relevant enough to your profile (score ${r.result.score.toFixed(2)})` });
      irrelevant.push(r.project.id);
    }
  }
  if (irrelevant.length) await prisma.project.deleteMany({ where: { id: { in: irrelevant } } });
  return { accepted, rejected };
}

/** Removes AI ideas that were never saved (older than a day). */
export async function purgeUnacceptedIdeas() {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const { count } = await prisma.project.deleteMany({
    where: { source: 'AI_GENERATED', accepted: false, createdAt: { lt: cutoff }, savedBy: { none: {} }, roadmaps: { none: {} } },
  });
  if (count) console.log(`[recommend] purged ${count} unsaved AI ideas`);
}
