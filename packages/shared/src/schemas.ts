import { z } from 'zod';
import {
  DIFFICULTIES,
  LEARNING_PACES,
  PROJECT_DOMAINS,
  PROJECT_TYPES,
  QUESTION_FORMATS,
  QUESTION_TYPES,
  QUIZ_MAX_QUESTIONS,
  QUIZ_MIN_QUESTIONS,
  SKILL_LEVELS,
} from './constants';

const trimmed = (min: number, max: number, label: string) =>
  z
    .string({ message: `${label} is required` })
    .trim()
    .min(1, `${label} is required`)
    .min(min, `${label} must be at least ${min} characters`)
    .max(max, `${label} must be at most ${max} characters`);

const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} must be at most ${max} characters`)
    .optional()
    .transform((v) => (v ? v : undefined));

const tagList = (maxItems: number, label: string, maxLen = 60) =>
  z
    .array(z.string().trim().min(1).max(maxLen, `Each ${label} must be at most ${maxLen} characters`))
    .max(maxItems, `Add at most ${maxItems} ${label}s`)
    .transform((items) => dedupeCaseInsensitive(items));

export function dedupeCaseInsensitive(items: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const key = item.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(item);
    }
  }
  return out;
}

// Auth

export const emailSchema = z
  .string({ message: 'Email is required' })
  .trim()
  .toLowerCase()
  .min(1, 'Email is required')
  .max(254, 'Email is too long')
  .email('Enter a valid email address');

export const passwordSchema = z
  .string({ message: 'Password is required' })
  .min(8, 'Password must be at least 8 characters')
  .max(128, 'Password must be at most 128 characters')
  .regex(/[A-Za-z]/, 'Password must contain at least one letter')
  .regex(/[0-9]/, 'Password must contain at least one number');

export const registerSchema = z.object({
  name: trimmed(2, 80, 'Name'),
  email: emailSchema,
  password: passwordSchema,
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string({ message: 'Password is required' }).min(1, 'Password is required').max(128),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required').max(128),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

// Profile

export const skillSchema = z.object({
  name: trimmed(1, 60, 'Skill name'),
  level: z.enum(SKILL_LEVELS, { message: 'Choose a proficiency level' }),
});
export type SkillInput = z.infer<typeof skillSchema>;

const skillList = (min: number, max: number) =>
  z
    .array(skillSchema)
    .min(min, min === 1 ? 'Add at least one skill' : `Add at least ${min} skills`)
    .max(max, `Add at most ${max} skills`)
    .transform((skills) => {
      const seen = new Map<string, SkillInput>();
      for (const s of skills) seen.set(s.name.toLowerCase(), s);
      return [...seen.values()];
    });

export const profileUpdateSchema = z.object({
  name: trimmed(2, 80, 'Name'),
  institution: optionalText(120, 'Institution'),
  program: optionalText(120, 'Program'),
  yearOfStudy: z.coerce.number().int().min(1).max(8).optional().nullable(),
  bio: optionalText(500, 'Bio'),
  learningGoals: optionalText(500, 'Learning goals'),
  weeklyHours: z.coerce.number().min(1).max(80).optional().nullable(),
  interests: tagList(15, 'interest'),
  preferredDomains: z.array(z.enum(PROJECT_DOMAINS)).max(6, 'Choose at most 6 domains'),
  skills: skillList(0, 40),
  completeOnboarding: z.boolean().optional(),
});
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;

// Module 1: Roadmaps

export const roadmapInputSchema = z
  .object({
    goal: trimmed(3, 200, 'Learning goal'),
    learningArea: optionalText(120, 'Learning area'),
    currentLevel: z.enum(SKILL_LEVELS, { message: 'Choose your current skill level' }),
    existingSkills: tagList(30, 'skill'),
    studyHours: z.coerce
      .number({ message: 'Enter your available study time' })
      .min(0.5, 'Study time must be at least 0.5 hours')
      .max(80, 'Study time must be at most 80 hours'),
    studyHoursUnit: z.enum(['PER_DAY', 'PER_WEEK']),
    studyDaysPerWeek: z.coerce.number().int().min(1).max(7).default(5),
    targetDuration: z.coerce
      .number({ message: 'Enter a target duration' })
      .int('Target duration must be a whole number')
      .min(1, 'Target duration must be at least 1'),
    targetDurationUnit: z.enum(['WEEKS', 'MONTHS']),
    pace: z.enum(LEARNING_PACES, { message: 'Choose a learning pace' }),
    priorityTopics: tagList(15, 'priority topic', 80).default([]),
    sourceProjectId: z.string().trim().max(64).optional(),
  })
  .superRefine((v, ctx) => {
    const weeks = v.targetDurationUnit === 'MONTHS' ? v.targetDuration * 4.33 : v.targetDuration;
    if (weeks > 104) {
      ctx.addIssue({ code: 'custom', path: ['targetDuration'], message: 'Target duration must be at most 2 years' });
    }
    if (v.studyHoursUnit === 'PER_DAY' && v.studyHours > 16) {
      ctx.addIssue({ code: 'custom', path: ['studyHours'], message: 'Daily study time must be at most 16 hours' });
    }
  });
export type RoadmapInput = z.infer<typeof roadmapInputSchema>;
export type RoadmapFormValues = z.input<typeof roadmapInputSchema>;

export function weeklyHoursOf(input: Pick<RoadmapInput, 'studyHours' | 'studyHoursUnit' | 'studyDaysPerWeek'>): number {
  const hours = input.studyHoursUnit === 'PER_DAY' ? input.studyHours * (input.studyDaysPerWeek ?? 5) : input.studyHours;
  return Math.round(hours * 10) / 10;
}

export function targetWeeksOf(input: Pick<RoadmapInput, 'targetDuration' | 'targetDurationUnit'>): number {
  return input.targetDurationUnit === 'MONTHS' ? Math.max(1, Math.round(input.targetDuration * 4.33)) : input.targetDuration;
}

const llmNumber = (min: number, max: number) => z.coerce.number().finite().min(min).max(max);

export const RESOURCE_TYPES = ['DOCUMENTATION', 'COURSE', 'BOOK', 'VIDEO', 'ARTICLE', 'PRACTICE'] as const;

export const aiRoadmapResourceSchema = z.object({
  title: z.string().trim().min(2).max(160),
  type: z.preprocess((v) => (typeof v === 'string' ? v.toUpperCase() : v), z.enum(RESOURCE_TYPES)).catch('ARTICLE'),
  url: z
    .string()
    .trim()
    .url()
    .refine((u) => u.startsWith('https://'), 'Only https links are allowed')
    .optional()
    .nullable()
    .catch(null),
});

export const aiRoadmapTopicSchema = z.object({
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().min(10).max(800),
  estimatedHours: llmNumber(0.5, 200),
  /** The concrete things to study within the topic. */
  subtopics: z.array(z.string().trim().min(2).max(160)).max(12).default([]),
  exercise: z.string().trim().max(500).optional().nullable(),
  resources: z.array(aiRoadmapResourceSchema).max(6).default([]),
});

export const aiRoadmapPhaseSchema = z.object({
  title: z.string().trim().min(2).max(140),
  description: z.string().trim().min(10).max(800),
  durationWeeks: llmNumber(0.5, 104),
  objectives: z.array(z.string().trim().min(3).max(300)).min(1).max(8),
  milestone: z.object({
    title: z.string().trim().min(2).max(140),
    description: z.string().trim().min(5).max(600),
  }),
  checkpoint: z.object({
    type: z.preprocess((v) => (typeof v === 'string' ? v.toUpperCase() : v), z.enum(['REVISION', 'ASSESSMENT'])),
    title: z.string().trim().min(2).max(140),
    description: z.string().trim().min(5).max(600),
  }),
  topics: z.array(aiRoadmapTopicSchema).min(1).max(10),
});

/** Schema that every LLM roadmap response must satisfy before it is shown or saved. */
export const aiRoadmapSchema = z.object({
  title: z.string().trim().min(3).max(160),
  summary: z.string().trim().min(10).max(1200),
  totalWeeks: llmNumber(0.5, 110),
  phases: z.array(aiRoadmapPhaseSchema).min(2, 'A roadmap needs at least 2 phases').max(10),
});
export type AiRoadmap = z.infer<typeof aiRoadmapSchema>;

export const topicProgressSchema = z.object({ completed: z.boolean() });
export const milestoneProgressSchema = z.object({ completed: z.boolean() });

// Module 2: Project recommendation

export const recommendationInputSchema = z.object({
  skills: skillList(1, 30),
  interests: tagList(15, 'interest'),
  preferredDomains: z.array(z.enum(PROJECT_DOMAINS)).max(5, 'Choose at most 5 domains').default([]),
  difficulty: z.enum([...DIFFICULTIES, 'ANY'] as const).default('ANY'),
  learningObjectives: optionalText(1000, 'Learning objectives'),
  previousProjects: optionalText(1000, 'Previous projects'),
  availableWeeks: z.coerce
    .number({ message: 'Enter the time available for the project' })
    .int()
    .min(1, 'Available time must be at least 1 week')
    .max(52, 'Available time must be at most 52 weeks'),
  projectType: z.enum([...PROJECT_TYPES, 'ANY'] as const).default('ANY'),
}).superRefine((v, ctx) => {
  if (v.interests.length === 0 && v.preferredDomains.length === 0 && !v.learningObjectives) {
    ctx.addIssue({
      code: 'custom',
      path: ['interests'],
      message: 'Add at least one interest, preferred domain or learning objective so recommendations can be personalised',
    });
  }
});
export type RecommendationInput = z.infer<typeof recommendationInputSchema>;
export type RecommendationFormValues = z.input<typeof recommendationInputSchema>;

export const recommendationRequestSchema = z.object({
  preferences: recommendationInputSchema,
  filters: z
    .object({
      domain: z.enum(PROJECT_DOMAINS).optional(),
      difficulty: z.enum(DIFFICULTIES).optional(),
    })
    .default({}),
});
export type RecommendationRequest = z.infer<typeof recommendationRequestSchema>;

export const recommendationFiltersSchema = z
  .object({
    domain: z.enum(PROJECT_DOMAINS).optional(),
    difficulty: z.enum(DIFFICULTIES).optional(),
  })
  .default({});

export const generateMoreSchema = z.object({
  preferences: recommendationInputSchema,
  filters: recommendationFiltersSchema,
  excludeTitles: z.array(z.string().trim().max(160)).max(60).default([]),
  count: z.coerce.number().int().min(1).max(6).default(3),
});

export const aiProjectIdeaSchema = z.object({
  title: z.string().trim().min(5).max(120),
  description: z.string().trim().min(40).max(900),
  domain: z.enum(PROJECT_DOMAINS),
  difficulty: z.preprocess((v) => (typeof v === 'string' ? v.toUpperCase() : v), z.enum(DIFFICULTIES)),
  requiredSkills: z.array(z.string().trim().min(1).max(60)).min(1).max(12),
  estimatedWeeks: z.coerce.number().int().min(1).max(52),
  learningOutcomes: z.array(z.string().trim().min(3).max(240)).min(1).max(8),
  techStack: z.array(z.string().trim().min(1).max(60)).min(1).max(12),
  prerequisites: z.array(z.string().trim().min(1).max(160)).max(8).default([]),
  extensions: z.array(z.string().trim().min(1).max(240)).max(6).default([]),
  projectType: z.enum(PROJECT_TYPES).catch('Web App'),
  whyItFits: z.string().trim().min(10).max(600),
});
export type AiProjectIdea = z.infer<typeof aiProjectIdeaSchema>;

export const saveProjectSchema = z.object({
  note: optionalText(500, 'Note'),
});

export const adminProjectSchema = z.object({
  title: trimmed(5, 120, 'Title'),
  description: trimmed(40, 900, 'Description'),
  domain: z.enum(PROJECT_DOMAINS),
  difficulty: z.enum(DIFFICULTIES),
  requiredSkills: tagList(12, 'skill').refine((a) => a.length > 0, 'Add at least one required skill'),
  estimatedWeeks: z.coerce.number().int().min(1).max(52),
  learningOutcomes: tagList(8, 'learning outcome', 240),
  techStack: tagList(12, 'technology'),
  prerequisites: tagList(8, 'prerequisite', 160),
  extensions: tagList(6, 'extension', 240),
  projectType: z.enum(PROJECT_TYPES),
});
export type AdminProjectInput = z.infer<typeof adminProjectSchema>;

// Module 3: Quiz generation

export const quizConfigSchema = z.object({
  documentId: z.string().trim().min(1, 'Upload a document first').max(64),
  title: optionalText(120, 'Quiz title'),
  questionCount: z.coerce
    .number()
    .int()
    .min(QUIZ_MIN_QUESTIONS, `Choose at least ${QUIZ_MIN_QUESTIONS} questions`)
    .max(QUIZ_MAX_QUESTIONS, `Choose at most ${QUIZ_MAX_QUESTIONS} questions`),
  format: z.enum(QUESTION_FORMATS),
  difficulty: z.enum(DIFFICULTIES),
});
export type QuizConfigInput = z.infer<typeof quizConfigSchema>;

/** A single LLM-generated question. Validated one at a time so invalid questions can be excluded. */
export const aiQuizQuestionSchema = z
  .object({
    type: z.preprocess((v) => {
      if (typeof v !== 'string') return v;
      const t = v.toUpperCase().replace(/[\s-]+/g, '_');
      if (t === 'MULTIPLE_CHOICE' || t === 'MCQ') return 'MCQ';
      if (t === 'SHORT' || t === 'SHORT_ANSWER') return 'SHORT_ANSWER';
      return t;
    }, z.enum(QUESTION_TYPES)),
    question: z.string().trim().min(8).max(600),
    options: z.array(z.string().trim().min(1).max(300)).optional().nullable(),
    correctAnswer: z.string().trim().min(1).max(600),
    explanation: z.string().trim().min(8).max(1000),
    sourceExcerpt: z.string().trim().min(8).max(800),
    marks: z.coerce.number().int().min(1).max(5).catch(1),
  })
  .superRefine((q, ctx) => {
    if (q.type === 'MCQ') {
      const opts = q.options ?? [];
      if (opts.length < 3 || opts.length > 5) {
        ctx.addIssue({ code: 'custom', path: ['options'], message: 'MCQ must have 3-5 options' });
        return;
      }
      const unique = new Set(opts.map((o) => o.toLowerCase()));
      if (unique.size !== opts.length) {
        ctx.addIssue({ code: 'custom', path: ['options'], message: 'MCQ options must be unique' });
      }
      if (!opts.some((o) => o.toLowerCase() === q.correctAnswer.toLowerCase())) {
        ctx.addIssue({ code: 'custom', path: ['correctAnswer'], message: 'correctAnswer must exactly match one option' });
      }
    }
  });
export type AiQuizQuestion = z.infer<typeof aiQuizQuestionSchema>;

export const aiQuizEnvelopeSchema = z.object({
  keyConcepts: z.array(z.string().trim().min(1).max(120)).max(30).default([]),
  questions: z.array(z.unknown()).min(1),
});

export const saveAnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1).max(64),
        response: z.string().max(2000, 'Answers must be at most 2000 characters'),
      }),
    )
    .max(QUIZ_MAX_QUESTIONS),
});
export type SaveAnswersInput = z.infer<typeof saveAnswersSchema>;

export const adminUserUpdateSchema = z.object({
  isActive: z.boolean(),
});
