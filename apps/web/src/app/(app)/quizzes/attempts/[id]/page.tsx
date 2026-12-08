'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CheckCircle2, CircleDashed, CircleMinus, Quote, RotateCcw, XCircle } from 'lucide-react';
import type { AttemptAnswerDTO, AttemptResultDTO } from '@copilot/shared';
import { SegmentLine } from '@/components/charts';
import { CountUp, cssVars } from '@/components/motion';
import { Badge, ErrorState, PageSkeleton, Panel } from '@/components/ui/feedback';
import { radioGroupKeyDown, radioTabIndex } from '@/components/ui/field';
import { errorMessage } from '@/lib/api';
import { cn, formatDateTime, label } from '@/lib/format';
import { useResource } from '@/lib/hooks';

const FILTERS = ['all', 'wrong'] as const;

/** Verdict colours on the dark score board. */
const ON_DARK = { correct: '#2fbf72', partial: '#ffc20e', incorrect: '#ef4b52', unanswered: 'rgb(255 255 255 / 0.28)' };
/** Stations light one after another once the score has started rolling. */
const STATIONS_AT = 450;
const stationDelay = (i: number) => STATIONS_AT + Math.min(i, 24) * 55;

const VERDICT = {
  correct: { icon: CheckCircle2, text: 'Correct', cls: 'text-ok-600', tone: 'ok' as const },
  partial: { icon: CircleMinus, text: 'Partially correct', cls: 'text-warn-600', tone: 'warn' as const },
  incorrect: { icon: XCircle, text: 'Incorrect', cls: 'text-bad-600', tone: 'bad' as const },
  unanswered: { icon: CircleDashed, text: 'Not answered', cls: 'text-muted', tone: 'neutral' as const },
};

function headline(percent: number) {
  if (percent >= 85) return 'Excellent work';
  if (percent >= 70) return 'Good result';
  if (percent >= 50) return 'Getting there';
  return 'Worth another pass';
}

function methodText(e: NonNullable<AttemptAnswerDTO['evaluation']>) {
  if (e.method === 'exact') return 'Checked by exact match';
  if (e.method === 'heuristic+llm') return 'Key-term + similarity check, confirmed by the AI rubric';
  return 'Key-term coverage + similarity check';
}

