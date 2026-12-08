import { describe, expect, it } from 'vitest';
import { aiProjectIdeaSchema, aiQuizQuestionSchema, recommendationInputSchema, registerSchema } from './schemas';

describe('shared validation schemas', () => {
  it('reports empty required fields as required', () => {
    const r = registerSchema.safeParse({ name: '', email: '', password: '' });
    expect(r.success).toBe(false);
    const messages = r.error!.issues.map((i) => i.message);
    expect(messages).toContain('Name is required');
    expect(messages).toContain('Email is required');
  });

  it('normalises emails and dedupes skills case-insensitively', () => {
    expect(registerSchema.parse({ name: 'Ravi', email: '  Ravi@Example.COM ', password: 'Password1' }).email).toBe('ravi@example.com');
    const prefs = recommendationInputSchema.parse({
      skills: [
        { name: 'React', level: 'BEGINNER' },
        { name: 'react', level: 'ADVANCED' },
      ],
      interests: ['AI'],
      availableWeeks: 6,
    });
    expect(prefs.skills).toEqual([{ name: 'react', level: 'ADVANCED' }]);
  });

  it('requires some personalisation signal for recommendations', () => {
    expect(recommendationInputSchema.safeParse({ skills: [{ name: 'Go', level: 'BEGINNER' }], interests: [], availableWeeks: 4 }).success).toBe(false);
  });

  it('validates MCQ answer keys and option counts', () => {
    const base = { type: 'multiple choice', question: 'Which pigment absorbs light?', options: ['Chlorophyll', 'Keratin', 'Melanin', 'Haemoglobin'], correctAnswer: 'chlorophyll', explanation: 'The notes say so.', sourceExcerpt: 'Chlorophyll is the green pigment' };
    expect(aiQuizQuestionSchema.safeParse(base).success).toBe(true);
    expect(aiQuizQuestionSchema.safeParse({ ...base, correctAnswer: 'Insulin' }).success).toBe(false);
    expect(aiQuizQuestionSchema.safeParse({ ...base, options: ['A', 'B'] }).success).toBe(false);
  });

  it('rejects project ideas outside the known domains', () => {
    const idea = {
      title: 'Campus Energy Dashboard',
      description: 'A dashboard that visualises electricity usage across campus buildings for students.',
      domain: 'Astrology',
      difficulty: 'beginner',
      requiredSkills: ['Python'],
      estimatedWeeks: 4,
      learningOutcomes: ['Charts'],
      techStack: ['Python'],
      whyItFits: 'Matches your Python skills.',
    };
    expect(aiProjectIdeaSchema.safeParse(idea).success).toBe(false);
    expect(aiProjectIdeaSchema.safeParse({ ...idea, domain: 'Data Science & Analytics' }).success).toBe(true);
  });
});
