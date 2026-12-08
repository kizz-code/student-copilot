'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { ArrowLeft, BadgeCheck, BookOpen, Check, ChevronDown, ClipboardCheck, ExternalLink, Flag, Hammer, Pencil, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { RoadmapDetailDTO, RoadmapPhaseDTO } from '@copilot/shared';
import { LineBullet, LineProgress } from '@/components/metro';
import { CountUp } from '@/components/motion';
import { Button, ButtonLink } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Field, Checkbox, Input } from '@/components/ui/field';
import { Badge, ErrorState, Notice, PageSkeleton } from '@/components/ui/feedback';
import { api, errorMessage } from '@/lib/api';
import { cn, formatDate, hours, label, weeks } from '@/lib/format';
import { useResource } from '@/lib/hooks';

const RED = '#d6262e';

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

export default function RoadmapDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, error, loading, reload, setData } = useResource<{ roadmap: RoadmapDetailDTO }>(`/roadmaps/${id}`);
  const [open, setOpen] = useState<Set<string> | null>(null);
  const pending = useRef(new Set<string>());
  const [, force] = useState(0);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [title, setTitle] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);

  if (loading && !data) return <PageSkeleton />;
  if (error || !data) {
    return <ErrorState title="Roadmap unavailable" message={errorMessage(error)} onRetry={reload} />;
  }
  const r = data.roadmap;
  const currentIndex = r.phases.findIndex((p) => !(p.milestoneCompleted && p.topics.every((t) => t.completed)));
  // First incomplete phase starts expanded.
  const expanded = open ?? new Set([r.phases[currentIndex]?.id ?? r.phases[0]?.id].filter(Boolean) as string[]);

  async function mutate(key: string, path: string, completed: boolean, optimistic: (rm: RoadmapDetailDTO) => RoadmapDetailDTO) {
    if (pending.current.has(key)) return;
    pending.current.add(key);
    force((n) => n + 1);
    setData((prev) => ({ roadmap: optimistic(prev?.roadmap ?? data!.roadmap) }));
    try {
      const res = await api<{ roadmap: RoadmapDetailDTO }>(path, { method: 'PATCH', body: { completed } });
      setData(res);
    } catch (e) {
      // Re-read from the server rather than restoring a snapshot: another toggle may have
      // succeeded since this one started.
      toast.error(`Could not update progress: ${errorMessage(e)}`);
      void reload();
    } finally {
      pending.current.delete(key);
      force((n) => n + 1);
    }
  }

  const toggleTopic = (phase: RoadmapPhaseDTO, topicId: string, completed: boolean) =>
    mutate(topicId, `/roadmaps/${r.id}/topics/${topicId}`, completed, (rm) => ({
      ...rm,
      phases: rm.phases.map((p) => (p.id !== phase.id ? p : { ...p, topics: p.topics.map((t) => (t.id === topicId ? { ...t, completed } : t)) })),
    }));

  const toggleMilestone = (phase: RoadmapPhaseDTO, completed: boolean) =>
    mutate(phase.id, `/roadmaps/${r.id}/phases/${phase.id}/milestone`, completed, (rm) => ({
      ...rm,
      phases: rm.phases.map((p) => (p.id === phase.id ? { ...p, milestoneCompleted: completed } : p)),
    }));

  const toggleOpen = (phaseId: string) => {
    const next = new Set(expanded);
    if (next.has(phaseId)) next.delete(phaseId);
    else next.add(phaseId);
    setOpen(next);
  };

  async function onDelete() {
    setDeleting(true);
    try {
      await api(`/roadmaps/${r.id}`, { method: 'DELETE' });
      toast.success('Roadmap deleted');
      router.replace('/roadmaps');
    } catch (e) {
      toast.error(errorMessage(e));
      setDeleting(false);
    }
  }

  async function onRename() {
    setSavingTitle(true);
    try {
      setData(await api<{ roadmap: RoadmapDetailDTO }>(`/roadmaps/${r.id}`, { method: 'PATCH', body: { title } }));
      setRenaming(false);
      toast.success('Roadmap renamed');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSavingTitle(false);
    }
  }

  const phasesDone = r.phases.filter((p) => p.milestoneCompleted && p.topics.every((t) => t.completed)).length;
  let weekCursor = 0;

  return (
    <div style={{ ['--tick' as string]: RED }}>
      <Link href="/roadmaps" className="inline-flex items-center gap-1.5 text-sm font-bold text-muted hover:text-ink">
        <ArrowLeft className="size-4" aria-hidden /> Roadmaps
      </Link>

      <header className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="flex max-w-3xl items-start gap-4">
          <LineBullet line="plan" size="lg" className="mt-1" />
          <div className="min-w-0">
            <h1 className="text-[1.9rem] leading-[1.08] font-extrabold tracking-tight sm:text-[2.2rem]">{r.title}</h1>
            <p className="mt-2.5 text-[15px] leading-relaxed text-ink-2">{r.summary}</p>
            <p className="mt-3 text-[13px] font-semibold text-muted">
              {weeks(r.totalWeeks)} · {r.weeklyHours} h/week · {label(r.currentLevel)} · {label(r.pace)} pace · created {formatDate(r.createdAt)}
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              <Badge tone={r.aiModel.startsWith('mock') ? 'warn' : 'ai'}>Generated by {r.aiModel}</Badge>
              {r.sourceProject && <Badge tone="info">For project: {r.sourceProject.title}</Badge>}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            icon={<Pencil className="size-3.5" />}
            onClick={() => {
              setTitle(r.title);
              setRenaming(true);
            }}
          >
            Rename
          </Button>
          <ButtonLink href={`/roadmaps/new?from=${r.id}`} variant="secondary" size="sm" icon={<RefreshCw className="size-3.5" />}>
            Regenerate
          </ButtonLink>
          <Button variant="secondary" size="sm" icon={<Trash2 className="size-3.5" />} onClick={() => setConfirmDelete(true)}>
            Delete
          </Button>
        </div>
      </header>

      <section className="mt-7 rounded-2xl bg-[#151515] p-5 text-white sm:p-6" aria-label="Overall progress">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3">
          <div className="flex items-end gap-4">
            <p className="platform-num text-[3.4rem] text-[#ef4b52]" data-num>
              <CountUp value={r.progress.percent} suffix="%" delay={120} duration={1100} />
            </p>
            <p className="pb-1 text-[13px] leading-snug font-bold text-white/65">
              of the line
              <br />
              covered
            </p>
          </div>
          <dl className="grid grid-cols-3 gap-6 text-[13px]">
            <div>
              <dt className="text-white/55">Topics</dt>
              <dd className="tabular mt-0.5 text-base font-extrabold">
                {r.progress.topicsCompleted}/{r.progress.topicsTotal}
              </dd>
            </div>
            <div>
              <dt className="text-white/55">Milestones</dt>
              <dd className="tabular mt-0.5 text-base font-extrabold">
                {r.progress.milestonesCompleted}/{r.progress.milestonesTotal}
              </dd>
            </div>
            <div>
              <dt className="text-white/55">Hours</dt>
              <dd className="tabular mt-0.5 text-base font-extrabold">
                {r.progress.hoursCompleted}/{r.progress.hoursTotal}
              </dd>
            </div>
          </dl>
        </div>
        <div className="mt-5 rounded-xl bg-white px-3 py-3">
          <LineProgress line="plan" stops={Math.max(2, r.phases.length)} done={phasesDone} label="Phases completed" />
          <ol className="mt-2 hidden justify-between gap-2 text-[11px] font-bold text-muted sm:flex">
            {r.phases.map((p, i) => (
              <li key={p.id} className={cn('max-w-[8rem] truncate', i === 0 ? 'text-left' : i === r.phases.length - 1 ? 'text-right' : 'text-center', i === currentIndex && 'text-ink')}>
                {p.title}
              </li>
            ))}
          </ol>
        </div>
      </section>

      {r.adjustments.length > 0 && (
        <Notice tone="warn" className="mt-4" title="Adjusted to fit your time budget">
          <ul className="list-disc pl-4">
            {r.adjustments.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        </Notice>
      )}

      <ol className="mt-9" data-stagger>
        {r.phases.map((phase, index) => {
          const done = phase.topics.filter((t) => t.completed).length;
          const isOpen = expanded.has(phase.id);
          const startWeek = weekCursor + 1;
          weekCursor += phase.durationWeeks;
          const phaseHours = phase.topics.reduce((s, t) => s + t.estimatedHours, 0);
          const complete = phase.milestoneCompleted && done === phase.topics.length;
          const here = index === currentIndex;
          const last = index === r.phases.length - 1;
          return (
            <li key={phase.id} className="relative pb-6 pl-14 sm:pl-16">
              {!last && (
                <span aria-hidden className="absolute top-6 bottom-0 left-[17px] w-2 rounded-full bg-plan-100 sm:left-[21px]">
                  <span
                    className="block h-full w-full origin-top rounded-full bg-plan-600 transition-transform duration-700 ease-[var(--ease-out-expo)]"
                    style={{ transform: `scaleY(${complete ? 1 : 0})` }}
                  />
                </span>
              )}
              <span
                aria-hidden
                className={cn(
                  'absolute top-1 left-0 flex size-[42px] items-center justify-center rounded-full border-[5px] text-[15px] font-extrabold sm:size-[50px]',
                  complete ? 'station-pop border-plan-600 bg-plan-600 text-white' : here ? 'animate-here border-ink bg-white text-ink' : 'border-plan-600 bg-white text-plan-700',
                )}
              >
                {complete ? <Check className="size-5" strokeWidth={3.5} /> : <span className="pt-0.5">{index + 1}</span>}
              </span>

              <article className={cn('overflow-hidden rounded-2xl border bg-surface', here ? 'border-ink/70' : 'border-line')}>
                <button
                  type="button"
                  onClick={() => toggleOpen(phase.id)}
                  aria-expanded={isOpen}
                  aria-controls={`phase-${phase.id}`}
                  className="flex w-full items-start justify-between gap-4 p-5 text-left transition-colors hover:bg-canvas"
                >
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 text-xs font-bold text-muted">
                      Phase {index + 1} · weeks {Math.floor(startWeek)}–{Math.ceil(weekCursor)}
                      {here && <span className="rounded bg-signal px-1.5 pt-[3px] pb-0.5 text-[11px] font-extrabold text-ink">You are here</span>}
                    </span>
                    <span className="mt-1 block text-[19px] leading-snug font-extrabold text-ink">{phase.title}</span>
                    <span className="tabular mt-1 block text-[13px] text-muted">
                      {weeks(phase.durationWeeks)} · {hours(phaseHours)} · {done}/{phase.topics.length} topics
                    </span>
                  </span>
                  <ChevronDown className={cn('mt-1 size-5 shrink-0 text-muted transition-transform duration-200', isOpen && 'rotate-180')} aria-hidden />
                </button>
                {isOpen && (
                  <div id={`phase-${phase.id}`} className="unfold border-t border-line px-5 pt-4 pb-5">
                    <p className="max-w-3xl text-[15px] leading-relaxed text-ink-2">{phase.description}</p>
                    <div className="mt-4">
                      <h3 className="text-sm font-extrabold">Learning objectives</h3>
                      <ul className="mt-2 space-y-1 pl-5 text-sm text-ink-2 marker:text-plan-600 [&>li]:list-disc">
                        {phase.objectives.map((o) => (
                          <li key={o}>{o}</li>
                        ))}
                      </ul>
                    </div>

                    <ul className="mt-6">
                      {phase.topics.map((t, ti) => {
                        const lastTopic = ti === phase.topics.length - 1;
                        return (
                          <li key={t.id} className="relative flex gap-4 pb-5">
                            {!lastTopic && (
                              <span aria-hidden className="absolute top-6 bottom-0 left-[11px] w-1 rounded-full bg-plan-100">
                                <span
                                  className="block h-full w-full origin-top rounded-full bg-plan-600 transition-transform duration-500 ease-[var(--ease-out-expo)]"
                                  style={{ transform: `scaleY(${t.completed ? 1 : 0})` }}
                                />
                              </span>
                            )}
                            <Checkbox
                              size="lg"
                              className="relative mt-0.5"
                              checked={t.completed}
                              disabled={pending.current.has(t.id)}
                              onChange={(c) => toggleTopic(phase, t.id, c)}
                              label={`Mark “${t.title}” as ${t.completed ? 'not completed' : 'completed'}`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-baseline justify-between gap-x-3">
                                <p className={cn('font-bold', t.completed ? 'text-muted line-through decoration-plan-600/50' : 'text-ink')}>{t.title}</p>
                                <span className="tabular text-xs font-bold text-muted">~{hours(t.estimatedHours)}</span>
                              </div>
                              <p className="mt-1 text-sm leading-relaxed text-ink-2">{t.description}</p>
                              {t.subtopics.length > 0 && (
                                <div className="mt-2.5">
                                  <p className="text-xs font-extrabold tracking-wide text-muted uppercase">What to cover</p>
                                  <ul className="mt-1.5 flex flex-wrap gap-1.5">
                                    {t.subtopics.map((st) => (
                                      <li key={st} className="rounded-full bg-plan-50 px-2.5 pt-1 pb-0.5 text-[13px] font-semibold text-plan-700">
                                        {st}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {t.exercise && (
                                <p className="mt-2 flex gap-2 text-sm text-ink-2">
                                  <Hammer className="mt-0.5 size-4 shrink-0 text-warn-600" aria-hidden />
                                  <span>
                                    <span className="font-bold text-ink">Practice: </span>
                                    {t.exercise}
                                  </span>
                                </p>
                              )}
                              {t.resources.length > 0 && (
                                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                  <BookOpen className="size-3.5 text-muted" aria-hidden />
                                  {t.resources.map((res) =>
                                    res.url ? (
                                      <a
                                        key={res.title}
                                        href={res.url}
                                        target="_blank"
                                        rel="noopener noreferrer nofollow"
                                        className="inline-flex items-center gap-1 rounded-md border border-line px-2 pt-1 pb-0.5 text-xs font-bold text-ink-2 hover:border-ink hover:text-ink"
                                        title={res.curated ? 'From Student Co-Pilot’s checked resource list' : 'Suggested by the AI model; not checked'}
                                      >
                                        {res.curated && <BadgeCheck className="size-3.5 text-test-600" aria-label="Checked link" />}
                                        {res.title} <span className="font-normal text-muted">· {hostOf(res.url)}</span>
                                        <ExternalLink className="size-3" aria-hidden />
                                      </a>
                                    ) : (
                                      <span key={res.title} className="rounded-md border border-line px-2 pt-1 pb-0.5 text-xs text-ink-2">
                                        {res.title} <span className="text-muted">· {label(res.type).toLowerCase()}</span>
                                      </span>
                                    ),
                                  )}
                                </div>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>

                    <div className="mt-2 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl bg-canvas p-4">
                        <p className="flex items-center gap-1.5 text-sm font-extrabold">
                          <ClipboardCheck className="size-4 text-test-600" aria-hidden />
                          {phase.checkpointType === 'ASSESSMENT' ? 'Assessment' : 'Revision'} checkpoint
                        </p>
                        <p className="mt-1 text-sm font-bold text-ink">{phase.checkpointTitle}</p>
                        <p className="mt-0.5 text-sm text-ink-2">{phase.checkpointDescription}</p>
                        {phase.checkpointType === 'ASSESSMENT' && (
                          <Link href="/quizzes" className="mt-2 inline-flex items-center gap-1.5 text-sm font-bold text-test-600 hover:underline">
                            <LineBullet line="test" size="sm" /> Change to the Test line: quiz yourself
                          </Link>
                        )}
                      </div>
                      <div className={cn('rounded-xl border-[1.5px] p-4', phase.milestoneCompleted ? 'border-plan-600 bg-plan-50' : 'border-line')}>
                        <p className="flex items-center gap-1.5 text-sm font-extrabold">
                          <Flag className="size-4 text-plan-600" aria-hidden /> Milestone
                        </p>
                        <p className="mt-1 text-sm font-bold text-ink">{phase.milestoneTitle}</p>
                        <p className="mt-0.5 text-sm text-ink-2">{phase.milestoneDescription}</p>
                        <Button
                          size="sm"
                          variant={phase.milestoneCompleted ? 'secondary' : 'primary'}
                          className="mt-3"
                          loading={pending.current.has(phase.id)}
                          icon={phase.milestoneCompleted ? <RotateCcw className="size-3.5" /> : <Check className="size-3.5" strokeWidth={3} />}
                          onClick={() => toggleMilestone(phase, !phase.milestoneCompleted)}
                        >
                          {phase.milestoneCompleted ? 'Mark as not reached' : 'Mark milestone reached'}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}
              </article>
            </li>
          );
        })}
      </ol>
      <p className="mt-2 text-xs text-muted">
        Links with a green tick come from Student Co-Pilot&apos;s checked resource list. Any other link was suggested by the AI model and only kept when it points to a
        well-known learning site; check it before relying on it.
      </p>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete this roadmap?"
        description="The roadmap and all completion progress will be permanently deleted. This cannot be undone."
        confirmLabel="Delete roadmap"
        tone="danger"
        busy={deleting}
        onClose={() => setConfirmDelete(false)}
        onConfirm={onDelete}
      />
      <ConfirmDialog
        open={renaming}
        title="Rename roadmap"
        confirmLabel="Save name"
        busy={savingTitle}
        confirmDisabled={title.trim().length < 3}
        onClose={() => setRenaming(false)}
        onConfirm={onRename}
      >
        <Field label="Title" hint="At least 3 characters.">
          {(p) => <Input {...p} value={title} maxLength={160} onChange={(e) => setTitle(e.target.value)} autoFocus />}
        </Field>
      </ConfirmDialog>
    </div>
  );
}
