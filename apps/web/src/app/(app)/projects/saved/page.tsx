'use client';

import { useState } from 'react';
import { Bookmark, BrainCircuit } from 'lucide-react';
import { toast } from 'sonner';
import type { SavedProjectDTO } from '@copilot/shared';
import { ProjectCard } from '@/components/project-card';
import { ButtonLink } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { EmptyState, ErrorState, PageHeader, PageSkeleton } from '@/components/ui/feedback';
import { api, errorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useResource } from '@/lib/hooks';

export default function SavedProjectsPage() {
  const { data, error, loading, reload, setData } = useResource<{ saved: SavedProjectDTO[] }>('/projects/saved');
  const [toRemove, setToRemove] = useState<SavedProjectDTO | null>(null);
  const [busy, setBusy] = useState(false);

  async function remove() {
    if (!toRemove) return;
    setBusy(true);
    try {
      setData(await api<{ saved: SavedProjectDTO[] }>(`/projects/${toRemove.project.id}/save`, { method: 'DELETE' }));
      toast.success('Removed from your shortlist');
      setToRemove(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Saved projects"
        description="Your shortlist. Turn any project into a learning roadmap that covers its skill gaps."
        actions={
          <ButtonLink href="/projects" variant="secondary" icon={<BrainCircuit className="size-4" />}>
            Find more projects
          </ButtonLink>
        }
      />
      {loading && !data ? (
        <PageSkeleton />
      ) : error ? (
        <ErrorState message={errorMessage(error)} onRetry={reload} />
      ) : !data?.saved.length ? (
        <EmptyState icon={Bookmark} title="Your shortlist is empty" action={<ButtonLink href="/projects">Get recommendations</ButtonLink>}>
          Save projects from your recommendations to compare them here and plan a roadmap for the one you choose.
        </EmptyState>
      ) : (
        <div className="space-y-4" data-stagger>
          {data.saved.map((s) => (
            <div key={s.id}>
              <p className="mb-1.5 text-xs text-muted">Saved {formatDate(s.savedAt)}{s.note ? ` · ${s.note}` : ''}</p>
              <ProjectCard project={s.project} saved onToggleSave={() => setToRemove(s)} />
            </div>
          ))}
        </div>
      )}
      <ConfirmDialog
        open={Boolean(toRemove)}
        title="Remove from shortlist?"
        description={
          toRemove?.project.source === 'AI_GENERATED'
            ? `“${toRemove.project.title}” is an AI-generated idea. Once removed it can't be recovered, unless the AI happens to suggest it again.`
            : `“${toRemove?.project.title}” will be removed from your shortlist. You can save it again from recommendations.`
        }
        confirmLabel="Remove"
        tone="danger"
        busy={busy}
        onClose={() => setToRemove(null)}
        onConfirm={remove}
      />
    </>
  );
}
