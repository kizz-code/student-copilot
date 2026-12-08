import { PROJECT_DOMAINS, type ProjectDomain } from '@copilot/shared';
import { AiError } from '../lib/errors';
import { contentTokens, lexicalSimilarity } from '../nlp/text';
import type { GradingItem, ProjectIdeasMockContext, QuizPromptContext, RoadmapPromptContext } from './prompts';
import type { AiProvider, AiRequest } from './types';

// For development and tests. Selected with AI_PROVIDER=mock and shown as mock mode in the UI
// and API. Builds deterministic, schema-valid output from the request inputs without a language
// model, so validation, persistence and scoring can run without an API key.
export class MockProvider implements AiProvider {
  readonly name = 'mock';
  readonly model = 'mock-deterministic-v1';
  readonly isMock = true;

  async complete(request: AiRequest): Promise<string> {
    const ctx = request.mockContext;
    if (!ctx) throw new AiError('AI_UNAVAILABLE', 'Mock provider received a request without mock context.');
    switch (request.task) {
      case 'roadmap':
        return JSON.stringify(mockRoadmap(ctx as RoadmapPromptContext));
      case 'project-ideas':
        return JSON.stringify(mockProjectIdeas(ctx as ProjectIdeasMockContext));
      case 'quiz':
        return JSON.stringify(mockQuiz(ctx as QuizPromptContext));
      case 'grade-short-answers':
        return JSON.stringify(mockGrades((ctx as { items: GradingItem[] }).items));
    }
  }
}

// Roadmap

function mockRoadmap({ input, weeklyHours, targetWeeks }: RoadmapPromptContext) {
  const goal = input.goal;
  const phaseCount = targetWeeks <= 4 ? 3 : targetWeeks <= 12 ? 4 : 5;
  const shares = phaseCount === 3 ? [0.3, 0.45, 0.25] : phaseCount === 4 ? [0.2, 0.3, 0.3, 0.2] : [0.15, 0.2, 0.25, 0.25, 0.15];
  const capacity = weeklyHours * targetWeeks * 0.85;
  const priority = [...input.priorityTopics];
  const known = input.existingSkills;

  const templates: { title: string; topics: string[]; checkpoint: 'REVISION' | 'ASSESSMENT' }[] = [
    {
      title: input.currentLevel === 'BEGINNER' ? `Foundations of ${goal}` : `Refresh and fill gaps for ${goal}`,
      topics: [
        input.currentLevel === 'BEGINNER' ? 'Core terminology and environment setup' : 'Quick revision of fundamentals',
        known.length ? `Connecting ${known.slice(0, 2).join(' and ')} to the goal` : 'Fundamental concepts and mental models',
        'Essential tools and workflow',
      ],
      checkpoint: 'REVISION',
    },
    { title: 'Core concepts', topics: ['Key building blocks', 'Common patterns and techniques', 'Working with real data and examples'], checkpoint: 'ASSESSMENT' },
    { title: 'Applied practice', topics: ['Guided mini-project', 'Debugging and testing practices', 'Best practices and code quality'], checkpoint: 'REVISION' },
    { title: 'Advanced topics', topics: ['Performance and scalability considerations', 'Security and reliability basics', 'Exploring advanced features'], checkpoint: 'ASSESSMENT' },
    { title: 'Capstone and review', topics: ['Capstone project build', 'Documentation and presentation', 'Final revision of all phases'], checkpoint: 'ASSESSMENT' },
  ];
  const chosen = phaseCount === 3 ? [templates[0], templates[1], templates[4]] : phaseCount === 4 ? [templates[0], templates[1], templates[2], templates[4]] : templates;

  // Put prioritised topics first in the core phases.
  chosen[1] = { ...chosen[1], topics: [...priority.splice(0, 2), ...chosen[1].topics].slice(0, 5) };
  if (priority.length && chosen[2]) chosen[2] = { ...chosen[2], topics: [...priority.splice(0, 3), ...chosen[2].topics].slice(0, 5) };

  const totalTopics = chosen.reduce((n, p) => n + p.topics.length, 0);
  const hoursPerTopic = Math.max(1, Math.round((capacity / totalTopics) * 2) / 2);

  return {
    title: `${goal}: ${targetWeeks}-week plan`,
    summary: `A ${LABEL(input.pace)} ${targetWeeks}-week roadmap for a ${input.currentLevel.toLowerCase()} learner with about ${weeklyHours} hours per week. [Development mock mode: deterministic template output, not AI-generated.]`,
    totalWeeks: targetWeeks,
    phases: chosen.map((p, i) => ({
      title: p.title,
      description: `${p.title} for ${goal}, sized to the student's weekly availability.`,
      durationWeeks: Math.round(targetWeeks * shares[i] * 10) / 10,
      objectives: [`Explain the main ideas of ${p.title.toLowerCase()}`, `Apply ${p.title.toLowerCase()} in a small exercise`],
      milestone: { title: `Milestone ${i + 1}: ${p.title} complete`, description: `Finish all topics in "${p.title}" and the related exercise.` },
      checkpoint: {
        type: p.checkpoint,
        title: p.checkpoint === 'REVISION' ? 'Revision session' : 'Self-assessment',
        description: p.checkpoint === 'REVISION' ? 'Review notes from this phase and summarise key points.' : 'Take a quiz on this phase using your own notes.',
      },
      topics: p.topics.map((t) => ({
        title: t,
        description: `Study ${t.toLowerCase()} as part of ${goal}.`,
        estimatedHours: hoursPerTopic,
        subtopics: [`Key terms in ${t.toLowerCase()}`, `Worked examples of ${t.toLowerCase()}`, `Common mistakes in ${t.toLowerCase()}`],
        exercise: i > 0 ? `Practice exercise for ${t.toLowerCase()}.` : null,
        resources: [],
      })),
    })),
  };
}

