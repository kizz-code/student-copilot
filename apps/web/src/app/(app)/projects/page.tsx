'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { BrainCircuit, SearchX, SlidersHorizontal } from 'lucide-react';
import { ProposedIcon } from '@/components/metro';
import { toast } from 'sonner';
import {
  COMMON_SKILLS,
  DIFFICULTIES,
  PROJECT_DOMAINS,
  PROJECT_TYPES,
  recommendationInputSchema,
  type Difficulty,
  type ProfileDTO,
  type ProjectDomain,
  type ProjectType,
  type RecommendationDTO,
  type RecommendationResultDTO,
  type SavedProjectDTO,
} from '@copilot/shared';
import { ProjectCard } from '@/components/project-card';
import { Button } from '@/components/ui/button';
import { Field, Input, Segmented, Select, Textarea } from '@/components/ui/field';
import { EmptyState, ErrorState, Notice, PageHeader, Panel, Skeleton } from '@/components/ui/feedback';
import { ChipSelect, SkillEditor, TagInput, type SkillValue } from '@/components/ui/tag-input';
import { api, errorMessage } from '@/lib/api';
import { label } from '@/lib/format';
import { useSystemStatus } from '@/lib/hooks';

type Prefs = {
  skills: SkillValue[];
  interests: string[];
  preferredDomains: ProjectDomain[];
  difficulty: Difficulty | 'ANY';
  learningObjectives: string;
  previousProjects: string;
  availableWeeks: string;
  projectType: ProjectType | 'ANY';
};

type Filters = { domain?: ProjectDomain; difficulty?: Difficulty };

const INTERESTS = ['Healthcare', 'Education', 'Finance', 'Agriculture', 'Sustainability', 'Gaming', 'Social impact', 'Accessibility', 'Security', 'Automation'];

