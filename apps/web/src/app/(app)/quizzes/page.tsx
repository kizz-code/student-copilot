'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { FileText, FileType2, FileUp, ListChecks, Loader2, Play, Trash2, UploadCloud, X } from 'lucide-react';
import { toast } from 'sonner';
import {
  QUIZ_MAX_QUESTIONS,
  QUIZ_MIN_QUESTIONS,
  UPLOAD_ACCEPTED_EXTENSIONS,
  quizConfigSchema,
  type Difficulty,
  type QuestionFormat,
  type QuizDetailDTO,
  type QuizDocumentDTO,
  type QuizSummaryDTO,
} from '@copilot/shared';
import { Roundel } from '@/components/metro';
import { Button, IconButton } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Field, Input, Segmented } from '@/components/ui/field';
import { Badge, EmptyState, ErrorState, Notice, PageHeader, Panel, ProgressBar, Skeleton } from '@/components/ui/feedback';
import { api, ApiError, errorMessage, uploadFile } from '@/lib/api';
import { cn, formatBytes, formatDate, label, relativeTime } from '@/lib/format';
import { useResource, useSystemStatus } from '@/lib/hooks';

// Typical steps of a generation. The server does not report progress, so none is shown as done.
const GEN_STAGES = ['Reading your document', 'Writing questions from your material', 'Checking every answer against the text', 'Saving your quiz'];

