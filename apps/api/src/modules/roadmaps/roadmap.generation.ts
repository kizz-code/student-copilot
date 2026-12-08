import { aiRoadmapSchema, targetWeeksOf, weeklyHoursOf, type AiRoadmap, type RoadmapInput } from '@copilot/shared';
import { getAi } from '../../ai';
import { ROADMAP_SYSTEM, roadmapPrompt, type RoadmapPromptContext } from '../../ai/prompts';
import { generateStructured } from '../../ai/structured';
import { detectAreas, enrichRoadmap, type EnrichedRoadmap } from './curriculum';

export interface GeneratedRoadmap {
  plan: EnrichedRoadmap;
  adjustments: string[];
  provider: string;
  model: string;
  weeklyHours: number;
  targetWeeks: number;
}

const DURATION_TOLERANCE = 0.15;
const HOURS_TOLERANCE = 0.15;
/** Plans using less than this share of the student's hours are scaled up to TARGET_USE. */
const MIN_USE = 0.6;
const TARGET_USE = 0.85;

/** Semantic checks beyond the JSON schema: the plan must fit the student's time budget. */
export function roadmapIssues(plan: AiRoadmap, targetWeeks: number, weeklyHours: number): string[] {
  const issues: string[] = [];
  const weeks = plan.phases.reduce((s, p) => s + p.durationWeeks, 0);
  if (Math.abs(weeks - targetWeeks) / targetWeeks > DURATION_TOLERANCE) {
    issues.push(`Phase durations add up to ${round1(weeks)} weeks but must add up to ${targetWeeks} weeks.`);
  }
  const capacity = weeklyHours * targetWeeks;
  const hours = plan.phases.reduce((s, p) => s + p.topics.reduce((t, x) => t + x.estimatedHours, 0), 0);
  if (hours > capacity * (1 + HOURS_TOLERANCE)) {
    issues.push(`Topics need ${round1(hours)} hours in total but the student only has about ${round1(capacity)} hours.`);
  }
  const bare = plan.phases.flatMap((p) => p.topics).filter((t) => (t.subtopics?.length ?? 0) < 2).length;
  if (bare > 0) issues.push(`${bare} topic(s) list fewer than 2 subtopics; every topic needs 3-6 concrete subtopics.`);
  const titles = plan.phases.flatMap((p) => p.topics.map((t) => t.title.toLowerCase()));
  const dupes = titles.filter((t, i) => titles.indexOf(t) !== i);
  if (dupes.length) issues.push(`Topic titles must be unique; duplicated: ${[...new Set(dupes)].join(', ')}.`);
  return issues;
}

/**
 * Deterministic corrections applied only if the model still misses the time budget after the
 * controlled retry. Every correction is recorded and shown to the student.
 */
export function normaliseRoadmap(plan: AiRoadmap, targetWeeks: number, weeklyHours: number): { plan: AiRoadmap; adjustments: string[] } {
  const adjustments: string[] = [];
  let phases = plan.phases;

  const weeks = phases.reduce((s, p) => s + p.durationWeeks, 0);
  if (weeks > 0 && Math.abs(weeks - targetWeeks) / targetWeeks > DURATION_TOLERANCE) {
    const factor = targetWeeks / weeks;
    phases = phases.map((p) => ({ ...p, durationWeeks: Math.max(0.5, Math.round(p.durationWeeks * factor * 2) / 2) }));
    adjustments.push(`Phase durations were rescaled from ${round1(weeks)} to ${targetWeeks} weeks to match your target duration.`);
  }

  const capacity = weeklyHours * targetWeeks;
  const hours = phases.reduce((s, p) => s + p.topics.reduce((t, x) => t + x.estimatedHours, 0), 0);
  if (hours > 0 && hours < capacity * MIN_USE) {
    // An under-filled plan would tell a student to "finish the fundamentals in 3 hours".
    const factor = (capacity * TARGET_USE) / hours;
    phases = phases.map((p) => ({
      ...p,
      topics: p.topics.map((t) => ({ ...t, estimatedHours: Math.round(t.estimatedHours * factor * 2) / 2 })),
    }));
    adjustments.push(
      `Topic hour estimates were scaled up from ${round1(hours)} to about ${round1(capacity * TARGET_USE)} hours so the plan uses your available study time (with some slack for revision).`,
    );
  } else if (hours > capacity * (1 + HOURS_TOLERANCE)) {
    const factor = capacity / hours;
    phases = phases.map((p) => ({
      ...p,
      topics: p.topics.map((t) => ({ ...t, estimatedHours: Math.max(0.5, Math.round(t.estimatedHours * factor * 2) / 2) })),
    }));
    adjustments.push(
      `Topic hour estimates were scaled down from ${round1(hours)} to about ${round1(capacity)} hours to fit your weekly availability.`,
    );
  }

  const seen = new Set<string>();
  phases = phases.map((p) => ({
    ...p,
    topics: p.topics.filter((t) => {
      const key = t.title.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }),
  }));

  return { plan: { ...plan, totalWeeks: targetWeeks, phases }, adjustments };
}

export async function generateRoadmapPlan(input: RoadmapInput, sourceProjectTitle?: string): Promise<GeneratedRoadmap> {
  const ai = getAi();
  const weeklyHours = weeklyHoursOf(input);
  const targetWeeks = targetWeeksOf(input);
  // Curated topic templates for the student's area guide the model (see curriculum.ts).
  const areas = detectAreas(input.goal, input.learningArea, input.priorityTopics.join(', '), sourceProjectTitle);
  const ctx: RoadmapPromptContext = { input, weeklyHours, targetWeeks, sourceProjectTitle, areas };

  // Hosted models get one corrective retry for budget or subtopic issues. A local model is
  // slower, so its plan is corrected deterministically instead (normaliseRoadmap rescales the
  // time budget and records it; enrichRoadmap tops up subtopics from the curated template).
  const local = ai.name === 'ollama';
  const result = await generateStructured(
    ai,
    { task: 'roadmap', system: ROADMAP_SYSTEM, prompt: roadmapPrompt(ctx), mockContext: ctx },
    aiRoadmapSchema,
    local ? undefined : (plan) => roadmapIssues(plan, targetWeeks, weeklyHours),
  );
  const { plan, adjustments } = normaliseRoadmap(result.value, targetWeeks, weeklyHours);
  return { plan: enrichRoadmap(plan, areas), adjustments, provider: ai.name, model: ai.model, weeklyHours, targetWeeks };
}

function round1(x: number) {
  return Math.round(x * 10) / 10;
}