export default function ProjectsPage() {
  const status = useSystemStatus();
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [filters, setFilters] = useState<Filters>({});
  const [result, setResult] = useState<RecommendationResultDTO | null>(null);
  const [extra, setExtra] = useState<RecommendationDTO[]>([]);
  const [extraRejected, setExtraRejected] = useState<{ title: string; reason: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [failure, setFailure] = useState<Error | null>(null);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [savingId, setSavingId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(true);
  const resultsRef = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    Promise.all([api<{ profile: ProfileDTO }>('/profile'), api<{ saved: SavedProjectDTO[] }>('/projects/saved')])
      .then(([{ profile }, { saved }]) => {
        setSaved(new Set(saved.map((s) => s.project.id)));
        const last = profile.lastRecommendationPreferences;
        setPrefs(
          last
            ? {
                skills: last.skills,
                interests: last.interests,
                preferredDomains: last.preferredDomains,
                difficulty: last.difficulty,
                learningObjectives: last.learningObjectives ?? '',
                previousProjects: last.previousProjects ?? '',
                availableWeeks: String(last.availableWeeks),
                projectType: last.projectType,
              }
            : {
                skills: profile.skills,
                interests: profile.interests,
                preferredDomains: profile.preferredDomains.slice(0, 5),
                difficulty: 'ANY',
                learningObjectives: profile.learningGoals ?? '',
                previousProjects: '',
                availableWeeks: '8',
                projectType: 'ANY',
              },
        );
      })
      .catch((e) => {
        toast.error(`Could not load your profile: ${errorMessage(e)}`);
        setPrefs({ skills: [], interests: [], preferredDomains: [], difficulty: 'ANY', learningObjectives: '', previousProjects: '', availableWeeks: '8', projectType: 'ANY' });
      });
  }, []);

  const parsedPrefs = () => {
    if (!prefs) return null;
    const parsed = recommendationInputSchema.safeParse({ ...prefs, availableWeeks: Number(prefs.availableWeeks) });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      setErrors(next);
      setShowForm(true);
      return null;
    }
    setErrors({});
    return parsed.data;
  };

  // Ranks without filters: the domain/difficulty filters are applied on the client so that
  // changing them never starts another (paid, slow) AI generation.
  async function recommend() {
    if (inFlight.current) return;
    const preferences = parsedPrefs();
    if (!preferences) return;
    inFlight.current = true;
    setBusy(true);
    setFailure(null);
    setMoreError(null);
    try {
      const data = await api<RecommendationResultDTO>('/projects/recommendations', { method: 'POST', body: { preferences, filters: {} } });
      setResult(data);
      setExtra([]);
      setExtraRejected([]);
      setShowForm(false);
      requestAnimationFrame(() => resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (e) {
      setFailure(e as Error);
    } finally {
      setBusy(false);
      inFlight.current = false;
    }
  }

  async function generateMore() {
    const preferences = parsedPrefs();
    if (!preferences || moreBusy) return;
    setMoreBusy(true);
    setMoreError(null);
    try {
      const shown = [...(result?.recommendations ?? []), ...(result?.generated ?? []), ...extra].map((r) => r.project.title);
      const data = await api<{ generated: RecommendationDTO[]; rejected: { title: string; reason: string }[] }>('/projects/generate-more', {
        method: 'POST',
        body: { preferences, filters, excludeTitles: shown.slice(0, 60), count: 3 },
      });
      setExtra((prev) => [...prev, ...data.generated]);
      setExtraRejected((prev) => [...prev, ...data.rejected]);
      if (!data.generated.length) setMoreError('None of the AI suggestions passed validation this time (see the rejected list). You can ask again or adjust your preferences.');
      else toast.success(`${data.generated.length} new idea${data.generated.length === 1 ? '' : 's'} added`);
    } catch (e) {
      // Existing recommendations stay on screen.
      setMoreError(errorMessage(e));
    } finally {
      setMoreBusy(false);
    }
  }

  async function toggleSave(id: string) {
    if (savingId) return;
    setSavingId(id);
    const isSaved = saved.has(id);
    try {
      await api(`/projects/${id}/save`, { method: isSaved ? 'DELETE' : 'POST', body: isSaved ? undefined : {} });
      setSaved((prev) => {
        const next = new Set(prev);
        if (isSaved) next.delete(id);
        else next.add(id);
        return next;
      });
      toast.success(isSaved ? 'Removed from your shortlist' : 'Saved to your shortlist');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSavingId(null);
    }
  }

  const applyFilters = (next: Filters) => setFilters(next);

  const matchesFilters = (r: RecommendationDTO) =>
    (!filters.domain || r.project.domain === filters.domain) && (!filters.difficulty || r.project.difficulty === filters.difficulty);
  const allGenerated = useMemo(() => [...(result?.generated ?? []), ...extra], [result, extra]);
  const catalogMatches = result ? result.recommendations.filter(matchesFilters) : [];
  const generated = allGenerated.filter(matchesFilters);
  const rejected = [...(result?.meta.rejectedGenerated ?? []), ...extraRejected];
  const filtering = Boolean(filters.domain || filters.difficulty);
  const nothingRanked = result && result.recommendations.length === 0 && allGenerated.length === 0;
  const nothingForFilter = result && !nothingRanked && catalogMatches.length === 0 && generated.length === 0;
  const aiUnavailable = status ? !status.ai.configured : false;

  if (!prefs) return <Skeleton className="h-[620px]" />;

  const set = <K extends keyof Prefs>(k: K, v: Prefs[K]) => setPrefs({ ...prefs, [k]: v });

  return (
    <>
      <PageHeader
        title="Project recommendations"
        description="Curated sample projects are ranked against your profile with content-based filtering and semantic similarity. When too few fit, AI suggests new ideas, clearly labelled."
      />

      {result && !showForm ? (
        <Panel className="mb-6 flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-ink-2">
            <span className="font-medium text-ink">{prefs.skills.length} skills</span> · {prefs.preferredDomains.join(', ') || 'any domain'} ·{' '}
            {prefs.difficulty === 'ANY' ? 'any difficulty' : label(prefs.difficulty)} · {prefs.availableWeeks} weeks
          </p>
          <Button variant="secondary" size="sm" icon={<SlidersHorizontal className="size-4" />} onClick={() => setShowForm(true)}>
            Edit preferences
          </Button>
        </Panel>
      ) : (
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void recommend();
          }}
        >
          <Panel className="mb-6 grid grid-cols-1 gap-6 p-6 sm:p-8 lg:grid-cols-2">
            <div className="space-y-6">
              <Field label="Technical skills and proficiency" required error={errors.skills}>
                {(p) => (
                  <SkillEditor id={p.id} invalid={p['aria-invalid']} describedBy={p['aria-describedby']} value={prefs.skills} onChange={(v) => set('skills', v)} suggestions={COMMON_SKILLS} />
                )}
              </Field>
              <Field label="Interests" hint="Themes you would enjoy working on." error={errors.interests}>
                {(p) => (
                  <TagInput id={p.id} invalid={p['aria-invalid']} describedBy={p['aria-describedby']} value={prefs.interests} onChange={(v) => set('interests', v)} suggestions={INTERESTS} placeholder="e.g. Healthcare, Education" />
                )}
              </Field>
              <div>
                <p className="mb-2 text-sm font-medium text-ink-2">
                  Preferred domains <span className="font-normal text-muted">(up to 5)</span>
                </p>
                <ChipSelect label="Preferred domains" options={PROJECT_DOMAINS} value={prefs.preferredDomains} onChange={(v) => set('preferredDomains', v)} max={5} />
              </div>
            </div>
            <div className="space-y-6">
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-ink-2">Preferred difficulty</span>
                <Segmented
                  label="Preferred difficulty"
                  value={prefs.difficulty}
                  onChange={(v) => set('difficulty', v)}
                  options={[{ value: 'ANY', label: 'Match my level' }, ...DIFFICULTIES.map((d) => ({ value: d, label: label(d) }))]}
                />
              </div>
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label="Time available (weeks)" required error={errors.availableWeeks}>
                  {(p) => <Input {...p} type="number" min={1} max={52} value={prefs.availableWeeks} onChange={(e) => set('availableWeeks', e.target.value)} />}
                </Field>
                <Field label="Project type" error={errors.projectType}>
                  {(p) => (
                    <Select {...p} value={prefs.projectType} onChange={(e) => set('projectType', e.target.value as ProjectType | 'ANY')}>
                      <option value="ANY">Any type</option>
                      {PROJECT_TYPES.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </Select>
                  )}
                </Field>
              </div>
              <Field label="Learning objectives" optional hint="What you want to get better at through this project." error={errors.learningObjectives}>
                {(p) => (
                  <Textarea {...p} maxLength={1000} value={prefs.learningObjectives} onChange={(e) => set('learningObjectives', e.target.value)} placeholder="e.g. Learn real-time features and authentication in a full-stack app" />
                )}
              </Field>
              <Field label="Previous projects" optional hint="Used when AI suggests new ideas, so it does not suggest something you have already built." error={errors.previousProjects}>
                {(p) => <Textarea {...p} rows={2} maxLength={1000} value={prefs.previousProjects} onChange={(e) => set('previousProjects', e.target.value)} placeholder="e.g. To-do app in React, weather dashboard" />}
              </Field>
              <div className="flex flex-wrap justify-end gap-2">
                {result && (
                  <Button variant="ghost" onClick={() => setShowForm(false)}>
                    Cancel
                  </Button>
                )}
                <Button type="submit" loading={busy} icon={<BrainCircuit className="size-4" />}>
                  {busy ? 'Ranking projects…' : 'Recommend projects'}
                </Button>
              </div>
            </div>
          </Panel>
        </form>
      )}

      {failure && (
        <ErrorState
          className="mb-6"
          title="Recommendations could not be loaded"
          message={errorMessage(failure)}
          onRetry={() => recommend()}
          retrying={busy}
        />
      )}

      <div ref={resultsRef} className="scroll-mt-6">
        {busy && !result && (
          <div className="space-y-4" aria-busy="true">
            <p className="text-sm text-muted">Ranking the catalog against your profile… if too few projects fit, AI ideas are generated too (up to ~20 seconds).</p>
            <Skeleton className="h-56" />
            <Skeleton className="h-56" />
          </div>
        )}

        {result && (
          <>
            <div className="mb-5 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <Select
                  aria-label="Filter by domain"
                  className="h-9 w-56 text-sm"
                  value={filters.domain ?? ''}
                  onChange={(e) => applyFilters({ ...filters, domain: (e.target.value || undefined) as ProjectDomain | undefined })}
                >
                  <option value="">All domains</option>
                  {PROJECT_DOMAINS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </Select>
                <Segmented
                  label="Filter by difficulty"
                  value={filters.difficulty ?? 'ALL'}
                  onChange={(v) => applyFilters({ ...filters, difficulty: v === 'ALL' ? undefined : (v as Difficulty) })}
                  options={[{ value: 'ALL', label: 'All levels' }, ...DIFFICULTIES.map((d) => ({ value: d, label: label(d) }))]}
                />
                {busy && <span className="text-sm text-muted">Updating…</span>}
                {filtering && !busy && (
                  <span className="text-sm text-muted" aria-live="polite">
                    Showing {catalogMatches.length + generated.length} of {result.recommendations.length + allGenerated.length}
                  </span>
                )}
              </div>
              <p className="text-[13px] text-muted">
                {result.meta.candidatesConsidered} catalog projects ranked ·{' '}
                {result.meta.similarityMode === 'sentence-transformer' ? 'semantic similarity: all-MiniLM-L6-v2' : 'text similarity: TF-IDF (sentence model unavailable)'}
              </p>
            </div>

            {nothingRanked ? (
              <EmptyState icon={SearchX} title="No suitable project found">
                <p>Nothing in the catalog reached the relevance threshold for these preferences{result.meta.aiFallbackError ? ', and AI suggestions could not be generated' : ''}.</p>
                <p className="mt-2">Try widening your domains, choosing “Match my level” or allowing more weeks.</p>
                {result.meta.aiFallbackError && <p className="mt-2 text-bad-600">{result.meta.aiFallbackError}</p>}
              </EmptyState>
            ) : nothingForFilter ? (
              <EmptyState
                icon={SearchX}
                title="None of your ranked projects match this filter"
                action={
                  <div className="flex flex-col items-center gap-3">
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button variant="ai" loading={moreBusy} disabled={aiUnavailable} onClick={generateMore} icon={<ProposedIcon />}>
                        Generate ideas for this filter
                      </Button>
                      <Button variant="secondary" onClick={() => applyFilters({})}>
                        Clear filters
                      </Button>
                    </div>
                    {moreError && <p className="max-w-md text-sm text-bad-600">{moreError}</p>}
                  </div>
                }
              >
                <p>
                  Your top {result.recommendations.length + allGenerated.length} result{result.recommendations.length + allGenerated.length === 1 ? '' : 's'} include nothing
                  {filters.domain ? ` in ${filters.domain}` : ''}
                  {filters.difficulty ? ` at ${label(filters.difficulty).toLowerCase()} level` : ''}. AI can suggest new ideas for this filter; they are labelled as AI ideas.
                </p>
              </EmptyState>
            ) : (
              <div className="space-y-8">
                {catalogMatches.length > 0 && (
                  <section aria-labelledby="db-results">
                    <h2 id="db-results" className="mb-3 text-lg font-extrabold">
                      Best matches from the catalog <span className="text-sm font-normal text-muted">({catalogMatches.length})</span>
                    </h2>
                    <div className="space-y-4" data-stagger>
                      {catalogMatches.map((r) => (
                        <ProjectCard
                          key={r.project.id}
                          project={r.project}
                          recommendation={r}
                          weights={result.meta.weights}
                          saved={saved.has(r.project.id)}
                          saving={savingId === r.project.id}
                          onToggleSave={() => toggleSave(r.project.id)}
                        />
                      ))}
                    </div>
                  </section>
                )}

                <section aria-labelledby="ai-results">
                  <div className="mb-3 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
                    <div>
                      <h2 id="ai-results" className="text-lg font-extrabold">
                        AI-generated ideas
                      </h2>
                      <p className="mt-0.5 text-sm text-muted">
                        {result.meta.aiFallbackTriggered
                          ? `Only ${result.meta.relevantCount} catalog project${result.meta.relevantCount === 1 ? '' : 's'} reached the ${Math.round(result.meta.threshold * 100)}-point threshold, so new ideas were generated.`
                          : 'The catalog had enough matches. You can still ask the AI for more ideas.'}
                      </p>
                    </div>
                    <Button variant="ai" loading={moreBusy} disabled={aiUnavailable} onClick={generateMore} icon={<ProposedIcon />}>
                      Generate more ideas
                    </Button>
                  </div>
                  {result.meta.aiFallbackError && (
                    <Notice tone="bad" className="mb-4" title="AI ideas could not be generated">
                      {result.meta.aiFallbackError} The catalog matches above are unaffected.
                    </Notice>
                  )}
                  {moreError && (
                    <Notice tone="bad" className="mb-4">
                      {moreError}
                    </Notice>
                  )}
                  {generated.length > 0 && (
                    <Notice tone="ai" className="mb-4">
                      These ideas were written by an AI model for your profile, checked for completeness, duplicates and relevance, and scored with the same method as catalog projects.
                      They have not been built or verified.
                    </Notice>
                  )}
                  {moreBusy && <Skeleton className="mb-4 h-48" />}
                  <div className="space-y-4" data-stagger>
                    {generated.map((r) => (
                      <ProjectCard
                        key={r.project.id}
                        project={r.project}
                        recommendation={r}
                        weights={result.meta.weights}
                        saved={saved.has(r.project.id)}
                        saving={savingId === r.project.id}
                        onToggleSave={() => toggleSave(r.project.id)}
                      />
                    ))}
                  </div>
                  {rejected.length > 0 && (
                    <details className="mt-4 rounded-xl border border-line bg-surface px-4 py-3 text-sm">
                      <summary className="cursor-pointer font-medium text-ink-2">
                        {rejected.length} AI suggestion{rejected.length === 1 ? ' was' : 's were'} rejected by validation
                      </summary>
                      <ul className="mt-2 space-y-1 text-muted">
                        {rejected.map((r, i) => (
                          <li key={`${r.title}-${i}`}>
                            <span className="font-medium text-ink-2">{r.title}</span>: {r.reason}
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </section>
              </div>
            )}
          </>
        )}

        {!result && !busy && !failure && (
          <EmptyState icon={BrainCircuit} title="Your recommendations will appear here">
            Check your skills and preferences above, then select <strong>Recommend projects</strong>. Every result shows its score, the reasons it fits and the skills you would need to learn.
          </EmptyState>
        )}
      </div>
    </>
  );
}