export default function QuizzesPage() {
  const router = useRouter();
  const status = useSystemStatus();
  const maxMb = status?.limits.maxUploadMb ?? 10;
  const docs = useResource<{ documents: QuizDocumentDTO[] }>('/documents');
  const quizzes = useResource<{ quizzes: QuizSummaryDTO[] }>('/quizzes');

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [upload, setUpload] = useState<{ name: string; progress: number; processing: boolean } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const uploadAbort = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const [config, setConfig] = useState({ questionCount: '10', format: 'MIXED' as QuestionFormat, difficulty: 'INTERMEDIATE' as Difficulty, title: '' });
  const [configErrors, setConfigErrors] = useState<Record<string, string>>({});
  const [generating, setGenerating] = useState(false);
  const [genError, setGenError] = useState<ApiError | Error | null>(null);
  const [elapsed, setElapsed] = useState(0);

  const [deleteDoc, setDeleteDoc] = useState<QuizDocumentDTO | null>(null);
  const [deleteQuiz, setDeleteQuiz] = useState<QuizSummaryDTO | null>(null);
  const [deleting, setDeleting] = useState(false);

  const documents = docs.data?.documents ?? [];
  const selected = documents.find((d) => d.id === selectedId) ?? documents[0] ?? null;

  useEffect(() => {
    if (!generating) return;
    const started = Date.now();
    const t = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 500);
    return () => clearInterval(t);
  }, [generating]);

  function validateFile(file: File): string | null {
    const ext = file.name.slice(file.name.lastIndexOf('.')).toLowerCase();
    if (!(UPLOAD_ACCEPTED_EXTENSIONS as readonly string[]).includes(ext)) return `“${file.name}” is not supported. Upload a PDF, DOCX or TXT file.`;
    if (file.size === 0) return `“${file.name}” is empty.`;
    if (file.size > maxMb * 1024 * 1024) return `“${file.name}” is ${formatBytes(file.size)}. The maximum upload size is ${maxMb} MB.`;
    return null;
  }

  async function handleFiles(files: FileList | null) {
    if (!files?.length || upload) return;
    if (files.length > 1) {
      setUploadError('Upload one file at a time.');
      return;
    }
    const file = files[0];
    const invalid = validateFile(file);
    if (invalid) {
      setUploadError(invalid);
      return;
    }
    setUploadError(null);
    const controller = new AbortController();
    uploadAbort.current = controller;
    setUpload({ name: file.name, progress: 0, processing: false });
    try {
      const { document } = await uploadFile<{ document: QuizDocumentDTO }>(
        '/documents',
        file,
        (p) => setUpload({ name: file.name, progress: p, processing: p >= 1 }),
        controller.signal,
      );
      docs.setData((prev) => ({ documents: [document, ...(prev?.documents ?? [])] }));
      setSelectedId(document.id);
      toast.success(`Extracted ${document.wordCount.toLocaleString()} words from ${document.fileName}`);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setUploadError(errorMessage(e));
    } finally {
      setUpload(null);
      uploadAbort.current = null;
      if (fileInput.current) fileInput.current.value = '';
    }
  }

  async function generate() {
    if (!selected || generating) return;
    const parsed = quizConfigSchema.safeParse({
      documentId: selected.id,
      questionCount: Number(config.questionCount),
      format: config.format,
      difficulty: config.difficulty,
      title: config.title || undefined,
    });
    if (!parsed.success) {
      setConfigErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setConfigErrors({});
    setGenError(null);
    setGenerating(true);
    setElapsed(0);
    try {
      const { quiz } = await api<{ quiz: QuizDetailDTO }>('/quizzes', { method: 'POST', body: parsed.data });
      toast.success(`Quiz ready: ${quiz.questions.length} questions`);
      router.push(`/quizzes/${quiz.id}`);
    } catch (e) {
      setGenError(e as Error);
      setGenerating(false);
    }
  }

  async function confirmDeleteDoc() {
    if (!deleteDoc) return;
    setDeleting(true);
    try {
      await api(`/documents/${deleteDoc.id}`, { method: 'DELETE' });
      docs.setData((prev) => ({ documents: (prev?.documents ?? []).filter((d) => d.id !== deleteDoc.id) }));
      if (selectedId === deleteDoc.id) setSelectedId(null);
      void quizzes.reload();
      toast.success('Document deleted');
      setDeleteDoc(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDeleting(false);
    }
  }

  async function confirmDeleteQuiz() {
    if (!deleteQuiz) return;
    setDeleting(true);
    try {
      await api(`/quizzes/${deleteQuiz.id}`, { method: 'DELETE' });
      quizzes.setData((prev) => ({ quizzes: (prev?.quizzes ?? []).filter((q) => q.id !== deleteQuiz.id) }));
      toast.success('Quiz deleted');
      setDeleteQuiz(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Quiz generator"
        description="Upload your notes and get a quiz written only from that material. Each answer is checked against a passage from your document."
        actions={
          <Link href="/quizzes/history" className="text-sm font-medium text-test-600 hover:underline">
            View quiz history →
          </Link>
        }
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          {/* Upload */}
          <Panel className="p-5 sm:p-6">
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                void handleFiles(e.dataTransfer.files);
              }}
              className={cn(
                'flex flex-col items-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors',
                dragging ? 'border-test-500 bg-test-50' : 'border-line-strong bg-sunken/40',
              )}
            >
              {upload ? (
                <div className="w-full max-w-sm" aria-live="polite">
                  <FileUp className="mx-auto size-8 text-test-600" aria-hidden />
                  <p className="mt-3 truncate text-sm font-medium">{upload.name}</p>
                  <ProgressBar value={upload.progress * 100} label="Upload progress" className="mt-3" tone="test" />
                  <p className="mt-2 text-xs text-muted">{upload.processing ? 'Extracting text and key concepts…' : `Uploading ${Math.round(upload.progress * 100)}%`}</p>
                  {!upload.processing && (
                    <Button variant="ghost" size="sm" className="mt-2" icon={<X className="size-3.5" />} onClick={() => uploadAbort.current?.abort()}>
                      Cancel upload
                    </Button>
                  )}
                </div>
              ) : (
                <>
                  <span className="flex size-12 items-center justify-center rounded-2xl bg-surface text-test-600 shadow-card">
                    <UploadCloud className="size-6" aria-hidden />
                  </span>
                  <p className="mt-4 font-semibold text-ink">Drag and drop your notes here</p>
                  <p className="mt-1 text-sm text-muted">PDF, DOCX or TXT · up to {maxMb} MB · text-based files only (scanned images are not supported)</p>
                  <Button variant="secondary" className="mt-4" onClick={() => fileInput.current?.click()}>
                    Choose a file
                  </Button>
                  <input
                    ref={fileInput}
                    type="file"
                    className="sr-only"
                    accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                    onChange={(e) => handleFiles(e.target.files)}
                    aria-label="Choose a document to upload"
                  />
                </>
              )}
            </div>
            {uploadError && (
              <p role="alert" className="mt-3 rounded-xl bg-bad-50 px-4 py-3 text-sm font-medium text-bad-600">
                {uploadError}
              </p>
            )}
          </Panel>

          {/* Documents + configuration */}
          {docs.loading && !docs.data ? (
            <Skeleton className="h-72" />
          ) : docs.error ? (
            <ErrorState message={errorMessage(docs.error)} onRetry={docs.reload} />
          ) : documents.length === 0 ? (
            <EmptyState icon={FileText} title="No documents yet">
              Upload lecture notes, a chapter or a study guide. Text is extracted on the server and only you can see it.
            </EmptyState>
          ) : (
            <Panel className="overflow-hidden">
              <div className="grid grid-cols-1 md:grid-cols-[230px_minmax(0,1fr)]">
                <div className="border-b border-line md:border-r md:border-b-0">
                  <h2 className="px-5 pt-5 pb-2 text-sm font-extrabold">Your documents</h2>
                  <ul className="max-h-[420px] overflow-y-auto px-2 pb-3" aria-label="Documents">
                    {documents.map((d) => {
                      const active = selected?.id === d.id;
                      return (
                        <li key={d.id}>
                          <button
                            type="button"
                            aria-pressed={active}
                            onClick={() => setSelectedId(d.id)}
                            className={cn('flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors', active ? 'bg-test-50' : 'hover:bg-sunken')}
                          >
                            <FileType2 className={cn('mt-0.5 size-4 shrink-0', active ? 'text-test-600' : 'text-muted')} aria-hidden />
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium text-ink">{d.fileName}</span>
                              <span className="text-xs text-muted">
                                {d.fileType} · {d.wordCount.toLocaleString()} words · {relativeTime(d.createdAt)}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                {selected && (
                  <div className="p-5 sm:p-6">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate font-extrabold">{selected.fileName}</h2>
                        <p className="tabular mt-0.5 text-xs text-muted">
                          {selected.fileType} · {formatBytes(selected.sizeBytes)}
                          {selected.pageCount ? ` · ${selected.pageCount} pages` : ''} · {selected.wordCount.toLocaleString()} words · uploaded {formatDate(selected.createdAt)}
                        </p>
                      </div>
                      <IconButton label={`Delete ${selected.fileName}`} className="hover:text-bad-600" onClick={() => setDeleteDoc(selected)}>
                        <Trash2 className="size-4" />
                      </IconButton>
                    </div>
                    {selected.truncated && (
                      <Notice tone="warn" className="mt-3">
                        This is a long document. Questions are generated from sections sampled evenly from its beginning, middle and end.
                      </Notice>
                    )}
                    {selected.keyConcepts.length > 0 && (
                      <div className="mt-4">
                        <p className="text-xs font-medium text-muted">Key concepts detected</p>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {selected.keyConcepts.map((k) => (
                            <span key={k} className="rounded-md bg-sunken px-2 py-0.5 text-xs font-medium text-ink-2">
                              {k}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    <details className="mt-3 text-sm">
                      <summary className="cursor-pointer font-medium text-muted hover:text-ink">Preview extracted text</summary>
                      <p className="mt-2 max-h-40 overflow-y-auto rounded-xl bg-sunken p-3 text-[13px] leading-relaxed whitespace-pre-line text-ink-2">{selected.preview}…</p>
                    </details>

                    <div className="mt-6 border-t border-line pt-5">
                      <h3 className="font-extrabold">Quiz settings</h3>
                      <div className="mt-4 grid gap-5 sm:grid-cols-2">
                        <Field label="Number of questions" error={configErrors.questionCount} hint={`${QUIZ_MIN_QUESTIONS}–${QUIZ_MAX_QUESTIONS}`}>
                          {(p) => (
                            <Input
                              {...p}
                              type="number"
                              min={QUIZ_MIN_QUESTIONS}
                              max={QUIZ_MAX_QUESTIONS}
                              value={config.questionCount}
                              onChange={(e) => setConfig({ ...config, questionCount: e.target.value })}
                            />
                          )}
                        </Field>
                        <Field label="Quiz title" optional error={configErrors.title}>
                          {(p) => <Input {...p} maxLength={120} value={config.title} onChange={(e) => setConfig({ ...config, title: e.target.value })} placeholder={`Quiz: ${selected.fileName.replace(/\.[^.]+$/, '')}`} />}
                        </Field>
                      </div>
                      <div className="mt-5 grid gap-5">
                        <div className="flex flex-col gap-1.5">
                          <span className="text-sm font-medium text-ink-2">Question format</span>
                          <Segmented
                            label="Question format"
                            value={config.format}
                            onChange={(format) => setConfig({ ...config, format })}
                            options={[
                              { value: 'MCQ', label: 'Multiple choice' },
                              { value: 'SHORT_ANSWER', label: 'Short answer' },
                              { value: 'MIXED', label: 'Mixed' },
                            ]}
                          />
                        </div>
                        <div className="flex flex-col gap-1.5">
                          <span className="text-sm font-medium text-ink-2">Difficulty</span>
                          <Segmented
                            label="Difficulty"
                            value={config.difficulty}
                            onChange={(difficulty) => setConfig({ ...config, difficulty })}
                            options={[
                              { value: 'BEGINNER', label: 'Recall' },
                              { value: 'INTERMEDIATE', label: 'Understand' },
                              { value: 'ADVANCED', label: 'Analyse' },
                            ]}
                          />
                        </div>
                      </div>
                      {genError && (
                        <ErrorState className="mt-5" title="The quiz could not be generated" message={errorMessage(genError)} onRetry={generate} />
                      )}
                      {generating ? (
                        <div className="mt-6 rounded-xl bg-ai-50 p-4">
                          <p className="tabular flex items-center gap-2 text-sm font-semibold text-ai-700">
                            <Loader2 className="size-4 animate-spin" aria-hidden /> Working… {elapsed} s
                          </p>
                          <p className="mt-1 text-xs text-ink-2">Documents of about 10 pages usually take under 30 seconds.</p>
                          <p className="mt-3 text-xs font-extrabold text-ink">What happens now</p>
                          <ol className="mt-2 space-y-1.5">
                            {GEN_STAGES.map((s) => (
                              <li key={s} className="flex items-center gap-2 text-xs text-ink-2">
                                <Roundel line="ai" state="ahead" size={12} />
                                {s}
                              </li>
                            ))}
                          </ol>
                        </div>
                      ) : (
                        <Button className="mt-6 w-full sm:w-auto" size="lg" icon={<ListChecks className="size-4" />} onClick={generate} disabled={status ? !status.ai.configured : false}>
                          Generate quiz
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </Panel>
          )}
        </div>

        {/* Quiz list */}
        <aside>
          <Panel className="p-5">
            <h2 className="font-extrabold">Your quizzes</h2>
            {quizzes.loading && !quizzes.data ? (
              <div className="mt-4 space-y-3">
                <Skeleton className="h-16" />
                <Skeleton className="h-16" />
              </div>
            ) : quizzes.error ? (
              <ErrorState className="mt-4" message={errorMessage(quizzes.error)} onRetry={quizzes.reload} />
            ) : !quizzes.data?.quizzes.length ? (
              <p className="mt-3 text-sm text-muted">Generated quizzes appear here so you can retake them any time.</p>
            ) : (
              <ul className="mt-3 divide-y divide-line">
                {quizzes.data.quizzes.map((q) => (
                  <li key={q.id} className="py-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink">{q.title}</p>
                        <p className="mt-0.5 text-xs text-muted">
                          {q.questionCount} questions · {label(q.format)} · {formatDate(q.createdAt)}
                        </p>
                      </div>
                      <IconButton label={`Delete ${q.title}`} className="-mt-1 size-8 hover:text-bad-600" onClick={() => setDeleteQuiz(q)}>
                        <Trash2 className="size-3.5" />
                      </IconButton>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <Link href={`/quizzes/${q.id}`} className="inline-flex items-center gap-1 rounded-lg bg-test-50 px-2.5 py-1 text-xs font-semibold text-test-700 hover:bg-test-100">
                        <Play className="size-3" aria-hidden /> {q.attempts ? 'Retake' : 'Start'}
                      </Link>
                      {q.attempts > 0 && (
                        <>
                          <Link href={`/quizzes/history?quiz=${q.id}`} className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-muted hover:bg-sunken hover:text-ink">
                            <ListChecks className="size-3" aria-hidden /> {q.attempts} attempt{q.attempts === 1 ? '' : 's'}
                          </Link>
                          <Badge tone={(q.bestPercent ?? 0) >= 75 ? 'ok' : (q.bestPercent ?? 0) >= 50 ? 'warn' : 'bad'} className="tabular">
                            best {q.bestPercent?.toFixed(0)}%
                          </Badge>
                        </>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </aside>
      </div>

      <ConfirmDialog
        open={Boolean(deleteDoc)}
        title="Delete this document?"
        description={
          <>
            The extracted text of “{deleteDoc?.fileName}” will be permanently deleted. Quizzes already generated from it, and your attempts, are kept.
          </>
        }
        confirmLabel="Delete document"
        tone="danger"
        busy={deleting}
        onClose={() => setDeleteDoc(null)}
        onConfirm={confirmDeleteDoc}
      />
      <ConfirmDialog
        open={Boolean(deleteQuiz)}
        title="Delete this quiz?"
        description={<>“{deleteQuiz?.title}” and all of its attempts and results will be permanently deleted.</>}
        confirmLabel="Delete quiz"
        tone="danger"
        busy={deleting}
        onClose={() => setDeleteQuiz(null)}
        onConfirm={confirmDeleteQuiz}
      />
    </>
  );
}
