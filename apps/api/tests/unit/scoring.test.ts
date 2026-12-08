import { describe, expect, it } from 'vitest';
import { recommendationInputSchema, type RecommendationInput } from '@copilot/shared';
import {
  difficultyFit,
  inferLevel,
  normalizeSkill,
  normalizeWeights,
  scoreProject,
  skillMatch,
  timeFeasibility,
  type ScorableProject,
} from '../../src/recommendation/scoring';

const weights = { skillMatch: 0.3, domainInterest: 0.2, difficultyFit: 0.15, objectiveAlignment: 0.25, timeFeasibility: 0.1 };

const prefs: RecommendationInput = recommendationInputSchema.parse({
  skills: [
    { name: 'React', level: 'INTERMEDIATE' },
    { name: 'Node.js', level: 'INTERMEDIATE' },
    { name: 'SQL', level: 'BEGINNER' },
  ],
  interests: ['education'],
  preferredDomains: ['Web Development'],
  difficulty: 'INTERMEDIATE',
  learningObjectives: 'Learn to build full-stack web apps with authentication',
  availableWeeks: 8,
});

const webProject: ScorableProject = {
  title: 'Online Examination System',
  description: 'A role-based exam platform for education with auto-grading.',
  domain: 'Web Development',
  difficulty: 'INTERMEDIATE',
  requiredSkills: ['React', 'Node.js', 'SQL', 'REST APIs'],
  techStack: ['Next.js', 'Express', 'PostgreSQL'],
  learningOutcomes: ['Role-based access control'],
  estimatedWeeks: 8,
  projectType: 'Web App',
};

const mlProject: ScorableProject = {
  title: 'Traffic Sign Recognition',
  description: 'Train a CNN to recognise traffic signs.',
  domain: 'AI / Machine Learning',
  difficulty: 'ADVANCED',
  requiredSkills: ['Python', 'Deep Learning', 'OpenCV'],
  techStack: ['PyTorch'],
  learningOutcomes: ['Real-time inference'],
  estimatedWeeks: 16,
  projectType: 'ML Model',
};

describe('content-based scoring components', () => {
  it('normalises skill aliases', () => {
    expect(normalizeSkill('ReactJS')).toBe('react');
    expect(normalizeSkill('nodejs')).toBe('node.js');
    expect(normalizeSkill('  JS ')).toBe('javascript');
    expect(normalizeSkill('Postgres')).toBe('postgresql');
  });

  it('credits skills by proficiency and gives partial credit for related skills', () => {
    const r = skillMatch(prefs.skills, ['React', 'Node.js', 'SQL', 'REST APIs']);
    // 0.85 + 0.85 + 0.6 + 0 = 2.3 / 4
    expect(r.value).toBeCloseTo(0.575, 3);
    expect(r.matched).toEqual(['React', 'Node.js', 'SQL']);
    expect(r.gaps).toEqual(['REST APIs']);

    const related = skillMatch([{ name: 'JavaScript', level: 'ADVANCED' }], ['TypeScript']);
    expect(related.value).toBeCloseTo(0.4, 5);
    expect(related.gaps).toEqual(['TypeScript']);
  });

  it('scores difficulty fit by distance and infers the level when preference is ANY', () => {
    expect(difficultyFit('INTERMEDIATE', 'INTERMEDIATE', 'BEGINNER')).toBe(1);
    expect(difficultyFit('ADVANCED', 'INTERMEDIATE', 'BEGINNER')).toBe(0.5);
    expect(difficultyFit('ADVANCED', 'BEGINNER', 'BEGINNER')).toBe(0.1);
    expect(inferLevel([{ name: 'a', level: 'ADVANCED' }, { name: 'b', level: 'ADVANCED' }])).toBe('ADVANCED');
    expect(difficultyFit('BEGINNER', 'ANY', 'BEGINNER')).toBe(1);
  });

  it('scores time feasibility linearly beyond the available time', () => {
    expect(timeFeasibility(6, 8)).toBe(1);
    expect(timeFeasibility(12, 8)).toBe(0.5);
    expect(timeFeasibility(16, 8)).toBe(0);
  });

  it('normalises weights to sum to 1 and rejects all-zero weights', () => {
    const w = normalizeWeights({ skillMatch: 3, domainInterest: 2, difficultyFit: 1.5, objectiveAlignment: 2.5, timeFeasibility: 1 });
    expect(Object.values(w).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
    expect(w.skillMatch).toBeCloseTo(0.3, 10);
    expect(() => normalizeWeights({ skillMatch: 0, domainInterest: 0, difficultyFit: 0, objectiveAlignment: 0, timeFeasibility: 0 })).toThrow();
  });
});

describe('scoreProject', () => {
  it('ranks a well-matched project above a poorly matched one and stays within [0,1]', () => {
    const good = scoreProject(prefs, webProject, 0.8, weights, 'tfidf');
    const bad = scoreProject(prefs, mlProject, 0.1, weights, 'tfidf');
    expect(good.score).toBeGreaterThan(bad.score);
    for (const r of [good, bad]) {
      expect(r.score).toBeGreaterThanOrEqual(0);
      expect(r.score).toBeLessThanOrEqual(1);
    }
    expect(good.score).toBeGreaterThan(0.7);
    expect(bad.score).toBeLessThan(0.3);
  });

  it('computes the documented weighted sum exactly', () => {
    const r = scoreProject(prefs, webProject, 0.8, weights, 'tfidf');
    const b = r.breakdown;
    const expected = 0.3 * b.skillMatch + 0.2 * b.domainInterest + 0.15 * b.difficultyFit + 0.25 * b.objectiveAlignment + 0.1 * b.timeFeasibility;
    expect(r.score).toBeCloseTo(expected, 2);
  });

  it('explains why a project was selected and lists skill gaps', () => {
    const r = scoreProject(prefs, webProject, 0.8, weights, 'sentence-transformer');
    expect(r.reasons.join(' ')).toMatch(/3 of 4 required skills/);
    expect(r.reasons.join(' ')).toMatch(/preferred domain/);
    expect(r.reasons.join(' ')).toMatch(/all-MiniLM-L6-v2/);
    expect(r.skillGaps).toEqual(['REST APIs']);
  });

  it('warns when the estimate exceeds the available time', () => {
    const r = scoreProject(prefs, { ...webProject, estimatedWeeks: 12 }, 0.8, weights, 'tfidf');
    expect(r.breakdown.timeFeasibility).toBe(0.5);
    expect(r.reasons.join(' ')).toMatch(/exceeds your 8 available weeks/);
  });

  it('adds a small bonus for the preferred project type', () => {
    const typed = { ...prefs, projectType: 'Web App' as const };
    expect(scoreProject(typed, webProject, 0.5, weights, 'tfidf').score).toBeGreaterThan(scoreProject(prefs, webProject, 0.5, weights, 'tfidf').score);
  });
});
