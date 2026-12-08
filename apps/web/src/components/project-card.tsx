'use client';

import { useState } from 'react';
import { Bookmark, BookmarkCheck, ChevronDown, Map } from 'lucide-react';
import { ProposedIcon } from '@/components/metro';
import type { ProjectDTO, RecommendationDTO, ScoreBreakdownDTO } from '@copilot/shared';
import { Button, ButtonLink } from '@/components/ui/button';
import { Badge, ProgressBar } from '@/components/ui/feedback';
import { cn, label, weeks } from '@/lib/format';
import { CountUp } from './motion';

const BREAKDOWN_LABELS: Record<keyof ScoreBreakdownDTO, string> = {
  skillMatch: 'Skill match',
  domainInterest: 'Domain & interests',
  difficultyFit: 'Difficulty fit',
  objectiveAlignment: 'Objective alignment',
  timeFeasibility: 'Time feasibility',
};

export function SourceBadge({ source }: { source: ProjectDTO['source'] }) {
  return source === 'AI_GENERATED' ? (
    <Badge tone="ai" icon={<ProposedIcon className="size-3.5" />}>
      AI-generated idea · not verified
    </Badge>
  ) : (
    <Badge tone="info">Curated sample</Badge>
  );
}

export function ProjectCard({
  project,
  recommendation,
  weights,
  saved,
  saving,
  onToggleSave,
  extraActions,
}: {
  project: ProjectDTO;
  recommendation?: RecommendationDTO;
  weights?: ScoreBreakdownDTO;
  saved: boolean;
  saving?: boolean;
  onToggleSave: () => void;
  extraActions?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const score = recommendation ? Math.round(recommendation.score * 100) : null;
  const isAi = project.source === 'AI_GENERATED';

  return (
    <article
      className={cn(
        'relative overflow-hidden rounded-2xl bg-surface p-5 pt-6 sm:p-6 sm:pt-7',
        isAi ? 'border-[1.5px] border-dashed border-ai-600/60' : 'border border-line',
      )}
    >
      <span
        aria-hidden
        className="grow-x absolute inset-x-0 top-0 h-1.5"
        style={
          isAi
            ? { backgroundImage: 'repeating-linear-gradient(90deg, #7446d8 0 18px, transparent 18px 28px)' }
            : { background: '#1d5fc4' }
        }
      />
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5">
            <SourceBadge source={project.source} />
            <Badge>{project.domain}</Badge>
            <Badge>{label(project.difficulty)}</Badge>
            <Badge>{weeks(project.estimatedWeeks)}</Badge>
            <Badge>{project.projectType}</Badge>
          </div>
          <h3 className="mt-3 text-xl leading-snug font-extrabold text-ink">{project.title}</h3>
        </div>
        {score !== null && (
          <div className="flex shrink-0 items-end gap-2 sm:flex-col sm:items-end sm:gap-1">
            <p className={cn('platform-num text-[2.75rem]', isAi ? 'text-ai-600' : 'text-build-600')} data-num>
              <CountUp value={score} delay={200} duration={1000} />
            </p>
            <p className="pb-1 text-xs font-bold text-muted sm:pb-0">suitability / 100</p>
          </div>
        )}
      </div>

      <p className="mt-2 text-[15px] leading-relaxed text-ink-2">{project.description}</p>

      {recommendation && recommendation.reasons.length > 0 && (
        <div className="mt-4 rounded-xl bg-canvas p-4">
          <p className="text-sm font-extrabold text-ink">Why this matches you</p>
          <ul className={cn('mt-1.5 space-y-1 pl-4 text-sm leading-relaxed text-ink-2 [&>li]:list-disc', isAi ? 'marker:text-ai-600' : 'marker:text-build-600')}>
            {recommendation.reasons.slice(0, 5).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <p className="text-xs font-extrabold text-muted">Required skills</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {project.requiredSkills.map((s) => {
              const has = recommendation?.matchedSkills.includes(s);
              const gap = recommendation?.skillGaps.includes(s);
              return (
                <span
                  key={s}
                  className={cn(
                    'rounded-md px-2 pt-[3px] pb-0.5 text-xs font-bold',
                    has ? 'bg-test-50 text-test-700' : gap ? 'bg-warn-50 text-warn-600' : 'bg-sunken text-ink-2',
                  )}
                  title={has ? 'You have this skill' : gap ? 'Skill gap to learn' : undefined}
                >
                  {s}
                  {gap && <span className="sr-only"> (skill gap)</span>}
                </span>
              );
            })}
          </div>
          {recommendation && recommendation.skillGaps.length > 0 && <p className="mt-1.5 text-xs text-warn-600">To learn: {recommendation.skillGaps.join(', ')}</p>}
        </div>
        <div>
          <p className="text-xs font-extrabold text-muted">Suggested stack</p>
          <p className="mt-1.5 text-sm text-ink-2">{project.techStack.join(' · ')}</p>
        </div>
      </div>

      {open && (
        <div className="mt-4 grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
          <DetailList title="Learning outcomes" items={project.learningOutcomes} />
          <DetailList title="Prerequisites" items={project.prerequisites} empty="None listed" />
          <DetailList title="Possible extensions" items={project.extensions} empty="None listed" />
          {recommendation && (
            <div>
              <p className="text-sm font-extrabold">Score breakdown</p>
              <dl className="mt-2 space-y-2">
                {(Object.keys(BREAKDOWN_LABELS) as (keyof ScoreBreakdownDTO)[]).map((k) => (
                  <div key={k}>
                    <div className="flex justify-between text-xs">
                      <dt className="text-ink-2">
                        {BREAKDOWN_LABELS[k]}
                        {weights && <span className="text-muted"> · weight {Math.round(weights[k] * 100)}%</span>}
                      </dt>
                      <dd className="tabular font-medium">{Math.round(recommendation.breakdown[k] * 100)}</dd>
                    </div>
                    <ProgressBar value={recommendation.breakdown[k] * 100} label={BREAKDOWN_LABELS[k]} className="mt-1 h-1.5" tone={isAi ? 'ai' : 'build'} />
                  </div>
                ))}
              </dl>
            </div>
          )}
        </div>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-2">
        <Button
          variant={saved ? 'secondary' : 'primary'}
          size="sm"
          loading={saving}
          onClick={onToggleSave}
          aria-pressed={saved}
          icon={saved ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
        >
          {saved ? 'Saved to shortlist' : 'Save to shortlist'}
        </Button>
        <ButtonLink href={`/roadmaps/new?fromProject=${project.id}`} variant="secondary" size="sm" icon={<Map className="size-4" />}>
          Create learning roadmap
        </ButtonLink>
        {extraActions}
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          className="ml-auto inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm font-bold text-muted hover:text-ink"
        >
          {open ? 'Less detail' : 'More detail'}
          <ChevronDown className={cn('size-4 transition-transform', open && 'rotate-180')} aria-hidden />
        </button>
      </div>
    </article>
  );
}

function DetailList({ title, items, empty }: { title: string; items: string[]; empty?: string }) {
  return (
    <div>
      <p className="text-sm font-extrabold">{title}</p>
      {items.length ? (
        <ul className="mt-1.5 space-y-1 pl-4 text-sm text-ink-2 [&>li]:list-disc">
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-1.5 text-sm text-muted">{empty}</p>
      )}
    </div>
  );
}