const LABEL = (pace: string) => pace.toLowerCase();

// Project ideas

const DOMAIN_TEMPLATES: Record<ProjectDomain, { suffix: string; stack: string[]; skill: string }[]> = {
  'Web Development': [
    { suffix: 'Collaboration Portal', stack: ['React', 'Node.js', 'PostgreSQL'], skill: 'REST APIs' },
    { suffix: 'Booking and Scheduling App', stack: ['Next.js', 'Prisma', 'PostgreSQL'], skill: 'SQL' },
  ],
  'Mobile Development': [{ suffix: 'Companion Mobile App', stack: ['Flutter', 'Firebase'], skill: 'Dart' }],
  'AI / Machine Learning': [
    { suffix: 'Prediction Model with Explainability Dashboard', stack: ['Python', 'Scikit-learn', 'Streamlit'], skill: 'Machine Learning' },
    { suffix: 'Recommendation Engine', stack: ['Python', 'Pandas', 'FastAPI'], skill: 'Python' },
  ],
  'Data Science & Analytics': [{ suffix: 'Analytics Dashboard', stack: ['Python', 'Pandas', 'Plotly'], skill: 'Data Visualization' }],
  Cybersecurity: [{ suffix: 'Threat Detection Toolkit', stack: ['Python', 'Scapy'], skill: 'Networking' }],
  'Cloud & DevOps': [{ suffix: 'CI/CD and Monitoring Pipeline', stack: ['Docker', 'GitHub Actions', 'Grafana'], skill: 'Docker' }],
  'Internet of Things': [{ suffix: 'Sensor Monitoring System', stack: ['Arduino', 'MQTT', 'Node.js'], skill: 'Arduino' }],
  Blockchain: [{ suffix: 'Verification Ledger', stack: ['Solidity', 'Hardhat', 'React'], skill: 'Solidity' }],
  'Game Development': [{ suffix: 'Educational Mini Game', stack: ['Unity', 'C#'], skill: 'C#' }],
  'Natural Language Processing': [{ suffix: 'Text Summariser and Classifier', stack: ['Python', 'Hugging Face', 'FastAPI'], skill: 'NLP' }],
  'Computer Vision': [{ suffix: 'Image Recognition Assistant', stack: ['Python', 'OpenCV', 'PyTorch'], skill: 'OpenCV' }],
  'Systems & Networking': [{ suffix: 'Network Traffic Visualiser', stack: ['Go', 'WebSockets'], skill: 'Networking' }],
};

