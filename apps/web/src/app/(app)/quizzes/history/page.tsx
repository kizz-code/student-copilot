'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { History } from 'lucide-react';
import type { AttemptHistoryItemDTO } from '@copilot/shared';
import { BAND, ScoreTrendChart, SegmentLine } from '@/components/charts';
import { CountUp } from '@/components/motion';
import { ButtonLink } from '@/components/ui/button';
import { Badge, EmptyState, ErrorState, PageHeader, PageSkeleton, Panel } from '@/components/ui/feedback';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useResource } from '@/lib/hooks';

function HistoryContent() {
  const params = useSearchParams();
  const router = useRouter();
  const quizId = params.get('quiz');
  const { data, error, loading, reload } = useResource<{ attempts: AttemptHistoryItemDTO[] }>(quizId ? `/attempts?quizId=${encodeURIComponent(quizId)}` : '/attempts');

  const attempts = data?.attempts ?? [];
  const average = attempts.length ? attempts.reduce((s, a) => s + a.percent, 0) / attempts.length : null;
  const best = attempts.length ? Math.max(...attempts.map((a) => a.percent)) : null;
  const bands = {
    good: attempts.filter((a) => a.percent >= 75).length,
    fair: attempts.filter((a) => a.percent >= 50 && a.percent < 75).length,
    low: attempts.filter((a) => a.percent < 50).length,
  };

  return (
    <>
      <PageHeader
        title="Quiz history"
        description={quizId && attempts[0] ? `Attempts for “${attempts[0].quizTitle}”.` : 'Every quiz attempt you have submitted, with dates and scores.'}
        actions={
          quizId ? (
            <button type="button" onClick={() => router.push('/quizzes/history')} className="text-sm font-medium text-test-600 hover:underline">
              Show all quizzes
            </button>
          ) : undefined
        }
      />
      {loading && !data ? (
        <PageSkeleton />
      ) : error ? (
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      ) : attempts.length === 0 ? (
        <EmptyState icon={History} title="No quiz attempts yet" action={<ButtonLink href="/quizzes">Generate a quiz</ButtonLink>}>
          Upload your notes, generate a quiz and submit it. Your scores will be tracked here.
        </EmptyState>
      ) : (
        <div className="space-y-6" data-stagger>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
            <Panel className="p-5">
              <h2 className="text-sm font-extrabold">Score trend</h2>
              {attempts.length > 1 ? (
                <div className="mt-3">
                  <ScoreTrendChart
                    data={attempts
                      .slice(0, 20)
                      .reverse()
                      .map((a) => ({ date: a.submittedAt, percent: a.percent, quizTitle: a.quizTitle }))}
                  />
                </div>
              ) : (
                <p className="mt-6 text-sm text-muted">Take another quiz to see your trend.</p>
              )}
            </Panel>
            <Panel className="flex flex-col gap-5 p-5">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-5">
                <div className="col-span-2">
                  <dt className="text-[13px] font-bold text-muted">Average score</dt>
                  <dd className="platform-num mt-1 text-[3.2rem] text-test-600">
                    <CountUp value={average ?? 0} decimals={1} suffix="%" delay={200} duration={1100} />
                  </dd>
                </div>
                <div>
                  <dt className="text-[13px] font-bold text-muted">Best</dt>
                  <dd className="platform-num mt-1 text-[1.75rem]">
                    <CountUp value={best ?? 0} decimals={1} suffix="%" delay={300} duration={1100} />
                  </dd>
                </div>
                <div>
                  <dt className="text-[13px] font-bold text-muted">Attempts</dt>
                  <dd className="platform-num mt-1 text-[1.75rem]">
                    <CountUp value={attempts.length} delay={300} duration={900} />
                  </dd>
                </div>
              </dl>
              <div className="mt-auto border-t border-line pt-4">
                <p className="text-[13px] font-bold text-muted">Attempts by score</p>
                <SegmentLine
                  className="mt-2.5"
                  start={500}
                  label={`${bands.good} attempts scored 75% or more, ${bands.fair} between 50 and 75%, ${bands.low} below 50%`}
                  segments={[
                    { key: 'good', value: bands.good, color: BAND.good },
                    { key: 'fair', value: bands.fair, color: BAND.fair },
                    { key: 'low', value: bands.low, color: BAND.low },
                  ]}
                />
                <ul className="mt-2.5 space-y-1 text-[13px]">
                  {(
                    [
                      ['good', '75% and up'],
                      ['fair', '50–74%'],
                      ['low', 'Below 50%'],
                    ] as const
                  ).map(([k, text]) => (
                    <li key={k} className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 text-ink-2">
                        <span aria-hidden className="size-2 rounded-full" style={{ background: BAND[k] }} />
                        {text}
                      </span>
                      <span className="tabular font-extrabold">{bands[k]}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </Panel>
          </div>

          <Panel className="overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead className="bg-sunken/70 text-left text-xs font-medium text-muted">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-medium">
                      Quiz
                    </th>
                    <th scope="col" className="px-5 py-3 font-medium">
                      Date
                    </th>
                    <th scope="col" className="px-5 py-3 text-right font-medium">
                      Marks
                    </th>
                    <th scope="col" className="px-5 py-3 text-right font-medium">
                      Score
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line" data-stagger>
                  {attempts.map((a) => (
                    <tr key={a.id} className="hover:bg-sunken/40">
                      <td className="px-5 py-3.5">
                        <Link href={`/quizzes/attempts/${a.id}`} className="font-medium text-ink hover:text-test-700">
                          {a.quizTitle}
                        </Link>
                        {a.documentName && <p className="text-xs text-muted">{a.documentName}</p>}
                      </td>
                      <td className="px-5 py-3.5 text-ink-2">{formatDateTime(a.submittedAt)}</td>
                      <td className="tabular px-5 py-3.5 text-right text-ink-2">
                        {a.score}/{a.maxScore}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Badge tone={a.percent >= 75 ? 'ok' : a.percent >= 50 ? 'warn' : 'bad'} className="tabular">
                          {a.percent.toFixed(1)}%
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
      )}
    </>
  );
}

export default function QuizHistoryPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <HistoryContent />
    </Suspense>
  );
}
