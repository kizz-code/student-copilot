'use client';

import Link from 'next/link';
import { ArrowRight, Map, Plus } from 'lucide-react';
import type { DashboardDTO } from '@copilot/shared';
import { ScoreTrendChart, WeeklyActivityChart } from '@/components/charts';
import { LINES, LineBullet, LineProgress, type LineId } from '@/components/metro';
import { CountUp, cssVars, reachDelay } from '@/components/motion';
import { ButtonLink } from '@/components/ui/button';
import { Badge, EmptyState, ErrorState, PageSkeleton, Panel } from '@/components/ui/feedback';
import { errorMessage } from '@/lib/api';
import { cn, firstName, formatDate, label, relativeTime, weeks } from '@/lib/format';
import { useResource } from '@/lib/hooks';

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening';
}

interface LineRow {
  line: LineId;
  href: string;
  stops: number;
  done: number;
  /** The big number; `null` shows a dash. */
  figure: number | null;
  figureSuffix?: string;
  figureLabel: string;
  caption: string;
  next: { href: string; label: string };
}

/** Row heights are fixed so the interchange bends line up with each track. */
const ROW = 96;
/** Arrival choreography: the interchange lights, the branches trace out, then each line fills. */
const BRANCH_AT = 150;
const FILL_AT = 520;
const FILL_DUR = 1200;
const ROW_GAP = 160;

