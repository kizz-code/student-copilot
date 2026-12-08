import type { Difficulty, LearningPace, ProjectDomain, ProjectType, QuestionFormat, QuestionType, SkillLevel } from './constants';
import type { RecommendationInput, RoadmapInput } from './schemas';

/** Every API response uses this envelope. */
export type ApiSuccess<T> = { ok: true; data: T };
export type ApiFailure = {
  ok: false;
  error: { code: string; message: string; details?: Record<string, string[]>; retryable?: boolean };
};
export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;

export type Role = 'STUDENT' | 'ADMIN';

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  role: Role;
  onboardingCompleted: boolean;
  createdAt: string;
}

export interface ProfileDTO {
  name: string;
  email: string;
  institution: string | null;
  program: string | null;
  yearOfStudy: number | null;
  bio: string | null;
  learningGoals: string | null;
  weeklyHours: number | null;
  interests: string[];
  preferredDomains: ProjectDomain[];
  skills: { name: string; level: SkillLevel }[];
  onboardingCompleted: boolean;
  lastRecommendationPreferences: RecommendationInput | null;
}

export interface SystemStatusDTO {
  ai: { provider: string; model: string; mode: 'live' | 'mock' | 'unconfigured'; configured: boolean };
  embeddings: { mode: 'sentence-transformer' | 'tfidf'; model: string | null; status: 'ready' | 'loading' | 'failed' | 'disabled'; detail?: string };
  limits: { maxUploadMb: number; maxQuestions: number; minQuestions: number };
  database: 'ok' | 'error';
}

// Roadmaps

export interface RoadmapResourceDTO {
  title: string;
  type: string;
  url: string | null;
  /** From Student Co-Pilot's checked resource list (true) or suggested by the model (false). */
  curated?: boolean;
}

export interface RoadmapTopicDTO {
  id: string;
  order: number;
  title: string;
  description: string;
  estimatedHours: number;
  subtopics: string[];
  exercise: string | null;
  resources: RoadmapResourceDTO[];
  completed: boolean;
  completedAt: string | null;
}

export interface RoadmapPhaseDTO {
  id: string;
  order: number;
  title: string;
  description: string;
  durationWeeks: number;
  objectives: string[];
  milestoneTitle: string;
  milestoneDescription: string;
  milestoneCompleted: boolean;
  checkpointType: 'REVISION' | 'ASSESSMENT';
  checkpointTitle: string;
  checkpointDescription: string;
  topics: RoadmapTopicDTO[];
}

export interface RoadmapProgressDTO {
  topicsTotal: number;
  topicsCompleted: number;
  milestonesTotal: number;
  milestonesCompleted: number;
  hoursTotal: number;
  hoursCompleted: number;
  percent: number;
}

export interface RoadmapSummaryDTO {
  id: string;
  title: string;
  goal: string;
  summary: string;
  totalWeeks: number;
  weeklyHours: number;
  currentLevel: SkillLevel;
  pace: LearningPace;
  createdAt: string;
  updatedAt: string;
  progress: RoadmapProgressDTO;
  sourceProject: { id: string; title: string } | null;
  aiModel: string;
}

export interface RoadmapDetailDTO extends RoadmapSummaryDTO {
  inputs: RoadmapInput;
  phases: RoadmapPhaseDTO[];
  adjustments: string[];
}

// Projects

export type ProjectSource = 'CURATED' | 'AI_GENERATED';

export interface ProjectDTO {
  id: string;
  title: string;
  description: string;
  domain: ProjectDomain;
  difficulty: Difficulty;
  requiredSkills: string[];
  estimatedWeeks: number;
  learningOutcomes: string[];
  techStack: string[];
  prerequisites: string[];
  extensions: string[];
  projectType: ProjectType;
  source: ProjectSource;
  createdAt: string;
}

export interface ScoreBreakdownDTO {
  skillMatch: number;
  domainInterest: number;
  difficultyFit: number;
  objectiveAlignment: number;
  timeFeasibility: number;
}

export interface RecommendationDTO {
  project: ProjectDTO;
  score: number;
  breakdown: ScoreBreakdownDTO;
  reasons: string[];
  skillGaps: string[];
  matchedSkills: string[];
  saved: boolean;
  origin: 'database' | 'ai';
}

