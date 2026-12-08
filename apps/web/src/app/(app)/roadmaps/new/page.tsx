'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { Loader2, Route } from 'lucide-react';
import { toast } from 'sonner';
import {
  COMMON_SKILLS,
  roadmapInputSchema,
  targetWeeksOf,
  weeklyHoursOf,
  type Difficulty,
  type LearningPace,
  type ProfileDTO,
  type ProjectDTO,
  type RoadmapDetailDTO,
  type SkillLevel,
} from '@copilot/shared';
import { Roundel } from '@/components/metro';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Field, Input, Segmented } from '@/components/ui/field';
import { ErrorState, Notice, PageHeader, Panel, Skeleton } from '@/components/ui/feedback';
import { TagInput } from '@/components/ui/tag-input';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useSystemStatus } from '@/lib/hooks';

type FormState = {
  goal: string;
  learningArea: string;
  currentLevel: SkillLevel;
  existingSkills: string[];
  studyHours: string;
  studyHoursUnit: 'PER_DAY' | 'PER_WEEK';
  studyDaysPerWeek: string;
  targetDuration: string;
  targetDurationUnit: 'WEEKS' | 'MONTHS';
  pace: LearningPace;
  priorityTopics: string[];
  sourceProjectId?: string;
};

const EMPTY: FormState = {
  goal: '',
  learningArea: '',
  currentLevel: 'BEGINNER',
  existingSkills: [],
  studyHours: '8',
  studyHoursUnit: 'PER_WEEK',
  studyDaysPerWeek: '5',
  targetDuration: '8',
  targetDurationUnit: 'WEEKS',
  pace: 'STEADY',
  priorityTopics: [],
};

// Typical steps of a generation. The server does not report progress, so none is shown as done.
const STAGES = ['Reading your profile and constraints', 'Ordering topics by prerequisites', 'Fitting phases to your weekly hours', 'Validating the plan'];

function levelFromDifficulty(d: Difficulty): SkillLevel {
  // Preparing for a project one level up: start one level below its difficulty.
  return d === 'ADVANCED' ? 'INTERMEDIATE' : 'BEGINNER';
}