function NetworkMap({ rows }: { rows: LineRow[] }) {
  const mid = (rows.length * ROW) / 2;
  return (
    <section aria-labelledby="lines-title" className="overflow-hidden rounded-2xl bg-[#151515] text-white">
      <div className="flex flex-wrap items-center justify-between gap-3 px-6 pt-5">
        <h2 id="lines-title" className="text-lg font-extrabold">
          Your lines
        </h2>
        <p className="text-[13px] text-white/60">Where you are on each part of your study</p>
      </div>
      <div className="relative mt-2 flex px-3 pb-4 sm:px-6">
        <svg aria-hidden width="76" height={rows.length * ROW} className="hidden shrink-0 md:block">
          {rows.map((r, i) => {
            const y = i * ROW + ROW / 2;
            const c = LINES[r.line].bright;
            const dy = y - mid;
            const bend = Math.min(Math.abs(dy), 36) * Math.sign(dy);
            return (
              <path
                key={r.line}
                d={`M18 ${mid} L${18 + Math.abs(bend)} ${mid + bend} L${18 + Math.abs(bend)} ${y} L76 ${y}`}
                pathLength={1}
                className="trace"
                style={cssVars({ '--d': `${BRANCH_AT + i * ROW_GAP}ms`, '--dur': '700ms' })}
                fill="none"
                stroke={c}
                strokeWidth="6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}
          <g className="station-on" style={{ transformOrigin: `18px ${mid}px`, transformBox: 'view-box' }}>
            <circle cx="18" cy={mid} r="13" fill="#151515" stroke="#fff" strokeWidth="5" />
            <circle cx="18" cy={mid} r="4.5" fill="#ffc20e" />
          </g>
        </svg>
        <ul className="min-w-0 flex-1">
          {rows.map((r, i) => {
            const l = LINES[r.line];
            const at = FILL_AT + i * ROW_GAP;
            return (
              <li key={r.line} className="grid items-center gap-x-5 gap-y-2 py-3 md:h-24 md:grid-cols-[1fr_auto] md:py-0">
                <div className="min-w-0">
                  <div className="mb-2.5 flex items-center gap-2 md:hidden">
                    <LineBullet line={r.line} size="sm" />
                    <span className="pt-0.5 text-sm font-extrabold">{l.name} line</span>
                  </div>
                  <Link href={r.href} className="group block rounded-md focus-visible:outline-white" aria-label={`${l.name} line: ${r.caption}`}>
                    <DarkLine color={l.bright} stops={r.stops} done={r.done} at={at} />
                    <p className="mt-2.5 text-[13px] lg:truncate text-white/65 group-hover:text-white">{r.caption}</p>
                  </Link>
                </div>
                <div className="flex items-end justify-between gap-4 md:w-56 md:justify-end">
                  <div className="text-right">
                    <p className="platform-num text-[2.6rem]" style={{ color: l.bright }} data-num>
                      {r.figure == null ? '—' : <CountUp value={r.figure} suffix={r.figureSuffix} delay={at} duration={FILL_DUR} />}
                    </p>
                    <p className="mt-1 text-[12px] font-bold tracking-wide text-white/60 uppercase">{r.figureLabel}</p>
                  </div>
                  <Link
                    href={r.next.href}
                    className="mb-1 inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border-[1.5px] border-white/25 px-3 pt-px text-[13px] font-bold text-white transition-colors hover:border-white hover:bg-white hover:text-ink"
                  >
                    {r.next.label}
                    <ArrowRight className="size-3.5" aria-hidden />
                  </Link>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

/**
 * A line on the dark map: solid through finished stations, faded after. On arrival the
 * track traces out, the solid part fills from the first station starting at `at` ms,
 * and each finished station lights as the fill passes it; "you are here" lights last.
 */
function DarkLine({ color, stops, done, at }: { color: string; stops: number; done: number; at: number }) {
  const n = Math.max(2, stops);
  const d = Math.max(0, Math.min(n, done));
  const reach = n <= 1 ? 0 : Math.min(d, n - 1) / (n - 1);
  const lit = (i: number) => (reach > 0 ? reachDelay(i / (n - 1) / reach, FILL_DUR, at) : at);
  return (
    <div className="relative h-5">
      <div
        className="grow-x absolute inset-x-2 top-1/2 h-1.5 -translate-y-1/2 rounded-full"
        style={{ background: `${color}40`, ...cssVars({ '--d': `${at - 300}ms`, '--dur': '700ms' }) }}
      />
      <div
        className="grow-x absolute top-1/2 left-2 h-1.5 -translate-y-1/2 rounded-full transition-[width] duration-1000 ease-[var(--ease-out-expo)]"
        style={{ width: `calc((100% - 1rem) * ${reach})`, background: color, ...cssVars({ '--d': `${at}ms`, '--dur': `${FILL_DUR}ms` }) }}
      />
      <div className="absolute inset-0 flex items-center justify-between">
        {Array.from({ length: n }, (_, i) => {
          const here = i === d && d < n;
          const delay = i < d ? lit(i) : here ? (reach > 0 ? lit(d) : at) + 120 : at - 200 + i * 30;
          return (
            <span key={i} className={cn('station-on block rounded-full', here && 'signal-ring')} style={cssVars({ '--d': `${delay}ms` })}>
              <span
                className={cn('block rounded-full', here ? 'size-[18px] animate-here' : 'size-3.5')}
                style={{
                  background: here ? '#fff' : i < d ? color : '#151515',
                  border: `${here ? 4 : 3}px solid ${here ? '#ffc20e' : color}`,
                }}
              />
            </span>
          );
        })}
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const { data, error, loading, reload } = useResource<DashboardDTO>('/dashboard');

  if (loading && !data) return <PageSkeleton />;
  if (error || !data) return <ErrorState message={errorMessage(error)} onRetry={reload} />;

  const { stats, activeRoadmap } = data;
  const hasActivity = stats.roadmaps + stats.savedProjects + stats.quizzesTaken > 0;
  const topicsTotal = activeRoadmap?.progress.topicsTotal ?? 0;

  const rows: LineRow[] = [
    {
      line: 'plan',
      href: activeRoadmap ? `/roadmaps/${activeRoadmap.id}` : '/roadmaps',
      stops: activeRoadmap ? Math.min(12, Math.max(2, topicsTotal)) : 6,
      done: activeRoadmap && topicsTotal ? Math.round((activeRoadmap.progress.topicsCompleted / topicsTotal) * Math.min(12, Math.max(2, topicsTotal))) : 0,
      figure: activeRoadmap ? activeRoadmap.progress.percent : 0,
      figureSuffix: activeRoadmap ? '%' : undefined,
      figureLabel: activeRoadmap ? 'of current roadmap' : 'roadmaps',
      caption: activeRoadmap
        ? `${activeRoadmap.title} · ${stats.topicsCompleted} topics done`
        : 'No roadmap yet. Give a goal and your weekly hours to get one.',
      next: activeRoadmap ? { href: `/roadmaps/${activeRoadmap.id}`, label: 'Continue' } : { href: '/roadmaps/new', label: 'Plan one' },
    },
    {
      line: 'build',
      href: '/projects/saved',
      stops: Math.max(4, stats.savedProjects + 1),
      done: stats.savedProjects,
      figure: stats.savedProjects,
      figureLabel: stats.savedProjects === 1 ? 'saved project' : 'saved projects',
      caption: data.savedProjects.length ? data.savedProjects.map((s) => s.project.title).join(' · ') : 'Nothing shortlisted yet. Get ranked ideas for your skills.',
      next: { href: '/projects', label: 'Find projects' },
    },
    {
      line: 'test',
      href: '/quizzes/history',
      stops: Math.max(4, Math.min(10, stats.quizzesTaken + 1)),
      done: Math.min(9, stats.quizzesTaken),
      figure: stats.averageQuizScore == null ? null : Math.round(stats.averageQuizScore),
      figureSuffix: '%',
      figureLabel: `avg over ${stats.quizzesTaken} ${stats.quizzesTaken === 1 ? 'quiz' : 'quizzes'}`,
      caption: data.recentAttempts.length ? `Last: ${data.recentAttempts[0].quizTitle}, ${Math.round(data.recentAttempts[0].percent)}%` : 'No quizzes yet. Upload your notes to get one.',
      next: { href: '/quizzes', label: 'New quiz' },
    },
  ];

  return (
    <div className="space-y-8" data-stagger>
      <header>
        <h1 className="text-[2.1rem] leading-[1.05] font-extrabold tracking-tight sm:text-[2.6rem]">
          {greeting()}, {firstName(data.user.name)}
        </h1>
        <p className="mt-2 text-[15px] text-muted">
          {hasActivity ? 'Here is where each line stands today.' : 'Pick any line to start. Your position on each one shows up here as you go.'}
        </p>
      </header>

      <NetworkMap rows={rows} />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.35fr_1fr]">
        <Panel className="p-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-extrabold">
              <LineBullet line="plan" size="sm" />
              <span className="pt-0.5">Current roadmap</span>
            </h2>
            {data.roadmaps.length > 0 && (
              <Link href="/roadmaps" className="text-sm font-bold text-plan-600 hover:underline">
                All roadmaps
              </Link>
            )}
          </div>
          {activeRoadmap ? (
            <div className="mt-4">
              <Link href={`/roadmaps/${activeRoadmap.id}`} className="text-lg leading-snug font-extrabold text-ink hover:text-plan-700">
                {activeRoadmap.title}
              </Link>
              <p className="mt-1 text-sm text-muted">
                {weeks(activeRoadmap.totalWeeks)} · {activeRoadmap.weeklyHours} h/week · {label(activeRoadmap.currentLevel)} · updated{' '}
                {relativeTime(activeRoadmap.updatedAt)}
              </p>
              <LineProgress
                className="mt-6"
                line="plan"
                stops={Math.min(12, Math.max(2, activeRoadmap.progress.topicsTotal))}
                done={Math.round(
                  (activeRoadmap.progress.topicsCompleted / Math.max(1, activeRoadmap.progress.topicsTotal)) *
                    Math.min(12, Math.max(2, activeRoadmap.progress.topicsTotal)),
                )}
                label="Roadmap progress"
              />
              <dl className="mt-5 grid grid-cols-3 border-t border-line pt-4 text-sm">
                <div>
                  <dt className="text-muted">Topics</dt>
                  <dd className="tabular mt-0.5 font-extrabold">
                    {activeRoadmap.progress.topicsCompleted}/{activeRoadmap.progress.topicsTotal}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Milestones</dt>
                  <dd className="tabular mt-0.5 font-extrabold">
                    {activeRoadmap.progress.milestonesCompleted}/{activeRoadmap.progress.milestonesTotal}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Hours</dt>
                  <dd className="tabular mt-0.5 font-extrabold">
                    {activeRoadmap.progress.hoursCompleted}/{activeRoadmap.progress.hoursTotal}
                  </dd>
                </div>
              </dl>
              {data.roadmaps.length > 1 && (
                <ul className="mt-4 divide-y divide-line border-t border-line">
                  {data.roadmaps
                    .filter((r) => r.id !== activeRoadmap.id)
                    .slice(0, 3)
                    .map((r) => (
                      <li key={r.id}>
                        <Link href={`/roadmaps/${r.id}`} className="flex items-center justify-between gap-4 py-3 text-sm hover:text-plan-700">
                          <span className="truncate font-semibold">{r.title}</span>
                          <span className="tabular shrink-0 font-bold text-muted">{r.progress.percent}%</span>
                        </Link>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          ) : (
            <EmptyState
              line="plan"
              className="mt-4 border-0 py-8"
              icon={Map}
              title="No roadmap yet"
              action={
                <ButtonLink href="/roadmaps/new" icon={<Plus className="size-4" />}>
                  Create a roadmap
                </ButtonLink>
              }
            >
              Tell us your goal and how much time you have; you&apos;ll get a phased plan with milestones you can tick off.
            </EmptyState>
          )}
        </Panel>

        <Panel className="p-6">
          <h2 className="font-extrabold">Weekly activity</h2>
          <p className="mt-0.5 text-[13px] text-muted">Topics completed and quizzes taken, last 8 weeks</p>
          {data.weeklyActivity.some((w) => w.topicsCompleted || w.quizzesTaken) ? (
            <div className="mt-4">
              <WeeklyActivityChart data={data.weeklyActivity} />
            </div>
          ) : (
            <p className="mt-10 mb-6 text-center text-sm text-muted">No activity recorded yet. Completing roadmap topics or quizzes fills this chart.</p>
          )}
        </Panel>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Panel className="p-6">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-extrabold">
              <LineBullet line="test" size="sm" />
              <span className="pt-0.5">Recent quiz results</span>
            </h2>
            {data.recentAttempts.length > 0 && (
              <Link href="/quizzes/history" className="text-sm font-bold text-test-600 hover:underline">
                History
              </Link>
            )}
          </div>
          {data.scoreTrend.length > 1 && (
            <div className="mt-4">
              <ScoreTrendChart data={data.scoreTrend} />
            </div>
          )}
          {data.recentAttempts.length ? (
            <ul className="mt-3 divide-y divide-line" data-stagger style={cssVars({ '--stagger-from': '700ms' })}>
              {data.recentAttempts.map((a) => (
                <li key={a.id}>
                  <Link href={`/quizzes/attempts/${a.id}`} className="flex items-center justify-between gap-4 py-3 hover:text-test-700">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-bold">{a.quizTitle}</span>
                      <span className="text-xs text-muted">{formatDate(a.submittedAt)}</span>
                    </span>
                    <span className={cn('platform-num text-xl', a.percent >= 75 ? 'text-ok-600' : a.percent >= 50 ? 'text-warn-600' : 'text-bad-600')} data-num>
                      {a.percent.toFixed(0)}%
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-6 text-sm text-muted">
              No quizzes taken yet.{' '}
              <Link href="/quizzes" className="font-bold text-test-600 hover:underline">
                Upload your notes
              </Link>{' '}
              to generate one.
            </p>
          )}
        </Panel>

        <Panel className="p-6">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 font-extrabold">
              <LineBullet line="build" size="sm" />
              <span className="pt-0.5">Saved projects</span>
            </h2>
            {data.savedProjects.length > 0 && (
              <Link href="/projects/saved" className="text-sm font-bold text-build-600 hover:underline">
                View all
              </Link>
            )}
          </div>
          {data.savedProjects.length ? (
            <ul className="mt-3 divide-y divide-line" data-stagger style={cssVars({ '--stagger-from': '700ms' })}>
              {data.savedProjects.map((s) => (
                <li key={s.id} className="flex items-start justify-between gap-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{s.project.title}</p>
                    <p className="text-xs text-muted">
                      {s.project.domain} · {label(s.project.difficulty)} · {weeks(s.project.estimatedWeeks)}
                    </p>
                  </div>
                  {s.project.source === 'AI_GENERATED' ? <Badge tone="ai">AI idea</Badge> : <Badge>Curated</Badge>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-6 text-sm text-muted">
              Nothing shortlisted yet.{' '}
              <Link href="/projects" className="font-bold text-build-600 hover:underline">
                Get project recommendations
              </Link>{' '}
              and save the ones you like.
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}
