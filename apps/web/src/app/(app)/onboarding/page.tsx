'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { toast } from 'sonner';
import { COMMON_SKILLS, PROJECT_DOMAINS, profileUpdateSchema, type ProfileDTO, type ProjectDomain } from '@copilot/shared';
import { useAuth } from '@/components/layout/auth';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/field';
import { ErrorState, Panel, Skeleton } from '@/components/ui/feedback';
import { ChipSelect, SkillEditor, TagInput, type SkillValue } from '@/components/ui/tag-input';
import { api, ApiError, errorMessage } from '@/lib/api';
import { useResource } from '@/lib/hooks';
import { cn } from '@/lib/format';

const STEPS = ['About you', 'Your skills', 'Interests & goals'] as const;
const INTEREST_SUGGESTIONS = ['Healthcare', 'Education', 'Finance', 'Agriculture', 'Sustainability', 'Gaming', 'Social impact', 'Accessibility', 'Open source', 'Productivity', 'Sports', 'Music'];

export default function OnboardingPage() {
  const router = useRouter();
  const { refresh, user } = useAuth();
  const { data, error, reload } = useResource<{ profile: ProfileDTO }>('/profile');
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [form, setForm] = useState({
    name: '',
    institution: '',
    program: '',
    yearOfStudy: '' as string,
    skills: [] as SkillValue[],
    interests: [] as string[],
    preferredDomains: [] as ProjectDomain[],
    learningGoals: '',
    weeklyHours: '' as string,
  });

  useEffect(() => {
    const p = data?.profile;
    if (!p) return;
    setForm({
      name: p.name,
      institution: p.institution ?? '',
      program: p.program ?? '',
      yearOfStudy: p.yearOfStudy ? String(p.yearOfStudy) : '',
      skills: p.skills,
      interests: p.interests,
      preferredDomains: p.preferredDomains,
      learningGoals: p.learningGoals ?? '',
      weeklyHours: p.weeklyHours ? String(p.weeklyHours) : '',
    });
  }, [data]);

  async function save(complete: boolean) {
    setBusy(true);
    const payload = {
      ...form,
      yearOfStudy: form.yearOfStudy ? Number(form.yearOfStudy) : null,
      weeklyHours: form.weeklyHours ? Number(form.weeklyHours) : null,
      completeOnboarding: complete,
    };
    const parsed = profileUpdateSchema.safeParse(payload);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      setErrors(next);
      setBusy(false);
      const first = String(parsed.error.issues[0]?.path[0]);
      if (['name', 'institution', 'program', 'yearOfStudy'].includes(first)) setStep(0);
      else if (first === 'skills') setStep(1);
      return;
    }
    try {
      await api('/profile', { method: 'PUT', body: parsed.data });
      await refresh();
      toast.success('Profile saved');
      router.replace('/dashboard');
    } catch (e) {
      if (e instanceof ApiError && e.details) setErrors(Object.fromEntries(Object.entries(e.details).map(([k, v]) => [k.split('.')[0], v[0]])));
      toast.error(errorMessage(e));
      setBusy(false);
    }
  }

  if (error) return <ErrorState message={errorMessage(error)} onRetry={reload} />;
  if (!data) return <Skeleton className="mx-auto h-[480px] max-w-2xl" />;

  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="text-[1.75rem] leading-tight font-extrabold">Set up your profile{user ? `, ${user.name.split(' ')[0]}` : ''}</h1>
      <p className="mt-1.5 text-[15px] text-muted">
        Your skills and interests pre-fill roadmaps and project recommendations. You can change everything later in settings.
      </p>

      <ol className="mt-7 flex gap-2" aria-label="Progress">
        {STEPS.map((s, i) => (
          <li key={s} className="flex-1">
            <div className={cn('h-1.5 rounded-full transition-colors', i <= step ? 'bg-brand-500' : 'bg-line')} />
            <p className={cn('mt-2 text-xs font-medium', i === step ? 'text-ink' : 'text-muted')} aria-current={i === step ? 'step' : undefined}>
              {i + 1}. {s}
            </p>
          </li>
        ))}
      </ol>

      <Panel className="mt-6 p-6 sm:p-8">
        {step === 0 && (
          <div className="grid gap-5 sm:grid-cols-2">
            <Field label="Full name" error={errors.name} required className="sm:col-span-2">
              {(p) => <Input {...p} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />}
            </Field>
            <Field label="College / university" optional error={errors.institution} className="sm:col-span-2">
              {(p) => <Input {...p} value={form.institution} onChange={(e) => setForm({ ...form, institution: e.target.value })} placeholder="e.g. IET, DAVV Indore" />}
            </Field>
            <Field label="Program" optional error={errors.program}>
              {(p) => <Input {...p} value={form.program} onChange={(e) => setForm({ ...form, program: e.target.value })} placeholder="e.g. B.E. Computer Engineering" />}
            </Field>
            <Field label="Year of study" optional error={errors.yearOfStudy}>
              {(p) => (
                <Input {...p} type="number" min={1} max={8} inputMode="numeric" value={form.yearOfStudy} onChange={(e) => setForm({ ...form, yearOfStudy: e.target.value })} />
              )}
            </Field>
          </div>
        )}

        {step === 1 && (
          <Field label="Skills you already have" hint="Search or type a skill, press Enter, then set your level." error={errors.skills}>
            {(p) => (
              <SkillEditor
                id={p.id}
                invalid={p['aria-invalid']}
                describedBy={p['aria-describedby']}
                value={form.skills}
                onChange={(skills) => setForm({ ...form, skills })}
                suggestions={COMMON_SKILLS}
                max={40}
              />
            )}
          </Field>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <Field label="Interests" optional hint="Themes you care about, used to match project ideas." error={errors.interests}>
              {(p) => (
                <TagInput
                  id={p.id}
                  describedBy={p['aria-describedby']}
                  value={form.interests}
                  onChange={(interests) => setForm({ ...form, interests })}
                  suggestions={INTEREST_SUGGESTIONS}
                  placeholder="e.g. Healthcare, Education"
                />
              )}
            </Field>
            <div>
              <p className="mb-2 text-sm font-medium text-ink-2">
                Preferred domains <span className="font-normal text-muted">(up to 6)</span>
              </p>
              <ChipSelect label="Preferred domains" options={PROJECT_DOMAINS} value={form.preferredDomains} onChange={(preferredDomains) => setForm({ ...form, preferredDomains })} max={6} />
            </div>
            <div className="grid gap-5 sm:grid-cols-[1fr_180px]">
              <Field label="Learning goals" optional error={errors.learningGoals}>
                {(p) => (
                  <Textarea
                    {...p}
                    value={form.learningGoals}
                    onChange={(e) => setForm({ ...form, learningGoals: e.target.value })}
                    placeholder="e.g. Become confident with full-stack development this semester"
                  />
                )}
              </Field>
              <Field label="Study hours / week" optional error={errors.weeklyHours}>
                {(p) => <Input {...p} type="number" min={1} max={80} value={form.weeklyHours} onChange={(e) => setForm({ ...form, weeklyHours: e.target.value })} />}
              </Field>
            </div>
          </div>
        )}

        <div className="mt-8 flex flex-col-reverse gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          <Button variant="ghost" onClick={() => save(true)} disabled={busy}>
            Skip for now
          </Button>
          <div className="flex gap-2">
            {step > 0 && (
              <Button variant="secondary" onClick={() => setStep(step - 1)} icon={<ArrowLeft className="size-4" />} disabled={busy}>
                Back
              </Button>
            )}
            {step < STEPS.length - 1 ? (
              <Button onClick={() => setStep(step + 1)}>
                Continue <ArrowRight className="size-4" />
              </Button>
            ) : (
              <Button onClick={() => save(true)} loading={busy}>
                Finish setup
              </Button>
            )}
          </div>
        </div>
      </Panel>
    </div>
  );
}
