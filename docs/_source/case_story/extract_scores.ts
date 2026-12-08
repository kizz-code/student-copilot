/**
 * Reads the real roadmap record and replays the project's own link matching for every topic,
 * writing the scores the case-story page shows. Read-only: imports the project's code, changes nothing.
 *
 *   npx tsx docs/_source/case_story/extract_scores.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AREAS, RESOURCES, detectAreas, resourcesForTopic } from '../../../apps/api/src/modules/roadmaps/curriculum';

const here = path.dirname(fileURLToPath(import.meta.url));
const record = JSON.parse(fs.readFileSync(path.join(here, 'record-roadmap.json'), 'utf8'));
const inputs = record.inputs;

const areas = detectAreas(inputs.goal, inputs.learningArea, ...(inputs.priorityTopics ?? []));

// Same matching rule as curriculum.ts (mentions + score), repeated here only to expose the numbers;
// the final picks are taken from resourcesForTopic itself and compared below.
function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function mentions(text: string, tag: string) {
  const t = tag.toLowerCase();
  const stem = t.length > 4 ? t.replace(/(es|s)$/, '') : t;
  return new RegExp(`(^|[^a-z0-9])(${escapeRe(t)}|${escapeRe(stem)}(s|es)?)($|[^a-z0-9])`).test(text);
}
const areaIds = new Set(areas.map((a) => a.id));

const topics = record.phases.flatMap((p: any) => p.topics.map((t: any) => ({ phase: p.title, ...t })));
const out = topics.map((t: any) => {
  const titleText = t.title.toLowerCase();
  const allText = `${titleText} \n ${t.subtopics.join(' \n ').toLowerCase()}`;
  const scored = RESOURCES.map((r) => {
    const inArea = r.areas.some((a) => areaIds.has(a));
    let score = 0;
    const hits: string[] = [];
    for (const tag of r.tags) {
      if (mentions(titleText, tag)) {
        score += 3;
        hits.push(`${tag} (in title, +3)`);
      } else if (mentions(allText, tag)) {
        score += 1;
        hits.push(`${tag} (in subtopics, +1)`);
      }
    }
    if (!inArea) score = 0;
    return { title: r.title, url: r.url, type: r.type, score: score + (inArea && score > 0 ? 1 : 0), hits };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  const picked = resourcesForTopic({ title: t.title, subtopics: t.subtopics }, areas).map((r) => r.url);
  const stored = t.resources.map((r: any) => r.url);
  return {
    title: t.title,
    subtopics: t.subtopics,
    scored,
    picked,
    matchesStored: JSON.stringify(picked) === JSON.stringify(stored),
  };
});

const result = {
  detectedAreas: areas.map((a) => ({ id: a.id, label: a.label })),
  webTemplate: AREAS.find((a) => a.id === 'web')!.template,
  curatedTotal: RESOURCES.length,
  topics: out,
};
fs.writeFileSync(path.join(here, 'scores.json'), JSON.stringify(result, null, 1));
console.log(`areas: ${result.detectedAreas.map((a) => a.id).join(', ')}; curated links: ${result.curatedTotal}`);
for (const t of out) console.log(`${t.matchesStored ? 'same as stored' : 'DIFFERS'}  ${t.title}: ${t.scored.slice(0, 7).map((s: any) => `${s.title}=${s.score}`).join(', ')}`);
