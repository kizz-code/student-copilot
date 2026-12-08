'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, CloudOff, Loader2, Send } from 'lucide-react';
import { toast } from 'sonner';
import type { AttemptDTO, QuizDetailDTO } from '@copilot/shared';
import { Button } from '@/components/ui/button';
import { LineBullet } from '@/components/metro';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/field';
import { Badge, ErrorState, PageSkeleton, Panel } from '@/components/ui/feedback';
import { api, ApiError, errorMessage } from '@/lib/api';
import { cn, label } from '@/lib/format';
import { useBeforeUnload } from '@/lib/hooks';

type SaveState = 'idle' | 'saving' | 'saved' | 'error';

export default function TakeQuizPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [quiz, setQuiz] = useState<QuizDetailDTO | null>(null);
  const [attempt, setAttempt] = useState<AttemptDTO | null>(null);
  const [loadError, setLoadError] = useState<Error | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [index, setIndex] = useState(0);
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const dirty = useRef(new Set<string>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saving = useRef<Promise<boolean> | null>(null);
  const answersRef = useRef(answers);
  answersRef.current = answers;

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const { quiz } = await api<{ quiz: QuizDetailDTO }>(`/quizzes/${id}`);
      // Starts a new attempt or resumes the one in progress (answers are restored).
      const { attempt } = await api<{ attempt: AttemptDTO }>(`/quizzes/${id}/attempts`, { method: 'POST' });
      setQuiz(quiz);
      setAttempt(attempt);
      setAnswers(Object.fromEntries(attempt.answers.map((a) => [a.questionId, a.response])));
      const firstUnanswered = quiz.questions.findIndex((q) => !attempt.answers.some((a) => a.questionId === q.id && a.response.trim()));
      setIndex(firstUnanswered === -1 ? 0 : firstUnanswered);
      if (attempt.answers.length) toast.info('Resumed your saved attempt');
    } catch (e) {
      setLoadError(e as Error);
    }
  }, [id]);

  // StrictMode runs effects twice in development; start the attempt once per quiz.
  const startedFor = useRef<string | null>(null);
  useEffect(() => {
    if (startedFor.current === id) return;
    startedFor.current = id;
    void load();
  }, [id, load]);

  const flush = useCallback(async () => {
    if (!attempt || dirty.current.size === 0) return true;
    const ids = [...dirty.current];
    dirty.current.clear();
    setSaveState('saving');
    const request = (async () => {
      try {
        await api(`/attempts/${attempt.id}/answers`, {
          method: 'PUT',
          body: { answers: ids.map((questionId) => ({ questionId, response: answersRef.current[questionId] ?? '' })) },
        });
        setSaveState(dirty.current.size ? 'saving' : 'saved');
        return true;
      } catch {
        ids.forEach((i) => dirty.current.add(i));
        setSaveState('error');
        return false;
      }
    })();
    saving.current = request;
    void request.finally(() => {
      if (saving.current === request) saving.current = null;
    });
    return request;
  }, [attempt]);

  const setAnswer = (questionId: string, response: string) => {
    setAnswers((prev) => ({ ...prev, [questionId]: response }));
    dirty.current.add(questionId);
    setSaveState('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 900);
  };

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  useBeforeUnload(saveState === 'saving' || saveState === 'error');

  const total = quiz?.questions.length ?? 0;
  // Which way the student travelled, so the next question slides in from that side.
  const [dir, setDir] = useState<'next' | 'prev'>('next');
  const go = useCallback(
    (next: number) => {
      const to = Math.max(0, Math.min(total - 1, next));
      setDir(to < index ? 'prev' : 'next');
      setIndex(to);
    },
    [total, index],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === 'TEXTAREA' || tag === 'INPUT' || confirmSubmit) return;
      if (e.key === 'ArrowRight') go(index + 1);
      if (e.key === 'ArrowLeft') go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go, index, confirmSubmit]);

  async function submit() {
    if (!attempt || !quiz || submitting) return;
    setSubmitting(true);
    if (timer.current) clearTimeout(timer.current);
    // Let an autosave that is already on the wire finish first, so it cannot land after
    // submit has read the answers. Its result does not matter: submit sends every answer.
    if (saving.current) await saving.current;
    try {
      await api(`/attempts/${attempt.id}/submit`, {
        method: 'POST',
        body: { answers: quiz.questions.map((q) => ({ questionId: q.id, response: answers[q.id] ?? '' })) },
      });
      dirty.current.clear();
      setSaveState('saved');
      router.replace(`/quizzes/attempts/${attempt.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        router.replace(`/quizzes/attempts/${attempt.id}`);
        return;
      }
      toast.error(`Submission failed: ${errorMessage(e)} Your answers are still here.`);
      setSubmitting(false);
      setConfirmSubmit(false);
    }
  }

  if (loadError) return <ErrorState title="Quiz unavailable" message={errorMessage(loadError)} onRetry={load} />;
  if (!quiz || !attempt) return <PageSkeleton />;

  const q = quiz.questions[index];
  const answered = quiz.questions.filter((x) => (answers[x.id] ?? '').trim()).length;
  const unanswered = total - answered;

  return (
    <div className="mx-auto max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/quizzes" className="text-sm font-medium text-muted hover:text-ink">
          ← Quizzes
        </Link>
        <p className="flex items-center gap-1.5 text-xs text-muted" aria-live="polite">
          {saveState === 'saving' && (
            <>
              <Loader2 className="size-3.5 animate-spin" aria-hidden /> Saving…
            </>
          )}
          {saveState === 'saved' && (
            <>
              <Check className="size-3.5 text-ok-600" aria-hidden /> Answers saved
            </>
          )}
          {saveState === 'error' && (
            <button type="button" onClick={() => void flush()} className="flex items-center gap-1.5 font-medium text-bad-600 hover:underline">
              <CloudOff className="size-3.5" aria-hidden /> Not saved, retry
            </button>
          )}
        </p>
      </div>

      <h1 className="mt-4 flex items-start gap-3 text-[1.9rem] leading-[1.08] font-extrabold tracking-tight">
        <LineBullet line="test" size="lg" />
        <span className="pt-1">{quiz.title}</span>
      </h1>
      <p className="mt-1 text-sm text-muted">
        {total} questions · {label(quiz.format)} · {quiz.totalMarks} marks{quiz.document ? ` · from ${quiz.document.fileName}` : ''}
      </p>
      {quiz.generationNotes.length > 0 && <p className="mt-2 text-xs text-warn-600">{quiz.generationNotes.join(' ')}</p>}

      <nav aria-label="Question navigator" className="mt-6 rounded-2xl bg-[#151515] px-4 pt-4 pb-3 text-white sm:px-5">
        <div className="flex items-center justify-between gap-3 text-[13px]">
          <span className="font-bold text-white/70">Stations on this quiz</span>
          <span className="tabular font-extrabold">
            {answered}/{total} answered
          </span>
        </div>
        <div className="-mx-1 overflow-x-auto px-1 pt-3 pb-1">
          <ol className="relative flex w-max min-w-full items-center justify-between gap-2.5">
            <span aria-hidden className="absolute inset-x-3 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[#2fbf72]/35" />
            {/* The travelled part of the line follows you from station to station. */}
            <span
              aria-hidden
              className="absolute inset-x-3 top-1/2 h-1.5 origin-left -translate-y-1/2 rounded-full bg-[#2fbf72] transition-transform duration-500 ease-[var(--ease-out-expo)]"
              style={{ transform: `scaleX(${total > 1 ? index / (total - 1) : 0})` }}
            />
            {quiz.questions.map((x, i) => {
              const done = (answers[x.id] ?? '').trim().length > 0;
              const current = i === index;
              return (
                <li key={x.id} className="relative">
                  <button
                    type="button"
                    onClick={() => go(i)}
                    aria-current={current ? 'step' : undefined}
                    aria-label={`Question ${i + 1}${done ? ', answered' : ', not answered'}`}
                    className={cn(
                      'tabular flex size-9 items-center justify-center rounded-full border-[4px] pt-0.5 text-[13px] font-extrabold transition-[background-color,border-color,transform] duration-200 hover:scale-110 focus-visible:outline-white',
                      current
                        ? 'animate-here border-signal bg-white text-ink'
                        : done
                          ? 'border-[#2fbf72] bg-[#2fbf72] text-ink'
                          : 'border-[#2fbf72] bg-[#151515] text-white',
                    )}
                  >
                    {i + 1}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </nav>

      <Panel className="mt-5 overflow-hidden p-6 sm:p-8" as="section">
        <div key={q.id} className={dir === 'next' ? 'from-right' : 'from-left'}>
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-extrabold text-test-700">
            Question {index + 1} of {total}
          </p>
          <Badge tone={q.type === 'MCQ' ? 'info' : 'ai'}>
            {q.type === 'MCQ' ? 'Multiple choice' : 'Short answer'} · {q.marks} mark{q.marks === 1 ? '' : 's'}
          </Badge>
        </div>
        <h2 id={`q-${q.id}`} className="mt-3 text-[1.45rem] leading-snug font-extrabold text-ink">
          {q.question}
        </h2>

        {q.type === 'MCQ' && q.options ? (
          <fieldset className="mt-6 space-y-2.5" aria-labelledby={`q-${q.id}`}>
            {q.options.map((opt, i) => {
              const checked = answers[q.id] === opt;
              return (
                <label
                  key={opt}
                  className={cn(
                    'flex cursor-pointer items-start gap-3 rounded-xl border-[1.5px] p-4 transition-[border-color,background-color] has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-test-500',
                    checked ? 'border-test-600 bg-test-50' : 'border-line hover:border-ink/40 hover:bg-canvas',
                  )}
                >
                  <input type="radio" name={q.id} className="sr-only" checked={checked} onChange={() => setAnswer(q.id, opt)} />
                  <span
                    aria-hidden
                    className={cn(
                      'flex size-7 shrink-0 items-center justify-center rounded-full pt-0.5 text-sm font-extrabold transition-colors',
                      checked ? 'station-pop bg-test-600 text-white' : 'bg-sunken text-ink-2',
                    )}
                  >
                    {String.fromCharCode(65 + i)}
                  </span>
                  <span className={cn('pt-0.5 text-[15px] text-ink', checked && 'font-bold')}>{opt}</span>
                </label>
              );
            })}
          </fieldset>
        ) : (
          <div className="mt-6">
            <label htmlFor={`a-${q.id}`} className="sr-only">
              Your answer
            </label>
            <Textarea
              id={`a-${q.id}`}
              rows={5}
              maxLength={2000}
              value={answers[q.id] ?? ''}
              onChange={(e) => setAnswer(q.id, e.target.value)}
              placeholder="Write your answer in one or two sentences, using your notes' terminology."
            />
            <p className="tabular mt-1.5 text-right text-xs text-muted">{(answers[q.id] ?? '').length}/2000</p>
          </div>
        )}
        </div>

        <div className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-5">
          <Button variant="secondary" onClick={() => go(index - 1)} disabled={index === 0} icon={<ArrowLeft className="size-4" />}>
            Previous
          </Button>
          {index < total - 1 ? (
            <Button onClick={() => go(index + 1)}>
              Next <ArrowRight className="size-4" />
            </Button>
          ) : (
            <Button onClick={() => setConfirmSubmit(true)} icon={<Send className="size-4" />}>
              Review & submit
            </Button>
          )}
        </div>
      </Panel>

      <div className="mt-4 flex justify-end">
        <Button variant="secondary" onClick={() => setConfirmSubmit(true)} icon={<Send className="size-4" />}>
          Submit quiz
        </Button>
      </div>

      <ConfirmDialog
        open={confirmSubmit}
        title="Submit your answers?"
        description={
          unanswered > 0 ? (
            <>
              You have <strong className="text-bad-600">{unanswered} unanswered question{unanswered === 1 ? '' : 's'}</strong>; they will score zero. You can&apos;t change answers after
              submitting.
            </>
          ) : (
            "All questions are answered. You can't change answers after submitting."
          )
        }
        confirmLabel="Submit quiz"
        busy={submitting}
        onClose={() => setConfirmSubmit(false)}
        onConfirm={submit}
      />
    </div>
  );
}