function RoadmapGenerator() {
  const router = useRouter();
  const params = useSearchParams();
  const fromProject = params.get('fromProject');
  const fromRoadmap = params.get('from');
  const status = useSystemStatus();

  const [form, setForm] = useState<FormState>(EMPTY);
  const [prefillNote, setPrefillNote] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ApiError | Error | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [replaceMode, setReplaceMode] = useState<'new' | 'replace'>('new');
  const [confirmReplace, setConfirmReplace] = useState(false);
  const inFlight = useRef(false);

  // Prefill from a project, a previous roadmap, or the student's profile.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { profile } = await api<{ profile: ProfileDTO }>('/profile');
        const base: FormState = {
          ...EMPTY,
          existingSkills: profile.skills.map((s) => s.name),
          studyHours: profile.weeklyHours ? String(profile.weeklyHours) : EMPTY.studyHours,
          goal: profile.learningGoals?.slice(0, 200) ?? '',
        };
        if (fromProject) {
          const { project } = await api<{ project: ProjectDTO }>(`/projects/${fromProject}`);
          const known = new Set(profile.skills.map((s) => s.name.toLowerCase()));
          const gaps = project.requiredSkills.filter((s) => !known.has(s.toLowerCase()));
          base.goal = `Build "${project.title}"`.slice(0, 200);
          base.learningArea = project.domain;
          base.currentLevel = levelFromDifficulty(project.difficulty);
          base.priorityTopics = [...gaps, ...project.prerequisites].slice(0, 15);
          base.targetDuration = String(project.estimatedWeeks);
          base.targetDurationUnit = 'WEEKS';
          base.sourceProjectId = project.id;
          if (!cancelled) setPrefillNote(`Pre-filled from the project “${project.title}”: its skill gaps and prerequisites are set as priority topics. Review and adjust before generating.`);
        } else if (fromRoadmap) {
          const { roadmap } = await api<{ roadmap: RoadmapDetailDTO }>(`/roadmaps/${fromRoadmap}`);
          const i = roadmap.inputs;
          Object.assign(base, {
            goal: i.goal,
            learningArea: i.learningArea ?? '',
            currentLevel: i.currentLevel,
            existingSkills: i.existingSkills,
            studyHours: String(i.studyHours),
            studyHoursUnit: i.studyHoursUnit,
            studyDaysPerWeek: String(i.studyDaysPerWeek ?? 5),
            targetDuration: String(i.targetDuration),
            targetDurationUnit: i.targetDurationUnit,
            pace: i.pace,
            priorityTopics: i.priorityTopics,
            // The project may have been deleted since; the relation is null then, the JSON id is not.
            sourceProjectId: roadmap.sourceProject?.id,
          });
          if (!cancelled) setPrefillNote(`Inputs copied from “${roadmap.title}”. Change anything, then generate a new version.`);
        }
        if (!cancelled) setForm(base);
      } catch (e) {
        if (!cancelled) toast.error(`Could not pre-fill the form: ${errorMessage(e)}`);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [fromProject, fromRoadmap]);

  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(t);
  }, [busy]);

  const payload = () => ({
    ...form,
    learningArea: form.learningArea || undefined,
    studyHours: Number(form.studyHours),
    studyDaysPerWeek: Number(form.studyDaysPerWeek),
    targetDuration: Number(form.targetDuration),
  });

  function validate() {
    const parsed = roadmapInputSchema.safeParse(payload());
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      setErrors(next);
      document.getElementById(`field-${Object.keys(next)[0]}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return null;
    }
    setErrors({});
    return parsed.data;
  }

  async function generate() {
    if (inFlight.current) return;
    const input = validate();
    if (!input) return;
    inFlight.current = true;
    setBusy(true);
    setFailure(null);
    setElapsed(0);
    try {
      const body = replaceMode === 'replace' && fromRoadmap ? { ...input, replaceRoadmapId: fromRoadmap } : input;
      const { roadmap } = await api<{ roadmap: RoadmapDetailDTO }>('/roadmaps/generate', { method: 'POST', body });
      toast.success('Roadmap generated and saved');
      router.push(`/roadmaps/${roadmap.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'VALIDATION_ERROR' && e.details) {
        setErrors(Object.fromEntries(Object.entries(e.details).map(([k, v]) => [k, v[0]])));
      } else setFailure(e as Error);
      setBusy(false);
    } finally {
      inFlight.current = false;
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (replaceMode === 'replace' && fromRoadmap) {
      if (validate()) setConfirmReplace(true);
    } else void generate();
  }

  const n = payload();
  const preview =
    Number.isFinite(n.studyHours) && Number.isFinite(n.targetDuration) && n.studyHours > 0 && n.targetDuration > 0
      ? { weekly: weeklyHoursOf(n), weeks: targetWeeksOf(n) }
      : null;

  if (!ready) return <Skeleton className="h-[640px]" />;

  if (busy) {
    return (
      <Panel className="mx-auto max-w-xl p-8 text-center">
        <Loader2 className="mx-auto size-8 animate-spin text-plan-600" aria-hidden />
        <h2 className="mt-4 text-2xl font-extrabold">Laying out your line</h2>
        <p className="mt-1.5 text-sm text-muted">
          {status?.ai.provider === 'ollama'
            ? 'The plan is written by a local AI model on this server; this usually takes 30–60 seconds. Keep this tab open.'
            : 'This usually takes 10–30 seconds depending on the AI provider. Keep this tab open.'}
        </p>
        <h3 className="mx-auto mt-6 max-w-xs text-left text-sm font-extrabold">What happens now</h3>
        <ol className="mx-auto mt-2.5 max-w-xs space-y-2.5 text-left">
          {STAGES.map((s) => (
            <li key={s} className="flex items-center gap-2.5 text-sm text-ink-2">
              <Roundel line="plan" state="ahead" size={14} />
              {s}
            </li>
          ))}
        </ol>
        <p className="tabular mt-6 text-xs text-muted">Working… {elapsed} s</p>
      </Panel>
    );
  }

  const fieldId = (k: string) => `field-${k}`;

  return (
    <>
      <PageHeader
        title={fromRoadmap ? 'Regenerate roadmap' : 'New learning roadmap'}
        description="Describe where you are and how much time you have. The plan is generated by AI, validated against your time budget, and saved to your account."
      />
      {prefillNote && (
        <Notice tone="info" className="mb-5">
          {prefillNote}
        </Notice>
      )}
      {status && !status.ai.configured && (
        <Notice tone="bad" className="mb-5" title="AI generation is unavailable">
          No AI provider is configured on the server, so roadmaps cannot be generated right now.
        </Notice>
      )}
      {failure && (
        <ErrorState
          className="mb-5"
          title="The roadmap could not be generated"
          message={`${errorMessage(failure)} Nothing was saved and your inputs are kept below.`}
          onRetry={generate}
        />
      )}

      <form onSubmit={onSubmit} noValidate className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <Panel className="space-y-6 p-6 sm:p-8">
          <div id={fieldId('goal')}>
            <Field label="Learning goal or target skill" required error={errors.goal} hint="Be specific, e.g. “Build REST APIs with Node.js” or “Prepare for a DBMS exam”.">
              {(p) => <Input {...p} maxLength={200} value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })} placeholder="What do you want to learn?" />}
            </Field>
          </div>
          <Field label="Preferred learning area" optional error={errors.learningArea}>
            {(p) => <Input {...p} maxLength={120} value={form.learningArea} onChange={(e) => setForm({ ...form, learningArea: e.target.value })} placeholder="e.g. Web Development, Data Science" />}
          </Field>
          <div id={fieldId('currentLevel')} className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink-2">
              Current skill level <span className="text-bad-600">*</span>
            </span>
            <Segmented
              label="Current skill level"
              value={form.currentLevel}
              onChange={(currentLevel) => setForm({ ...form, currentLevel })}
              options={[
                { value: 'BEGINNER', label: 'Beginner', hint: 'New to this topic' },
                { value: 'INTERMEDIATE', label: 'Intermediate', hint: 'Know the basics' },
                { value: 'ADVANCED', label: 'Advanced', hint: 'Want depth and mastery' },
              ]}
            />
          </div>
          <Field label="Existing skills or knowledge" optional hint="These are skipped or only briefly revised in the plan." error={errors.existingSkills}>
            {(p) => (
              <TagInput id={p.id} describedBy={p['aria-describedby']} value={form.existingSkills} onChange={(existingSkills) => setForm({ ...form, existingSkills })} suggestions={COMMON_SKILLS} max={30} placeholder="e.g. HTML, Python" />
            )}
          </Field>

          <div className="grid gap-5 sm:grid-cols-2">
            <div id={fieldId('studyHours')} className="space-y-2">
              <Field label="Available study time" required error={errors.studyHours}>
                {(p) => (
                  <div className="flex gap-2">
                    <Input {...p} type="number" inputMode="decimal" min={0.5} step={0.5} value={form.studyHours} onChange={(e) => setForm({ ...form, studyHours: e.target.value })} className="w-24" />
                    <Segmented
                      label="Study time unit"
                      className="flex-1"
                      value={form.studyHoursUnit}
                      onChange={(studyHoursUnit) => setForm({ ...form, studyHoursUnit })}
                      options={[
                        { value: 'PER_DAY', label: 'h / day' },
                        { value: 'PER_WEEK', label: 'h / week' },
                      ]}
                    />
                  </div>
                )}
              </Field>
              {form.studyHoursUnit === 'PER_DAY' && (
                <Field label="Study days per week" error={errors.studyDaysPerWeek}>
                  {(p) => <Input {...p} type="number" min={1} max={7} value={form.studyDaysPerWeek} onChange={(e) => setForm({ ...form, studyDaysPerWeek: e.target.value })} className="w-24" />}
                </Field>
              )}
            </div>
            <div id={fieldId('targetDuration')}>
              <Field label="Target completion" required error={errors.targetDuration}>
                {(p) => (
                  <div className="flex gap-2">
                    <Input {...p} type="number" inputMode="numeric" min={1} value={form.targetDuration} onChange={(e) => setForm({ ...form, targetDuration: e.target.value })} className="w-24" />
                    <Segmented
                      label="Duration unit"
                      className="flex-1"
                      value={form.targetDurationUnit}
                      onChange={(targetDurationUnit) => setForm({ ...form, targetDurationUnit })}
                      options={[
                        { value: 'WEEKS', label: 'Weeks' },
                        { value: 'MONTHS', label: 'Months' },
                      ]}
                    />
                  </div>
                )}
              </Field>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-ink-2">
              Preferred pace <span className="text-bad-600">*</span>
            </span>
            <Segmented
              label="Preferred pace"
              value={form.pace}
              onChange={(pace) => setForm({ ...form, pace })}
              options={[
                { value: 'RELAXED', label: 'Relaxed', hint: 'More buffer and revision' },
                { value: 'STEADY', label: 'Steady', hint: 'Balanced' },
                { value: 'INTENSIVE', label: 'Intensive', hint: 'Dense, challenging' },
              ]}
            />
          </div>

          <Field label="Topics to prioritise" optional hint="Placed early in the plan where prerequisites allow." error={errors.priorityTopics}>
            {(p) => (
              <TagInput id={p.id} describedBy={p['aria-describedby']} value={form.priorityTopics} onChange={(priorityTopics) => setForm({ ...form, priorityTopics })} max={15} placeholder="e.g. React hooks, SQL joins" />
            )}
          </Field>
        </Panel>

        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <Panel className="p-5">
            <h2 className="text-sm font-extrabold">Your time budget</h2>
            {preview ? (
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted">Per week</dt>
                  <dd className="tabular font-medium">{preview.weekly} h</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">Duration</dt>
                  <dd className="tabular font-medium">{preview.weeks} weeks</dd>
                </div>
                <div className="flex justify-between border-t border-line pt-2">
                  <dt className="text-muted">Total capacity</dt>
                  <dd className="tabular font-semibold text-ink">{Math.round(preview.weekly * preview.weeks)} h</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-2 text-sm text-muted">Enter your study time and duration.</p>
            )}
            <p className="mt-3 text-xs leading-relaxed text-muted">The generated plan must fit inside this budget; if it doesn&apos;t, it is corrected and the change is shown to you.</p>
          </Panel>
          {fromRoadmap && (
            <Panel className="p-5">
              <h2 className="text-sm font-extrabold">When the new plan is ready</h2>
              <Segmented
                label="Save option"
                className="mt-3 w-full"
                value={replaceMode}
                onChange={setReplaceMode}
                options={[
                  { value: 'new', label: 'Keep both' },
                  { value: 'replace', label: 'Replace old' },
                ]}
              />
              {replaceMode === 'replace' && <p className="mt-2 text-xs text-muted">The original roadmap and its progress are deleted only after the new one is generated successfully.</p>}
            </Panel>
          )}
          <Button type="submit" size="lg" className="w-full" icon={<Route className="size-4" />} disabled={status ? !status.ai.configured : false}>
            Generate roadmap
          </Button>
        </aside>
      </form>

      <ConfirmDialog
        open={confirmReplace}
        title="Replace the existing roadmap?"
        description="The original roadmap and all of its completion progress will be permanently deleted once the new roadmap has been generated. This cannot be undone."
        confirmLabel="Generate and replace"
        tone="danger"
        onClose={() => setConfirmReplace(false)}
        onConfirm={() => {
          setConfirmReplace(false);
          void generate();
        }}
      />
    </>
  );
}

export default function NewRoadmapPage() {
  return (
    <Suspense fallback={<Skeleton className="h-[640px]" />}>
      <RoadmapGenerator />
    </Suspense>
  );
}