export default function AttemptResultPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, error, loading, reload } = useResource<{ attempt: AttemptResultDTO }>(`/attempts/${id}`);
  const [filter, setFilter] = useState<'all' | 'wrong'>('all');
  const inProgressQuiz = data && data.attempt.status !== 'SUBMITTED' ? data.attempt.quizId : null;

  // An unsubmitted attempt has no result yet: continue it instead.
  useEffect(() => {
    if (inProgressQuiz) router.replace(`/quizzes/${inProgressQuiz}`);
  }, [inProgressQuiz, router]);

  if (loading && !data) return <PageSkeleton />;
  if (error || !data) return <ErrorState title="Result unavailable" message={errorMessage(error)} onRetry={reload} />;
  const a = data.attempt;
  if (a.status !== 'SUBMITTED') return <PageSkeleton />;

  const percent = a.percent ?? 0;
  const byQ = new Map(a.answers.map((x) => [x.questionId, x]));
  const shown = a.questions.filter((q) => filter === 'all' || byQ.get(q.id)?.evaluation?.verdict !== 'correct');
  const uncertain = a.answers.filter((x) => x.evaluation?.uncertain).length;

  return (
    <div className="mx-auto max-w-4xl">
      <Link href="/quizzes/history" className="text-sm font-medium text-muted hover:text-ink">
        ← Quiz history
      </Link>

      <section className="mt-4 overflow-hidden rounded-2xl bg-[#151515] text-white">
        <div className="grid gap-6 p-6 sm:grid-cols-[auto_1fr] sm:items-center sm:gap-10 sm:p-8">
          <div role="img" aria-label={`Score ${percent.toFixed(1)} percent, ${a.score} of ${a.maxScore} marks`}>
            <p className="platform-num text-[5.5rem] text-[#2fbf72]" aria-hidden>
              <CountUp value={Math.round(percent)} suffix={<span className="text-[2.5rem]">%</span>} delay={150} duration={1300} />
            </p>
            <p className="tabular mt-2 text-sm font-bold text-white/65" aria-hidden>
              {a.score}/{a.maxScore} marks
            </p>
          </div>
          <div>
            <h1 className="text-[1.9rem] leading-tight font-extrabold">{headline(percent)}</h1>
            <p className="mt-1 text-sm text-white/65">
              {a.quiz.title} · submitted {formatDateTime(a.submittedAt!)}
            </p>
            <ol aria-label="Result per question" className="relative mt-5 flex flex-wrap items-center gap-2">
              {a.questions.map((q, i) => {
                const v = byQ.get(q.id)?.evaluation?.verdict ?? 'unanswered';
                return (
                  <li
                    key={q.id}
                    title={`Question ${q.order + 1}: ${VERDICT[v].text}`}
                    style={cssVars({ '--d': `${stationDelay(i)}ms` })}
                    className={cn(
                      'station-on tabular flex size-8 items-center justify-center rounded-full border-[4px] pt-0.5 text-[12px] font-extrabold',
                      v === 'correct' && 'border-[#2fbf72] bg-[#2fbf72] text-ink',
                      v === 'partial' && 'border-signal bg-signal text-ink',
                      v === 'incorrect' && 'border-[#ef4b52] bg-[#151515] text-white',
                      v === 'unanswered' && 'border-white/30 bg-[#151515] text-white/60',
                    )}
                  >
                    <span className="sr-only">Question </span>
                    {q.order + 1}
                    <span className="sr-only">: {VERDICT[v].text}</span>
                  </li>
                );
              })}
            </ol>
            <SegmentLine
              className="mt-5"
              start={stationDelay(a.questions.length)}
              label={`${a.summary.correct} correct, ${a.summary.partial} partially correct, ${a.summary.incorrect} incorrect, ${a.summary.unanswered} not answered`}
              segments={(['correct', 'partial', 'incorrect', 'unanswered'] as const).map((k) => ({ key: k, value: a.summary[k], color: ON_DARK[k] }))}
            />
            <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-[13px]">
              {(['correct', 'partial', 'incorrect', 'unanswered'] as const).map((k) => (
                <div key={k} className="flex items-baseline gap-1.5">
                  <dt className="flex items-center gap-1.5 text-white/65">
                    <span aria-hidden className="size-2 rounded-full" style={{ background: ON_DARK[k] }} />
                    {VERDICT[k].text}
                  </dt>
                  <dd className="tabular font-extrabold">{a.summary[k]}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-sm text-white/65">
              {Object.entries(a.summary.byType)
                .map(([type, s]) => `${label(type)}: ${s.correct}/${s.total} correct`)
                .join(' · ')}
            </p>
            <div className="mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => router.push(`/quizzes/${a.quizId}`)}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-signal px-4 pt-px text-sm font-extrabold text-ink transition-colors hover:bg-white"
              >
                <RotateCcw className="size-4" aria-hidden /> Retry this quiz
              </button>
              <Link
                href="/quizzes"
                className="inline-flex h-10 items-center rounded-lg border-[1.5px] border-white/30 px-4 pt-px text-sm font-bold text-white transition-colors hover:border-white"
              >
                New quiz
              </Link>
            </div>
          </div>
        </div>
        {uncertain > 0 && (
          <p className="bg-signal px-6 py-3 text-sm font-semibold text-ink">
            {uncertain} short answer{uncertain === 1 ? ' was' : 's were'} hard to grade automatically and received partial credit. Compare with the model answer below.
          </p>
        )}
      </section>

      <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-extrabold">Question review</h2>
        <div role="radiogroup" aria-label="Show questions" className="inline-flex gap-1 rounded-lg border-[1.5px] border-line-strong bg-surface p-1 text-sm">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={filter === f}
              tabIndex={radioTabIndex(FILTERS, filter, f)}
              onClick={() => setFilter(f)}
              onKeyDown={(e) => radioGroupKeyDown(e, FILTERS, filter, setFilter)}
              className={cn('rounded-md px-3 pt-2 pb-1.5 font-bold', filter === f ? 'bg-ink text-white' : 'text-muted hover:bg-sunken hover:text-ink')}
            >
              {f === 'all' ? 'All questions' : 'Needs review'}
            </button>
          ))}
        </div>
      </div>

      <ol className="mt-4 space-y-4" data-stagger>
        {shown.map((q) => {
          const ans = byQ.get(q.id);
          const verdict = ans?.evaluation?.verdict ?? 'unanswered';
          const V = VERDICT[verdict];
          return (
            <li key={q.id}>
              <Panel as="article" className="p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-extrabold text-test-700">Question {q.order + 1}</p>
                  <div className="flex items-center gap-2">
                    <Badge tone={V.tone} icon={<V.icon className="size-3" />}>
                      {V.text}
                    </Badge>
                    <span className="tabular text-sm font-semibold">
                      {ans?.marksAwarded ?? 0}/{q.marks}
                    </span>
                  </div>
                </div>
                <h3 className="mt-2 text-lg leading-snug font-extrabold">{q.question}</h3>

                {q.type === 'MCQ' && q.options ? (
                  <ul className="mt-4 space-y-2">
                    {q.options.map((opt) => {
                      const isCorrect = opt === q.correctAnswer;
                      const chosen = ans?.response === opt;
                      return (
                        <li
                          key={opt}
                          className={cn(
                            'flex items-center justify-between gap-3 rounded-xl border-[1.5px] px-4 py-2.5 text-sm',
                            isCorrect ? 'border-ok-600 bg-ok-50 font-bold' : chosen ? 'border-bad-600 bg-bad-50' : 'border-line',
                          )}
                        >
                          <span>{opt}</span>
                          <span className="shrink-0 text-xs font-medium">
                            {isCorrect && <span className="text-ok-600">Correct answer</span>}
                            {chosen && !isCorrect && <span className="text-bad-600">Your answer</span>}
                            {chosen && isCorrect && <span className="text-ok-600"> · your answer</span>}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-line p-4">
                      <p className="text-xs font-medium text-muted">Your answer</p>
                      <p className="mt-1 text-sm whitespace-pre-line text-ink">{ans?.response?.trim() || <span className="text-muted italic">No answer</span>}</p>
                    </div>
                    <div className="rounded-xl border border-ok-600/25 bg-ok-50 p-4">
                      <p className="text-xs font-medium text-ok-600">Model answer</p>
                      <p className="mt-1 text-sm text-ink">{q.correctAnswer}</p>
                    </div>
                  </div>
                )}

                {ans?.feedback && (
                  <p className="mt-4 text-sm text-ink-2">
                    <span className="font-medium text-ink">Feedback: </span>
                    {ans.feedback}
                  </p>
                )}
                <p className="mt-2 text-sm text-ink-2">
                  <span className="font-medium text-ink">Explanation: </span>
                  {q.explanation}
                </p>
                <blockquote className="mt-3 flex gap-2.5 rounded-xl bg-sunken p-3.5 text-sm text-ink-2">
                  <Quote className="mt-0.5 size-4 shrink-0 text-faint" aria-hidden />
                  <span>
                    <span className="sr-only">From your notes: </span>
                    {q.sourceExcerpt}
                  </span>
                </blockquote>
                {ans?.evaluation && q.type === 'SHORT_ANSWER' && <p className="mt-2 text-xs text-muted">{methodText(ans.evaluation)}</p>}
              </Panel>
            </li>
          );
        })}
        {shown.length === 0 && <p className="rounded-xl bg-ok-50 px-4 py-6 text-center text-sm text-ok-600">Every question was answered correctly.</p>}
      </ol>
    </div>
  );
}
