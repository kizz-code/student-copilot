export const SKILL_LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;
export type SkillLevel = (typeof SKILL_LEVELS)[number];

export const DIFFICULTIES = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

export const LEARNING_PACES = ['RELAXED', 'STEADY', 'INTENSIVE'] as const;
export type LearningPace = (typeof LEARNING_PACES)[number];

export const PROJECT_DOMAINS = [
  'Web Development',
  'Mobile Development',
  'AI / Machine Learning',
  'Data Science & Analytics',
  'Cybersecurity',
  'Cloud & DevOps',
  'Internet of Things',
  'Blockchain',
  'Game Development',
  'Natural Language Processing',
  'Computer Vision',
  'Systems & Networking',
] as const;
export type ProjectDomain = (typeof PROJECT_DOMAINS)[number];

export const PROJECT_TYPES = ['Web App', 'Mobile App', 'Desktop App', 'CLI / Tool', 'ML Model', 'Data Pipeline', 'API / Backend', 'Embedded / Hardware', 'Research Prototype'] as const;
export type ProjectType = (typeof PROJECT_TYPES)[number];

export const QUESTION_FORMATS = ['MCQ', 'SHORT_ANSWER', 'MIXED'] as const;
export type QuestionFormat = (typeof QUESTION_FORMATS)[number];

export const QUESTION_TYPES = ['MCQ', 'SHORT_ANSWER'] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const LABELS = {
  BEGINNER: 'Beginner',
  INTERMEDIATE: 'Intermediate',
  ADVANCED: 'Advanced',
  RELAXED: 'Relaxed',
  STEADY: 'Steady',
  INTENSIVE: 'Intensive',
  MCQ: 'Multiple choice',
  SHORT_ANSWER: 'Short answer',
  MIXED: 'Mixed',
} as const;

/** Suggestions for the searchable skill selector. Students can still type any skill. */
export const COMMON_SKILLS = [
  'HTML', 'CSS', 'JavaScript', 'TypeScript', 'React', 'Next.js', 'Node.js', 'Express', 'Python', 'Django', 'Flask',
  'FastAPI', 'Java', 'Spring Boot', 'Kotlin', 'Android', 'Swift', 'Flutter', 'Dart', 'C', 'C++', 'C#', 'Go', 'Rust',
  'SQL', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'Git', 'Docker', 'Kubernetes', 'AWS', 'Linux', 'Bash',
  'REST APIs', 'GraphQL', 'Tailwind CSS', 'Machine Learning', 'Deep Learning', 'NumPy', 'Pandas', 'Scikit-learn',
  'TensorFlow', 'PyTorch', 'OpenCV', 'NLP', 'Statistics', 'Data Visualization', 'Power BI', 'Excel', 'Tableau',
  'Networking', 'Cryptography', 'Ethical Hacking', 'Solidity', 'Arduino', 'Raspberry Pi', 'Unity', 'Figma',
  'Data Structures', 'Algorithms', 'Operating Systems', 'DBMS',
] as const;

export const UPLOAD_ACCEPTED_EXTENSIONS = ['.pdf', '.docx', '.txt'] as const;
export const QUIZ_MIN_QUESTIONS = 3;
export const QUIZ_MAX_QUESTIONS = 20;
