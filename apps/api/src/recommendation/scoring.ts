import type { Difficulty, RecommendationInput, ScoreBreakdownDTO, SkillLevel } from '@copilot/shared';
import { round, tokenize } from '../nlp/text';

// Content-based score of one project for one student. Components and weights:
// see docs/ALGORITHMS.md#project-recommendation-score.

export type Weights = ScoreBreakdownDTO;

export interface ScorableProject {
  title: string;
  description: string;
  domain: string;
  difficulty: Difficulty;
  requiredSkills: string[];
  techStack: string[];
  learningOutcomes: string[];
  estimatedWeeks: number;
  projectType: string;
}

export interface ScoreResult {
  score: number;
  breakdown: ScoreBreakdownDTO;
  reasons: string[];
  matchedSkills: string[];
  skillGaps: string[];
}

const LEVEL_CREDIT: Record<SkillLevel, number> = { BEGINNER: 0.6, INTERMEDIATE: 0.85, ADVANCED: 1 };
const LEVEL_INDEX: Record<Difficulty, number> = { BEGINNER: 0, INTERMEDIATE: 1, ADVANCED: 2 };
const RELATED_CREDIT = 0.4;

const ALIASES: Record<string, string> = {
  js: 'javascript',
  ecmascript: 'javascript',
  ts: 'typescript',
  node: 'node.js',
  nodejs: 'node.js',
  'node js': 'node.js',
  reactjs: 'react',
  'react.js': 'react',
  'react js': 'react',
  nextjs: 'next.js',
  'next js': 'next.js',
  vuejs: 'vue',
  'vue.js': 'vue',
  expressjs: 'express',
  'express.js': 'express',
  py: 'python',
  ml: 'machine learning',
  dl: 'deep learning',
  ai: 'machine learning',
  sklearn: 'scikit-learn',
  'scikit learn': 'scikit-learn',
  postgres: 'postgresql',
  psql: 'postgresql',
  mongo: 'mongodb',
  html5: 'html',
  css3: 'css',
  k8s: 'kubernetes',
  rest: 'rest apis',
  'rest api': 'rest apis',
  'restful apis': 'rest apis',
  'natural language processing': 'nlp',
  'computer vision': 'opencv',
  golang: 'go',
  'c plus plus': 'c++',
  cpp: 'c++',
  csharp: 'c#',
  tf: 'tensorflow',
  'data visualisation': 'data visualization',
  dsa: 'data structures',
};

/** Groups of skills that transfer reasonably well to each other. */
const RELATED_GROUPS: string[][] = [
  ['javascript', 'typescript'],
  ['react', 'next.js', 'vue', 'angular', 'svelte'],
  ['node.js', 'express', 'nestjs'],
  ['python', 'django', 'flask', 'fastapi'],
  ['sql', 'postgresql', 'mysql', 'sqlite', 'dbms'],
  ['mongodb', 'firebase', 'redis'],
  ['machine learning', 'scikit-learn', 'deep learning', 'tensorflow', 'pytorch', 'keras'],
  ['pandas', 'numpy', 'statistics', 'data visualization', 'matplotlib'],
  ['java', 'kotlin', 'spring boot', 'android'],
  ['c', 'c++', 'c#', 'rust', 'go'],
  ['docker', 'kubernetes', 'linux', 'aws', 'ci/cd'],
  ['flutter', 'dart', 'react native', 'android', 'swift'],
  ['nlp', 'hugging face', 'transformers'],
  ['opencv', 'pytorch', 'image processing'],
  ['networking', 'cryptography', 'ethical hacking', 'linux'],
  ['arduino', 'raspberry pi', 'embedded c', 'mqtt'],
  ['html', 'css', 'tailwind css', 'javascript'],
];

export function normalizeSkill(name: string): string {
  const s = name.trim().toLowerCase().replace(/\s+/g, ' ');
  return ALIASES[s] ?? s;
}

function areRelated(a: string, b: string) {
  return RELATED_GROUPS.some((g) => g.includes(a) && g.includes(b));
}

export function inferLevel(skills: RecommendationInput['skills']): Difficulty {
  if (!skills.length) return 'BEGINNER';
  const avg = skills.reduce((s, x) => s + LEVEL_INDEX[x.level], 0) / skills.length;
  return avg < 0.75 ? 'BEGINNER' : avg < 1.5 ? 'INTERMEDIATE' : 'ADVANCED';
}

export function skillMatch(student: RecommendationInput['skills'], required: string[]) {
  if (!required.length) return { value: 0.5, matched: [] as string[], gaps: [] as string[], related: [] as string[] };
  const known = new Map(student.map((s) => [normalizeSkill(s.name), s.level] as const));
  let credit = 0;
  const matched: string[] = [];
  const related: string[] = [];
  const gaps: string[] = [];
  for (const req of required) {
    const n = normalizeSkill(req);
    const level = known.get(n);
    if (level) {
      credit += LEVEL_CREDIT[level];
      matched.push(req);
    } else if ([...known.keys()].some((k) => areRelated(k, n))) {
      credit += RELATED_CREDIT;
      related.push(req);
      gaps.push(req);
    } else {
      gaps.push(req);
    }
  }
  return { value: credit / required.length, matched, gaps, related };
}

export function difficultyFit(project: Difficulty, preferred: Difficulty | 'ANY', inferred: Difficulty): number {
  const target = preferred === 'ANY' ? inferred : preferred;
  const d = Math.abs(LEVEL_INDEX[project] - LEVEL_INDEX[target]);
  return d === 0 ? 1 : d === 1 ? 0.5 : 0.1;
}

export function timeFeasibility(estimatedWeeks: number, availableWeeks: number): number {
  if (estimatedWeeks <= availableWeeks) return 1;
  return Math.max(0, 1 - (estimatedWeeks - availableWeeks) / availableWeeks);
}

