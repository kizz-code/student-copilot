'use client';

import { useEffect, useState } from 'react';
import { Cpu, KeyRound, ShieldAlert, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { COMMON_SKILLS, PROJECT_DOMAINS, changePasswordSchema, profileUpdateSchema, type ProfileDTO, type ProjectDomain } from '@copilot/shared';
import { useAuth } from '@/components/layout/auth';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { Field, Input, Textarea } from '@/components/ui/field';
import { Badge, ErrorState, PageHeader, PageSkeleton, Panel } from '@/components/ui/feedback';
import { ChipSelect, SkillEditor, TagInput, type SkillValue } from '@/components/ui/tag-input';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useResource, useSystemStatus } from '@/lib/hooks';

function issuesToMap(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0])] ??= i.message;
  return out;
}

export default function SettingsPage() {
  const { refresh, logout, user } = useAuth();
  const status = useSystemStatus();
  const { data, error, loading, reload } = useResource<{ profile: ProfileDTO }>('/profile');

  const [form, setForm] = useState({
    name: '',
    institution: '',
    program: '',
    yearOfStudy: '',
    bio: '',
    learningGoals: '',
    weeklyHours: '',
    interests: [] as string[],
    preferredDomains: [] as ProjectDomain[],
    skills: [] as SkillValue[],
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirm: '' });
  const [pwErrors, setPwErrors] = useState<Record<string, string>>({});
  const [pwBusy, setPwBusy] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePw, setDeletePw] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    const p = data?.profile;
    if (!p) return;
    setForm({
      name: p.name,
      institution: p.institution ?? '',
      program: p.program ?? '',
      yearOfStudy: p.yearOfStudy ? String(p.yearOfStudy) : '',
      bio: p.bio ?? '',
      learningGoals: p.learningGoals ?? '',
      weeklyHours: p.weeklyHours ? String(p.weeklyHours) : '',
      interests: p.interests,
      preferredDomains: p.preferredDomains,
      skills: p.skills,
    });
  }, [data]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    const parsed = profileUpdateSchema.safeParse({
      ...form,
      yearOfStudy: form.yearOfStudy ? Number(form.yearOfStudy) : null,
      weeklyHours: form.weeklyHours ? Number(form.weeklyHours) : null,
    });
    if (!parsed.success) {
      setErrors(issuesToMap(parsed.error.issues));
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      await api('/profile', { method: 'PUT', body: parsed.data });
      await refresh();
      toast.success('Profile updated');
    } catch (err) {
      if (err instanceof ApiError && err.details) setErrors(Object.fromEntries(Object.entries(err.details).map(([k, v]) => [k.split('.')[0], v[0]])));
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    const parsed = changePasswordSchema.safeParse(pw);
    const next = parsed.success ? {} : issuesToMap(parsed.error.issues);
    if (pw.newPassword !== pw.confirm) next.confirm = 'Passwords do not match';
    if (Object.keys(next).length) {
      setPwErrors(next);
      return;
    }
    setPwErrors({});
    setPwBusy(true);
    try {
      await api('/auth/change-password', { method: 'POST', body: { currentPassword: pw.currentPassword, newPassword: pw.newPassword } });
      setPw({ currentPassword: '', newPassword: '', confirm: '' });
      toast.success('Password changed. Other devices have been signed out.');
    } catch (err) {
      if (err instanceof ApiError && err.details) setPwErrors(Object.fromEntries(Object.entries(err.details).map(([k, v]) => [k, v[0]])));
      else toast.error(errorMessage(err));
    } finally {
      setPwBusy(false);
    }
  }

  async function deleteAccount() {
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await api('/auth/account', { method: 'DELETE', body: { password: deletePw, confirm: deleteConfirm } });
      toast.success('Your account and all data were deleted');
      window.location.href = '/';
    } catch (err) {
      setDeleteError(errorMessage(err));
      setDeleteBusy(false);
    }
  }

  if (loading && !data) return <PageSkeleton />;
  if (error) return <ErrorState message={errorMessage(error)} onRetry={reload} />;

  return (
    <>
      <PageHeader title="Profile & settings" description="Your profile pre-fills roadmaps and project recommendations." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <form onSubmit={saveProfile} noValidate>
          <Panel className="p-6 sm:p-8">
            <h2 className="flex items-center gap-2 font-extrabold">
              <UserRound className="size-4 text-brand-600" aria-hidden /> Profile
            </h2>
            <div className="mt-5 grid gap-5 sm:grid-cols-2">
              <Field label="Full name" required error={errors.name}>
                {(p) => <Input {...p} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
              </Field>
              <Field label="Email">{(p) => <Input {...p} value={data?.profile.email ?? ''} disabled readOnly />}</Field>
              <Field label="College / university" optional error={errors.institution}>
                {(p) => <Input {...p} value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} />}
              </Field>
              <Field label="Program" optional error={errors.program}>
                {(p) => <Input {...p} value={form.program} onChange={(e) => setForm({ ...form, program: e.target.value })} />}
              </Field>
              <Field label="Year of study" optional error={errors.yearOfStudy}>
                {(p) => <Input {...p} type="number" min={1} max={8} value={form.yearOfStudy} onChange={(e) => setForm({ ...form, yearOfStudy: e.target.value })} />}
              </Field>
              <Field label="Study hours per week" optional error={errors.weeklyHours}>
                {(p) => <Input {...p} type="number" min={1} max={80} value={form.weeklyHours} onChange={(e) => setForm({ ...form, weeklyHours: e.target.value })} />}
              </Field>
              <Field label="Short bio" optional error={errors.bio} className="sm:col-span-2">
                {(p) => <Textarea {...p} rows={2} maxLength={500} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />}
              </Field>
              <Field label="Learning goals" optional error={errors.learningGoals} className="sm:col-span-2">
                {(p) => <Textarea {...p} rows={2} maxLength={500} value={form.learningGoals} onChange={(e) => setForm({ ...form, learningGoals: e.target.value })} />}
              </Field>
            </div>
            <div className="mt-6 space-y-6 border-t border-line pt-6">
              <Field label="Skills" error={errors.skills}>
                {(p) => <SkillEditor id={p.id} describedBy={p['aria-describedby']} value={form.skills} onChange={(skills) => setForm({ ...form, skills })} suggestions={COMMON_SKILLS} max={40} />}
              </Field>
              <Field label="Interests" optional error={errors.interests}>
                {(p) => <TagInput id={p.id} describedBy={p['aria-describedby']} value={form.interests} onChange={(interests) => setForm({ ...form, interests })} placeholder="e.g. Healthcare" />}
              </Field>
              <div>
                <p className="mb-2 text-sm font-medium text-ink-2">Preferred domains</p>
                <ChipSelect label="Preferred domains" options={PROJECT_DOMAINS} value={form.preferredDomains} onChange={(preferredDomains) => setForm({ ...form, preferredDomains })} max={6} />
              </div>
            </div>
            <div className="mt-8 flex justify-end">
              <Button type="submit" loading={saving}>
                Save profile
              </Button>
            </div>
          </Panel>
        </form>

        <div className="space-y-6">
          <Panel className="p-6">
            <h2 className="flex items-center gap-2 font-extrabold">
              <Cpu className="size-4 text-ai-600" aria-hidden /> AI configuration
            </h2>
            {status ? (
              <dl className="mt-4 space-y-3 text-sm">
                <div>
                  <dt className="text-muted">Language model</dt>
                  <dd className="mt-0.5 flex flex-wrap items-center gap-2 font-medium">
                    {status.ai.configured ? `${status.ai.provider} · ${status.ai.model}` : 'Not configured'}
                    <Badge tone={status.ai.mode === 'live' ? 'ok' : status.ai.mode === 'mock' ? 'warn' : 'bad'}>
                      {status.ai.mode === 'live' ? 'Live' : status.ai.mode === 'mock' ? 'Mock (development)' : 'Unavailable'}
                    </Badge>
                  </dd>
                </div>
                <div>
                  <dt className="text-muted">Semantic similarity</dt>
                  <dd className="mt-0.5 font-medium">
                    {status.embeddings.mode === 'sentence-transformer' ? `Sentence Transformer (${status.embeddings.model})` : 'TF-IDF cosine similarity'}
                  </dd>
                  {status.embeddings.detail && <dd className="mt-0.5 text-xs text-muted">{status.embeddings.detail}</dd>}
                </div>
                <div>
                  <dt className="text-muted">Upload limit</dt>
                  <dd className="mt-0.5 font-medium">{status.limits.maxUploadMb} MB · PDF, DOCX, TXT</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-3 text-sm text-muted">Loading…</p>
            )}
          </Panel>

          <form onSubmit={changePassword} noValidate>
            <Panel className="space-y-4 p-6">
              <h2 className="flex items-center gap-2 font-extrabold">
                <KeyRound className="size-4 text-brand-600" aria-hidden /> Change password
              </h2>
              <Field label="Current password" error={pwErrors.currentPassword}>
                {(p) => <Input {...p} type="password" autoComplete="current-password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />}
              </Field>
              <Field label="New password" error={pwErrors.newPassword} hint="At least 8 characters with a letter and a number.">
                {(p) => <Input {...p} type="password" autoComplete="new-password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} />}
              </Field>
              <Field label="Confirm new password" error={pwErrors.confirm}>
                {(p) => <Input {...p} type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />}
              </Field>
              <Button type="submit" variant="secondary" loading={pwBusy} className="w-full">
                Update password
              </Button>
            </Panel>
          </form>

          <Panel className="border-bad-600/20 p-6">
            <h2 className="flex items-center gap-2 font-extrabold text-bad-600">
              <ShieldAlert className="size-4" aria-hidden /> Account
            </h2>
            <p className="mt-2 text-sm text-muted">Signed in as {user?.email}.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={logout}>
                Sign out
              </Button>
              <Button variant="danger" onClick={() => setDeleteOpen(true)}>
                Delete account
              </Button>
            </div>
          </Panel>
        </div>
      </div>

      <ConfirmDialog
        open={deleteOpen}
        title="Delete your account?"
        description="This permanently deletes your profile, roadmaps, saved projects, uploaded document text, quizzes and results. This cannot be undone."
        confirmLabel="Delete everything"
        tone="danger"
        busy={deleteBusy}
        confirmDisabled={deleteConfirm !== 'DELETE' || !deletePw}
        onClose={() => {
          setDeleteOpen(false);
          setDeleteError(null);
        }}
        onConfirm={deleteAccount}
      >
        <div className="space-y-3">
          <Field label="Your password">{(p) => <Input {...p} type="password" autoComplete="current-password" value={deletePw} onChange={(e) => setDeletePw(e.target.value)} />}</Field>
          <Field label="Type DELETE to confirm">{(p) => <Input {...p} value={deleteConfirm} onChange={(e) => setDeleteConfirm(e.target.value)} autoComplete="off" />}</Field>
          {deleteError && (
            <p role="alert" className="text-sm font-medium text-bad-600">
              {deleteError}
            </p>
          )}
        </div>
      </ConfirmDialog>
    </>
  );
}