function mockProjectIdeas({ prefs, count, excludeTitles }: ProjectIdeasMockContext) {
  const domains: ProjectDomain[] = prefs.preferredDomains.length ? prefs.preferredDomains : ['Web Development', 'AI / Machine Learning', 'Data Science & Analytics'];
  const themes = prefs.interests.length ? prefs.interests : ['Campus', 'Student Wellbeing', 'Study Group'];
  const excluded = new Set(excludeTitles.map((t) => t.toLowerCase()));
  const ideas = [];
  for (let i = 0; ideas.length < count && i < count * 6; i++) {
    const domain = domains[i % domains.length] ?? PROJECT_DOMAINS[0];
    const tplList = DOMAIN_TEMPLATES[domain];
    const tpl = tplList[Math.floor(i / domains.length) % tplList.length];
    const theme = themes[i % themes.length];
    const title = `${capitalise(theme)} ${tpl.suffix}`;
    if (excluded.has(title.toLowerCase())) continue;
    excluded.add(title.toLowerCase());
    const studentSkills = prefs.skills.slice(0, 3).map((s) => s.name);
    ideas.push({
      title,
      description: `Build a ${tpl.suffix.toLowerCase()} focused on ${theme.toLowerCase()}. The project combines ${tpl.stack.join(', ')} into a working prototype that students can demo. [Development mock mode: template-based idea, not AI-generated.]`,
      domain,
      difficulty: prefs.difficulty === 'ANY' ? 'INTERMEDIATE' : prefs.difficulty,
      requiredSkills: [...new Set([...studentSkills, tpl.skill])],
      estimatedWeeks: Math.max(1, Math.min(prefs.availableWeeks, 4 + i * 2)),
      learningOutcomes: [`Design and build a ${tpl.suffix.toLowerCase()}`, `Practise ${tpl.skill} in a realistic setting`],
      techStack: tpl.stack,
      prerequisites: [`Basic ${tpl.skill}`],
      extensions: ['Add user analytics', 'Deploy to the cloud'],
      projectType: domain === 'Mobile Development' ? 'Mobile App' : domain === 'AI / Machine Learning' ? 'ML Model' : 'Web App',
      whyItFits: `Uses your ${studentSkills.join(', ') || 'existing'} skills and matches your interest in ${theme}.`,
    });
  }
  return { ideas };
}

function capitalise(s: string) {
  return s
    .split(' ')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

// Quiz

function mockQuiz(ctx: QuizPromptContext) {
  const text = ctx.sections.map((s) => s.text).join('\n');
  const sentences = text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 40 && s.length <= 300);

  const conceptTerms = ctx.keyConcepts.map((c) => c.toLowerCase());
  const vocabulary = [...new Set(contentTokens(text).filter((t) => t.length >= 5 && /^[a-z]+$/.test(t)))];

  const questions: unknown[] = [];
  const used = new Set<string>();
  for (const sentence of sentences) {
    if (questions.length >= ctx.count) break;
    const lower = sentence.toLowerCase();
    const term =
      conceptTerms.find((c) => lower.includes(c) && !used.has(c)) ??
      contentTokens(sentence)
        .filter((t) => t.length >= 6 && /^[a-z]+$/.test(t) && !used.has(t))
        .sort((a, b) => b.length - a.length)[0];
    if (!term) continue;
    const idx = lower.indexOf(term);
    if (idx < 0) continue;
    used.add(term);
    const answer = sentence.slice(idx, idx + term.length);
    const blanked = `${sentence.slice(0, idx)}_____${sentence.slice(idx + term.length)}`;

    const wantShort = ctx.format === 'SHORT_ANSWER' || (ctx.format === 'MIXED' && questions.length % 3 === 2);
    if (wantShort) {
      questions.push({
        type: 'SHORT_ANSWER',
        question: `According to your notes, which term completes this statement? "${blanked}"`,
        options: null,
        correctAnswer: answer,
        explanation: `Your notes state: "${sentence}"`,
        sourceExcerpt: sentence,
        marks: 2,
      });
    } else {
      const distractors = [...new Set([...conceptTerms, ...vocabulary])]
        .filter((t) => t !== term.toLowerCase() && !lower.includes(t))
        .slice(questions.length, questions.length + 3);
      if (distractors.length < 3) continue;
      const options = [answer, ...distractors];
      const rotate = questions.length % 4;
      questions.push({
        type: 'MCQ',
        question: `Fill in the blank based on your notes: "${blanked}"`,
        options: [...options.slice(rotate), ...options.slice(0, rotate)],
        correctAnswer: answer,
        explanation: `Your notes state: "${sentence}"`,
        sourceExcerpt: sentence,
        marks: 1,
      });
    }
  }
  return { keyConcepts: ctx.keyConcepts.slice(0, 10), questions };
}

// Grading

function mockGrades(items: GradingItem[]) {
  return {
    grades: items.map((it) => {
      const sim = lexicalSimilarity(it.response, it.modelAnswer);
      const verdict = sim >= 0.6 ? 'correct' : sim >= 0.3 ? 'partial' : 'incorrect';
      return { id: it.id, verdict, reason: `Mock grader (development mode): lexical overlap ${sim.toFixed(2)}.` };
    }),
  };
}
