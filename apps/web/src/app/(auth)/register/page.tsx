'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { registerSchema, type UserDTO } from '@copilot/shared';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { api, ApiError, errorMessage } from '@/lib/api';
import { cn } from '@/lib/format';

function strength(pw: string) {
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return Math.min(4, s);
}

export default function RegisterPage() {
  const router = useRouter();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const score = strength(form.password);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    const parsed = registerSchema.safeParse(form);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const i of parsed.error.issues) next[String(i.path[0])] ??= i.message;
      setErrors(next);
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await api<{ user: UserDTO }>('/auth/register', { method: 'POST', body: parsed.data });
      router.replace('/onboarding');
    } catch (err) {
      if (err instanceof ApiError && err.details) {
        setErrors(Object.fromEntries(Object.entries(err.details).map(([k, v]) => [k, v[0]])));
      }
      setFormError(errorMessage(err));
      setBusy(false);
    }
  }

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <>
      <h1 className="text-2xl font-extrabold text-ink">Create your account</h1>
      <p className="mt-1.5 text-[15px] text-muted">Free for students. It takes about a minute to set up your profile.</p>
      <form onSubmit={onSubmit} noValidate className="mt-7 space-y-4">
        <Field label="Full name" error={errors.name} required>
          {(p) => <Input {...p} autoComplete="name" value={form.name} onChange={set('name')} placeholder="e.g. Ananya Sharma" />}
        </Field>
        <Field label="Email" error={errors.email} required>
          {(p) => <Input {...p} type="email" autoComplete="email" value={form.email} onChange={set('email')} placeholder="you@college.edu" />}
        </Field>
        <Field label="Password" error={errors.password} hint="At least 8 characters, with a letter and a number." required>
          {(p) => <Input {...p} type="password" autoComplete="new-password" value={form.password} onChange={set('password')} />}
        </Field>
        {form.password && (
          <div className="flex items-center gap-2" aria-live="polite">
            <div className="flex flex-1 gap-1">
              {[0, 1, 2, 3].map((i) => (
                <span
                  key={i}
                  className={cn('h-1 flex-1 rounded-full', i < score ? (score <= 1 ? 'bg-bad-600' : score <= 2 ? 'bg-warn-600' : 'bg-ok-600') : 'bg-sunken')}
                />
              ))}
            </div>
            <span className="text-xs text-muted">{['Too weak', 'Weak', 'Fair', 'Good', 'Strong'][score]}</span>
          </div>
        )}
        {formError && (
          <p role="alert" className="rounded-xl bg-bad-50 px-3.5 py-2.5 text-sm font-medium text-bad-600">
            {formError}
          </p>
        )}
        <Button type="submit" size="lg" loading={busy} className="w-full">
          Create account
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{' '}
        <Link href="/login" className="font-medium text-brand-600 hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}