export function keywordInterestHit(interests: string[], project: ScorableProject): number {
  if (!interests.length) return 0;
  const haystack = new Set(
    tokenize([project.title, project.description, project.domain, ...project.techStack, ...project.requiredSkills].join(' ')),
  );
  let hits = 0;
  for (const interest of interests) {
    const words = tokenize(interest).filter((w) => w.length > 2);
    if (words.length && words.every((w) => haystack.has(w) || haystack.has(w.replace(/s$/, '')))) hits++;
  }
  return Math.min(1, hits / Math.min(2, interests.length));
}

export function normalizeWeights(w: Weights): Weights {
  const total = Object.values(w).reduce((s, v) => s + Math.max(0, v), 0);
  if (total <= 0) throw new Error('Recommendation weights must sum to a positive number');
  return {
    skillMatch: Math.max(0, w.skillMatch) / total,
    domainInterest: Math.max(0, w.domainInterest) / total,
    difficultyFit: Math.max(0, w.difficultyFit) / total,
    objectiveAlignment: Math.max(0, w.objectiveAlignment) / total,
    timeFeasibility: Math.max(0, w.timeFeasibility) / total,
  };
}

const LEVEL_LABEL: Record<Difficulty, string> = { BEGINNER: 'Beginner', INTERMEDIATE: 'Intermediate', ADVANCED: 'Advanced' };

/**
 * @param semantic calibrated (0..1) similarity between the student's objectives/interests and the
 *                 project, or null when the student gave no objectives or interests.
 */
export function scoreProject(
  prefs: RecommendationInput,
  project: ScorableProject,
  semantic: number | null,
  weights: Weights,
  similarityMode: 'sentence-transformer' | 'tfidf',
): ScoreResult {
  const w = normalizeWeights(weights);
  const skills = skillMatch(prefs.skills, project.requiredSkills);

  const domainPart = prefs.preferredDomains.length ? (prefs.preferredDomains.includes(project.domain as never) ? 1 : 0) : null;
  const keyword = keywordInterestHit(prefs.interests, project);
  const interestPart = prefs.interests.length ? Math.max(keyword, semantic ?? 0) : null;
  const domainInterest =
    domainPart !== null && interestPart !== null ? 0.6 * domainPart + 0.4 * interestPart : (domainPart ?? interestPart ?? 0.5);

  const inferred = inferLevel(prefs.skills);
  const difficulty = difficultyFit(project.difficulty, prefs.difficulty, inferred);
  const objective = semantic ?? 0.5;
  const time = timeFeasibility(project.estimatedWeeks, prefs.availableWeeks);

  const breakdown: ScoreBreakdownDTO = {
    skillMatch: round(skills.value),
    domainInterest: round(domainInterest),
    difficultyFit: round(difficulty),
    objectiveAlignment: round(objective),
    timeFeasibility: round(time),
  };
  let score =
    w.skillMatch * skills.value +
    w.domainInterest * domainInterest +
    w.difficultyFit * difficulty +
    w.objectiveAlignment * objective +
    w.timeFeasibility * time;
  const typeBonus = prefs.projectType !== 'ANY' && prefs.projectType === project.projectType;
  if (typeBonus) score = Math.min(1, score + 0.05);

  // Human-readable explanation, strongest signals first.
  const reasons: string[] = [];
  if (skills.matched.length) {
    reasons.push(`You already have ${skills.matched.length} of ${project.requiredSkills.length} required skills (${skills.matched.join(', ')}).`);
  }
  if (skills.related.length) reasons.push(`Your existing skills transfer to ${skills.related.join(', ')}.`);
  if (domainPart === 1) reasons.push(`It is in your preferred domain: ${project.domain}.`);
  if (keyword > 0) reasons.push('It matches interests you listed.');
  if (semantic !== null && semantic >= 0.5) {
    reasons.push(
      `Its goals align ${semantic >= 0.75 ? 'strongly' : 'well'} with your objectives and interests (${
        similarityMode === 'sentence-transformer' ? 'semantic similarity via all-MiniLM-L6-v2' : 'TF-IDF text similarity'
      }).`,
    );
  }
  if (difficulty === 1) {
    reasons.push(
      prefs.difficulty === 'ANY'
        ? `Its ${LEVEL_LABEL[project.difficulty].toLowerCase()} difficulty suits your current skill level.`
        : `It matches your preferred ${LEVEL_LABEL[project.difficulty].toLowerCase()} difficulty.`,
    );
  } else if (difficulty <= 0.1) {
    reasons.push(`Note: it is ${LEVEL_LABEL[project.difficulty].toLowerCase()} level, far from your target difficulty.`);
  }
  if (time === 1) reasons.push(`The estimate (${project.estimatedWeeks} weeks) fits your ${prefs.availableWeeks} available weeks.`);
  else reasons.push(`Note: the estimate (${project.estimatedWeeks} weeks) exceeds your ${prefs.availableWeeks} available weeks; consider a reduced scope.`);
  if (typeBonus) reasons.push(`It is the project type you prefer (${project.projectType}).`);

  return { score: round(score), breakdown, reasons, matchedSkills: skills.matched, skillGaps: skills.gaps };
}

/** Text describing what the student wants, used for semantic matching. Null if there is nothing to match. */
export function preferenceQueryText(prefs: RecommendationInput): string | null {
  const parts = [
    prefs.learningObjectives,
    prefs.interests.length ? `Interests: ${prefs.interests.join(', ')}` : '',
    prefs.preferredDomains.length ? `Domains: ${prefs.preferredDomains.join(', ')}` : '',
  ].filter(Boolean);
  return parts.length ? parts.join('. ') : null;
}