export interface RecommendationResultDTO {
  recommendations: RecommendationDTO[];
  generated: RecommendationDTO[];
  meta: {
    candidatesConsidered: number;
    relevantCount: number;
    threshold: number;
    minResults: number;
    aiFallbackTriggered: boolean;
    aiFallbackError: string | null;
    rejectedGenerated: { title: string; reason: string }[];
    similarityMode: 'sentence-transformer' | 'tfidf';
    weights: ScoreBreakdownDTO;
  };
}

export interface SavedProjectDTO {
  id: string;
  note: string | null;
  savedAt: string;
  project: ProjectDTO;
}

// Quizzes

export interface QuizDocumentDTO {
  id: string;
  fileName: string;
  fileType: 'PDF' | 'DOCX' | 'TXT';
  sizeBytes: number;
  pageCount: number | null;
  charCount: number;
  wordCount: number;
  truncated: boolean;
  keyConcepts: string[];
  preview: string;
  createdAt: string;
  quizCount: number;
}

export interface QuizQuestionDTO {
  id: string;
  order: number;
  type: QuestionType;
  question: string;
  options: string[] | null;
  marks: number;
}

export interface QuizQuestionWithAnswerDTO extends QuizQuestionDTO {
  correctAnswer: string;
  explanation: string;
  sourceExcerpt: string;
}

export interface QuizSummaryDTO {
  id: string;
  title: string;
  difficulty: Difficulty;
  format: QuestionFormat;
  questionCount: number;
  totalMarks: number;
  createdAt: string;
  document: { id: string; fileName: string } | null;
  attempts: number;
  bestPercent: number | null;
  lastPercent: number | null;
  keyConcepts: string[];
  generationNotes: string[];
}

export interface QuizDetailDTO extends QuizSummaryDTO {
  questions: QuizQuestionDTO[];
  inProgressAttemptId: string | null;
}

export interface AttemptAnswerDTO {
  questionId: string;
  response: string;
  isCorrect: boolean | null;
  marksAwarded: number;
  feedback: string | null;
  evaluation: {
    method: 'exact' | 'heuristic' | 'heuristic+llm';
    similarity?: number;
    keywordCoverage?: number;
    verdict: 'correct' | 'partial' | 'incorrect' | 'unanswered';
    uncertain: boolean;
  } | null;
}

export interface AttemptDTO {
  id: string;
  quizId: string;
  status: 'IN_PROGRESS' | 'SUBMITTED';
  startedAt: string;
  submittedAt: string | null;
  score: number | null;
  maxScore: number;
  percent: number | null;
  answers: AttemptAnswerDTO[];
}

export interface AttemptResultDTO extends AttemptDTO {
  quiz: QuizSummaryDTO;
  questions: QuizQuestionWithAnswerDTO[];
  summary: { correct: number; partial: number; incorrect: number; unanswered: number; byType: Record<string, { correct: number; total: number }> };
}

export interface AttemptHistoryItemDTO {
  id: string;
  quizId: string;
  quizTitle: string;
  documentName: string | null;
  submittedAt: string;
  score: number;
  maxScore: number;
  percent: number;
}

// Dashboard

export interface DashboardDTO {
  user: { name: string };
  stats: {
    roadmaps: number;
    averageRoadmapProgress: number | null;
    topicsCompleted: number;
    savedProjects: number;
    quizzesTaken: number;
    averageQuizScore: number | null;
  };
  activeRoadmap: RoadmapSummaryDTO | null;
  roadmaps: RoadmapSummaryDTO[];
  savedProjects: SavedProjectDTO[];
  recentAttempts: AttemptHistoryItemDTO[];
  scoreTrend: { date: string; percent: number; quizTitle: string }[];
  weeklyActivity: { week: string; topicsCompleted: number; quizzesTaken: number }[];
}

export interface AdminOverviewDTO {
  counts: { users: number; activeUsers: number; roadmaps: number; quizzes: number; attempts: number; curatedProjects: number; aiProjects: number };
  users: { id: string; name: string; email: string; role: Role; isActive: boolean; createdAt: string; lastLoginAt: string | null; roadmaps: number; quizzes: number }[];
}
