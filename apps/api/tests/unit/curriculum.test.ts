import { describe, expect, it } from 'vitest';
import { aiRoadmapSchema } from '@copilot/shared';
import { roadmapPrompt } from '../../src/ai/prompts';
import { AREAS, RESOURCES, detectAreas, enrichRoadmap, isTrustedUrl, resourcesForTopic, templatePrompt } from '../../src/modules/roadmaps/curriculum';
import { normaliseRoadmap } from '../../src/modules/roadmaps/roadmap.generation';

const area = (id: string) => AREAS.filter((a) => a.id === id);

describe('curated topic templates (Synopsis: LLM guided by curated topic templates)', () => {
  it('detects the learning area from the goal and preferred area', () => {
    expect(detectAreas('Become a full-stack web developer').map((a) => a.id)).toContain('web');
    expect(detectAreas('Prepare for coding interviews', 'DSA').map((a) => a.id)).toContain('dsa');
    expect(detectAreas('Learn JavaScript').map((a) => a.id)).not.toContain('java');
    expect(detectAreas('Learn to bake bread')).toEqual([]);
  });

  it('puts the reference syllabus into the roadmap prompt', () => {
    const prompt = roadmapPrompt({
      input: { goal: 'Learn web development', learningArea: 'Web Development', currentLevel: 'BEGINNER', existingSkills: [], studyHours: 10, studyHoursUnit: 'PER_WEEK', studyDaysPerWeek: 5, targetDuration: 8, targetDurationUnit: 'WEEKS', pace: 'STEADY', priorityTopics: [] },
      weeklyHours: 10,
      targetWeeks: 8,
      areas: area('web'),
    });
    expect(prompt).toContain('CURATED TOPIC TEMPLATE');
    expect(prompt).toContain('Flexbox');
    expect(prompt).toContain('"subtopics"');
    expect(templatePrompt([])).toBe('');
  });
});

describe('curated resources', () => {
  it('only lists https links on known learning sites', () => {
    for (const r of RESOURCES) {
      expect(r.url.startsWith('https://')).toBe(true);
      expect(isTrustedUrl(r.url)).toBe(true);
    }
    expect(isTrustedUrl('https://made-up-tutorials.example.com/react')).toBe(false);
    expect(isTrustedUrl('http://developer.mozilla.org/en-US/docs/Web/CSS')).toBe(false);
  });

  it('gives web topics MDN, W3Schools and similar documentation', () => {
    const css = resourcesForTopic({ title: 'CSS layout', subtopics: ['Box model', 'Flexbox', 'Grid'] }, area('web'));
    const hosts = css.map((r) => new URL(r.url).hostname);
    expect(hosts).toContain('developer.mozilla.org');
    expect(css.length).toBeGreaterThan(1);
    expect(css.length).toBeLessThanOrEqual(5);
  });

  it("gives DSA topics Striver's A2Z sheet plus LeetCode, GeeksforGeeks and Code360 practice", () => {
    const graphs = resourcesForTopic({ title: 'Graphs', subtopics: ['BFS and DFS', 'Topological sort'] }, area('dsa'));
    const urls = graphs.map((r) => r.url).join(' ');
    expect(urls).toContain('takeuforward.org');
    expect(urls).toContain('leetcode.com');
    expect(urls).toContain('geeksforgeeks.org');
    expect(urls).toContain('naukri.com/code360');
  });

  it('does not borrow resources from areas the student did not choose', () => {
    const vars = resourcesForTopic({ title: 'Variables and data types', subtopics: ['let and const'] }, area('web'));
    expect(vars.every((r) => r.areas.includes('web'))).toBe(true);
  });
});

describe('enriching a generated plan', () => {
  const plan = aiRoadmapSchema.parse({
    title: 'Web plan',
    summary: 'A plan for learning the web.',
    totalWeeks: 2,
    phases: [1, 2].map((n) => ({
      title: `Phase ${n}`,
      description: 'A phase description long enough.',
      durationWeeks: 1,
      objectives: ['Understand the basics'],
      milestone: { title: 'Milestone', description: 'Finish the topics.' },
      checkpoint: { type: 'REVISION', title: 'Revision', description: 'Review your notes.' },
      topics: [
        {
          title: n === 1 ? 'React' : 'CSS',
          description: 'Learn something useful here.',
          estimatedHours: 2,
          subtopics: n === 1 ? ['Hooks'] : ['Flexbox', 'Flexbox', 'Grid', 'Box model'],
          resources: [
            { title: 'Invented tutorial', type: 'ARTICLE', url: 'https://totally-real-tutorials.example.com/x' },
            { title: 'React docs', type: 'DOCUMENTATION', url: 'https://react.dev/reference/react' },
          ],
        },
      ],
    })),
  });
  const enriched = enrichRoadmap(plan, area('web'));
  const react = enriched.phases[0].topics[0];
  const css = enriched.phases[1].topics[0];

  it('drops model links to unknown sites and marks curated links', () => {
    const all = enriched.phases.flatMap((p) => p.topics.flatMap((t) => t.resources));
    expect(all.some((r) => r.url?.includes('example.com'))).toBe(false);
    expect(react.resources.some((r) => r.curated)).toBe(true);
    expect(react.resources.find((r) => r.url === 'https://react.dev/reference/react')?.curated).toBe(false);
  });

  it('removes duplicate subtopics and tops up thin topics from the template', () => {
    expect(css.subtopics.filter((s) => s === 'Flexbox')).toHaveLength(1);
    expect(react.subtopics.length).toBeGreaterThanOrEqual(3);
    expect(react.subtopics).toContain('Hooks');
  });
});

describe('time budget', () => {
  it('scales an under-filled plan up to use the available hours, and says so', () => {
    const plan = aiRoadmapSchema.parse({
      title: 'Plan',
      summary: 'A summary of the plan.',
      totalWeeks: 4,
      phases: [1, 2].map(() => ({
        title: 'Phase',
        description: 'A phase description long enough.',
        durationWeeks: 2,
        objectives: ['Understand the basics'],
        milestone: { title: 'Milestone', description: 'Finish the topics.' },
        checkpoint: { type: 'REVISION', title: 'Revision', description: 'Review your notes.' },
        topics: [{ title: `Topic ${Math.random()}`, description: 'Learn something useful here.', estimatedHours: 3 }],
      })),
    });
    // 6 h planned against 4 weeks x 10 h = 40 h available.
    const { plan: fixed, adjustments } = normaliseRoadmap(plan, 4, 10);
    const hours = fixed.phases.reduce((s, p) => s + p.topics.reduce((t, x) => t + x.estimatedHours, 0), 0);
    expect(hours).toBeGreaterThanOrEqual(30);
    expect(hours).toBeLessThanOrEqual(40);
    expect(adjustments.join(' ')).toMatch(/scaled up/);
  });
});
