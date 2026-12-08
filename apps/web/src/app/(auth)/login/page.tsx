'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { loginSchema, type UserDTO } from '@copilot/shared';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';
import { Notice } from '@/components/ui/feedback';
import { api, ApiError, errorMessage } from '@/lib/api';

// Same-site paths only: "//host", "/\host" and embedded tabs or newlines can all resolve to another origin.
function safeNext(next: string | null) {
  return next && /^\/(?![/\\])/.test(next) && !/[\\\u0000-\u001f\u007f]/.test(next) ? next : '/dashboard';
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reason = params.get('reason');

  // Already signed in? Skip the form.
  useEffect(() => {
    api<{ user: UserDTO }>('/auth/me')
      .then(() => router.replace(safeNext(params.get('next'))))
      .catch(() => undefined);
  }, [router, params]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setFormError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message])));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const { user } = await api<{ user: UserDTO }>('/auth/login', { method: 'POST', body: parsed.data });
      router.replace(user.onboardingCompleted || user.role === 'ADMIN' ? safeNext(params.get('next')) : '/onboarding');
    } catch (err) {
      setFormError(err instanceof ApiError && err.code === 'VALIDATION_ERROR' ? 'Check your email and password.' : errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="text-2xl font-extrabold text-ink">Welcome back</h1>
      <p className="mt-1.5 text-[15px] text-muted">Sign in to continue your roadmap, projects and quizzes.</p>
      {reason === 'expired' && (
        <Notice tone="warn" className="mt-5">
          Your session has expired. Please sign in again.
        </Notice>
      )}
      {reason === 'inactive' && (
        <Notice tone="bad" className="mt-5">
          This account has been deactivated. Contact an administrator.
        </Notice>
      )}
      <form onSubmit={onSubmit} noValidate className="mt-7 space-y-4">
        <Field label="Email" error={errors.email} required>
          {(p) => <Input {...p} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@college.edu" />}
        </Field>
        <Field label="Password" error={errors.password} required>
          {(p) => <Input {...p} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Field>
        {formError && (
          <p role="alert" className="rounded-xl bg-bad-50 px-3.5 py-2.5 text-sm font-medium text-bad-600">
            {formError}
          </p>
        )}
        <Button type="submit" size="lg" loading={busy} className="w-full">
          Sign in
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        New to Student Co-Pilot?{' '}
        <Link href="/register" className="font-medium text-brand-600 hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
