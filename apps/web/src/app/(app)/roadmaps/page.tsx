'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Map, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import type { RoadmapSummaryDTO } from '@copilot/shared';
import { ButtonLink, IconButton } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Badge, EmptyState, ErrorState, PageHeader, PageSkeleton, ProgressBar } from '@/components/ui/feedback';
import { api, errorMessage } from '@/lib/api';
import { formatDate, label, weeks } from '@/lib/format';
import { useResource } from '@/lib/hooks';

export default function RoadmapsPage() {
  const { data, error, loading, reload, setData } = useResource<{ roadmaps: RoadmapSummaryDTO[] }>('/roadmaps');
  const [toDelete, setToDelete] = useState<RoadmapSummaryDTO | null>(null);
  const [deleting, setDeleting] = useState(false);

  async function confirmDelete() {
    if (!toDelete) return;
    setDeleting(true);
    try {
      await api(`/roadmaps/${toDelete.id}`, { method: 'DELETE' });
      setData((prev) => ({ roadmaps: (prev?.roadmaps ?? []).filter((r) => r.id !== toDelete.id) }));
      toast.success('Roadmap deleted');
      setToDelete(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Roadmaps"
        description="Your saved learning plans. Open one to tick off topics and milestones."
        actions={
          <ButtonLink href="/roadmaps/new" icon={<Plus className="size-4" />}>
            New roadmap
          </ButtonLink>
        }
      />
      {loading && !data ? (
        <PageSkeleton />
      ) : error ? (
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      ) : !data?.roadmaps.length ? (
        <EmptyState icon={Map} title="No roadmaps yet" action={<ButtonLink href="/roadmaps/new" icon={<Plus className="size-4" />}>Create your first roadmap</ButtonLink>}>
          A roadmap breaks a learning goal into phases, ordered topics and milestones, sized to the hours you have each week.
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2" data-stagger>
          {data.roadmaps.map((r) => (
            <li key={r.id} className="group relative flex flex-col rounded-2xl border border-line bg-surface p-5 shadow-card transition-[border-color,box-shadow] hover:border-plan-100 hover:shadow-raised">
              <div className="flex items-start justify-between gap-3">
                <Link href={`/roadmaps/${r.id}`} className="font-semibold text-ink after:absolute after:inset-0 after:rounded-2xl hover:text-plan-700">
                  {r.title}
                </Link>
                <IconButton label={`Delete ${r.title}`} className="relative z-10 -mt-1 -mr-2 text-faint hover:text-bad-600" onClick={() => setToDelete(r)}>
                  <Trash2 className="size-4" />
                </IconButton>
              </div>
              <p className="mt-1 line-clamp-2 text-sm text-muted">{r.goal}</p>
              <div className="mt-3 flex flex-wrap gap-1.5">
                <Badge>{weeks(r.totalWeeks)}</Badge>
                <Badge>{r.weeklyHours} h/week</Badge>
                <Badge>{label(r.currentLevel)}</Badge>
                {r.sourceProject && <Badge tone="info">For a project</Badge>}
              </div>
              <div className="mt-auto pt-5">
                <div className="flex items-center gap-3">
                  <ProgressBar value={r.progress.percent} label={`${r.title} progress`} tone="plan" />
                  <span className="tabular text-sm font-semibold">{r.progress.percent}%</span>
                </div>
                <p className="tabular mt-2 text-xs text-muted">
                  {r.progress.topicsCompleted}/{r.progress.topicsTotal} topics · created {formatDate(r.createdAt)}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={Boolean(toDelete)}
        title="Delete this roadmap?"
        description={
          <>
            “{toDelete?.title}” and all of its progress will be permanently deleted. This cannot be undone.
          </>
        }
        confirmLabel="Delete roadmap"
        tone="danger"
        busy={deleting}
        onClose={() => setToDelete(null)}
        onConfirm={confirmDelete}
      />
    </>
  );
}
