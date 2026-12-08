'use client';

import { useState } from 'react';
import { Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  DIFFICULTIES,
  PROJECT_DOMAINS,
  PROJECT_TYPES,
  adminProjectSchema,
  type AdminOverviewDTO,
  type Difficulty,
  type ProjectDTO,
  type ProjectDomain,
  type ProjectType,
} from '@copilot/shared';
import { useAuth } from '@/components/layout/auth';
import { Button, IconButton } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/field';
import { Badge, EmptyState, ErrorState, PageHeader, PageSkeleton, Panel } from '@/components/ui/feedback';
import { api, errorMessage } from '@/lib/api';
import { formatDate, label } from '@/lib/format';
import { useResource } from '@/lib/hooks';

const splitList = (s: string) =>
  s
    .split(/[,\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

const EMPTY_PROJECT = {
  title: '',
  description: '',
  domain: PROJECT_DOMAINS[0] as ProjectDomain,
  difficulty: 'BEGINNER' as Difficulty,
  projectType: 'Web App' as ProjectType,
  estimatedWeeks: '6',
  requiredSkills: '',
  techStack: '',
  learningOutcomes: '',
  prerequisites: '',
  extensions: '',
};

export default function AdminPage() {
  const { user } = useAuth();
  const overview = useResource<AdminOverviewDTO>(user?.role === 'ADMIN' ? '/admin/overview' : null);
  const catalog = useResource<{ projects: ProjectDTO[] }>(user?.role === 'ADMIN' ? '/admin/projects' : null);
  const [pendingUser, setPendingUser] = useState<{ id: string; name: string; action: 'deactivate' | 'activate' | 'delete' } | null>(null);
  const [pendingProject, setPendingProject] = useState<ProjectDTO | null>(null);
  const [busy, setBusy] = useState(false);
  const [showAdd, setShowAdd] = useState(false);
  const [draft, setDraft] = useState(EMPTY_PROJECT);
  const [draftErrors, setDraftErrors] = useState<Record<string, string>>({});

  if (user?.role !== 'ADMIN') {
    return (
      <EmptyState icon={ShieldCheck} title="Administrator access required">
        This area is only available to administrators.
      </EmptyState>
    );
  }
  if (overview.loading && !overview.data) return <PageSkeleton />;
  if (overview.error || !overview.data) return <ErrorState message={errorMessage(overview.error)} onRetry={overview.reload} />;

  const { counts, users } = overview.data;

  async function applyUserAction() {
    if (!pendingUser) return;
    setBusy(true);
    try {
      if (pendingUser.action === 'delete') await api(`/admin/users/${pendingUser.id}`, { method: 'DELETE' });
      else await api(`/admin/users/${pendingUser.id}`, { method: 'PATCH', body: { isActive: pendingUser.action === 'activate' } });
      toast.success(pendingUser.action === 'delete' ? 'User deleted' : pendingUser.action === 'activate' ? 'User reactivated' : 'User deactivated');
      setPendingUser(null);
      await overview.reload();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function deleteProject() {
    if (!pendingProject) return;
    setBusy(true);
    try {
      await api(`/admin/projects/${pendingProject.id}`, { method: 'DELETE' });
      toast.success('Project removed from the catalog');
      setPendingProject(null);
      await Promise.all([catalog.reload(), overview.reload()]);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  async function addProject(e: React.FormEvent) {
    e.preventDefault();
    const parsed = adminProjectSchema.safeParse({
      ...draft,
      estimatedWeeks: Number(draft.estimatedWeeks),
      requiredSkills: splitList(draft.requiredSkills),
      techStack: splitList(draft.techStack),
      learningOutcomes: splitList(draft.learningOutcomes),
      prerequisites: splitList(draft.prerequisites),
      extensions: splitList(draft.extensions),
    });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      setDraftErrors(next);
      return;
    }
    setDraftErrors({});
    setBusy(true);
    try {
      await api('/admin/projects', { method: 'POST', body: parsed.data });
      toast.success('Project added to the curated catalog');
      setDraft(EMPTY_PROJECT);
      setShowAdd(false);
      await Promise.all([catalog.reload(), overview.reload()]);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const stat = (k: string, v: number) => (
    <div key={k} className="px-5 py-4">
      <dt className="text-[13px] text-muted">{k}</dt>
      <dd className="tabular mt-1 text-xl font-semibold">{v}</dd>
    </div>
  );

  return (
    <>
      <PageHeader title="Administration" description="Manage user accounts and the curated project catalog." />
      <dl className="grid grid-cols-2 divide-x divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-card sm:grid-cols-4 lg:grid-cols-7 lg:divide-y-0">
        {stat('Users', counts.users)}
        {stat('Active users', counts.activeUsers)}
        {stat('Roadmaps', counts.roadmaps)}
        {stat('Quizzes', counts.quizzes)}
        {stat('Attempts', counts.attempts)}
        {stat('Curated projects', counts.curatedProjects)}
        {stat('Saved AI ideas', counts.aiProjects)}
      </dl>

      <Panel className="mt-8 overflow-hidden">
        <h2 className="px-5 pt-5 font-extrabold">Users</h2>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-sunken/70 text-left text-xs text-muted">
              <tr>
                <th scope="col" className="px-5 py-3 font-medium">Name</th>
                <th scope="col" className="px-5 py-3 font-medium">Role</th>
                <th scope="col" className="px-5 py-3 font-medium">Joined</th>
                <th scope="col" className="px-5 py-3 font-medium">Last sign-in</th>
                <th scope="col" className="px-5 py-3 text-right font-medium">Roadmaps / quizzes</th>
                <th scope="col" className="px-5 py-3 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-5 py-3">
                    <p className="font-medium">{u.name}</p>
                    <p className="text-xs text-muted">{u.email}</p>
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex gap-1.5">
                      <Badge tone={u.role === 'ADMIN' ? 'ai' : 'neutral'}>{u.role === 'ADMIN' ? 'Admin' : 'Student'}</Badge>
                      {!u.isActive && <Badge tone="bad">Deactivated</Badge>}
                    </div>
                  </td>
                  <td className="px-5 py-3 text-ink-2">{formatDate(u.createdAt)}</td>
                  <td className="px-5 py-3 text-ink-2">{u.lastLoginAt ? formatDate(u.lastLoginAt) : '—'}</td>
                  <td className="tabular px-5 py-3 text-right text-ink-2">
                    {u.roadmaps} / {u.quizzes}
                  </td>
                  <td className="px-5 py-3 text-right">
                    {u.id === user.id ? (
                      <span className="text-xs text-muted">You</span>
                    ) : (
                      <div className="flex justify-end gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => setPendingUser({ id: u.id, name: u.name, action: u.isActive ? 'deactivate' : 'activate' })}>
                          {u.isActive ? 'Deactivate' : 'Reactivate'}
                        </Button>
                        <IconButton label={`Delete ${u.name}`} className="hover:text-bad-600" onClick={() => setPendingUser({ id: u.id, name: u.name, action: 'delete' })}>
                          <Trash2 className="size-4" />
                        </IconButton>
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel className="mt-8 p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-extrabold">Curated project catalog</h2>
          <Button size="sm" icon={<Plus className="size-4" />} onClick={() => setShowAdd(!showAdd)} variant={showAdd ? 'secondary' : 'primary'}>
            {showAdd ? 'Close form' : 'Add project'}
          </Button>
        </div>
        {showAdd && (
          <form onSubmit={addProject} noValidate className="mt-5 grid gap-4 rounded-xl bg-sunken/60 p-5 sm:grid-cols-2">
            <Field label="Title" required error={draftErrors.title} className="sm:col-span-2">
              {(p) => <Input {...p} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />}
            </Field>
            <Field label="Description" required error={draftErrors.description} className="sm:col-span-2" hint="At least 40 characters.">
              {(p) => <Textarea {...p} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />}
            </Field>
            <Field label="Domain" error={draftErrors.domain}>
              {(p) => (
                <Select {...p} value={draft.domain} onChange={(e) => setDraft({ ...draft, domain: e.target.value as ProjectDomain })}>
                  {PROJECT_DOMAINS.map((d) => (
                    <option key={d}>{d}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Difficulty" error={draftErrors.difficulty}>
              {(p) => (
                <Select {...p} value={draft.difficulty} onChange={(e) => setDraft({ ...draft, difficulty: e.target.value as Difficulty })}>
                  {DIFFICULTIES.map((d) => (
                    <option key={d} value={d}>
                      {label(d)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Project type" error={draftErrors.projectType}>
              {(p) => (
                <Select {...p} value={draft.projectType} onChange={(e) => setDraft({ ...draft, projectType: e.target.value as ProjectType })}>
                  {PROJECT_TYPES.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Estimated weeks" error={draftErrors.estimatedWeeks}>
              {(p) => <Input {...p} type="number" min={1} max={52} value={draft.estimatedWeeks} onChange={(e) => setDraft({ ...draft, estimatedWeeks: e.target.value })} />}
            </Field>
            {(
              [
                ['requiredSkills', 'Required skills'],
                ['techStack', 'Technology stack'],
                ['learningOutcomes', 'Learning outcomes'],
                ['prerequisites', 'Prerequisites'],
                ['extensions', 'Possible extensions'],
              ] as const
            ).map(([k, l]) => (
              <Field key={k} label={l} hint="Comma or line separated" error={draftErrors[k]}>
                {(p) => <Textarea {...p} rows={2} value={draft[k]} onChange={(e) => setDraft({ ...draft, [k]: e.target.value })} />}
              </Field>
            ))}
            <div className="flex items-end justify-end sm:col-span-2">
              <Button type="submit" loading={busy}>
                Add to catalog
              </Button>
            </div>
          </form>
        )}
        {catalog.error ? (
          <ErrorState className="mt-4" message={errorMessage(catalog.error)} onRetry={catalog.reload} />
        ) : (
          <ul className="mt-4 divide-y divide-line">
            {(catalog.data?.projects ?? []).map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{p.title}</p>
                  <p className="text-xs text-muted">
                    {p.domain} · {label(p.difficulty)} · {p.estimatedWeeks} weeks
                  </p>
                </div>
                <IconButton label={`Remove ${p.title}`} className="hover:text-bad-600" onClick={() => setPendingProject(p)}>
                  <Trash2 className="size-4" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <ConfirmDialog
        open={Boolean(pendingUser)}
        title={pendingUser?.action === 'delete' ? 'Delete this user permanently?' : pendingUser?.action === 'deactivate' ? 'Deactivate this user?' : 'Reactivate this user?'}
        description={
          pendingUser?.action === 'delete'
            ? `${pendingUser.name}'s account and all of their roadmaps, documents, quizzes and results will be permanently deleted.`
            : pendingUser?.action === 'deactivate'
              ? `${pendingUser.name} will be signed out everywhere and cannot sign in until reactivated. Their data is kept.`
              : `${pendingUser?.name} will be able to sign in again.`
        }
        confirmLabel={pendingUser?.action === 'delete' ? 'Delete user' : pendingUser?.action === 'deactivate' ? 'Deactivate' : 'Reactivate'}
        tone={pendingUser?.action === 'activate' ? 'primary' : 'danger'}
        busy={busy}
        onClose={() => setPendingUser(null)}
        onConfirm={applyUserAction}
      />
      <ConfirmDialog
        open={Boolean(pendingProject)}
        title="Remove this project from the catalog?"
        description={`“${pendingProject?.title}” will be removed permanently, including from students' shortlists.`}
        confirmLabel="Remove project"
        tone="danger"
        busy={busy}
        onClose={() => setPendingProject(null)}
        onConfirm={deleteProject}
      />
    </>
  );
}
