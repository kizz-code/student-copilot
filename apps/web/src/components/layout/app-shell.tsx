'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { LogOut, Menu, Settings, ShieldCheck, X } from 'lucide-react';
import { cn, firstName } from '@/lib/format';
import { useSystemStatus } from '@/lib/hooks';
import { Button } from '../ui/button';
import { ErrorState, PageSkeleton } from '../ui/feedback';
import { LINES, LineBullet, type LineId } from '../metro';
import { useAuth } from './auth';
import { Logo } from './logo';

interface Station {
  href: string;
  label: string;
  match?: (path: string) => boolean;
}

const ROUTE: { line: LineId; stations: Station[] }[] = [
  {
    line: 'plan',
    stations: [
      { href: '/roadmaps', label: 'Roadmaps', match: (p) => p === '/roadmaps' || (/^\/roadmaps\/[^/]+$/.test(p) && p !== '/roadmaps/new') },
      { href: '/roadmaps/new', label: 'New roadmap' },
    ],
  },
  {
    line: 'build',
    stations: [
      { href: '/projects', label: 'Project ideas', match: (p) => p === '/projects' },
      { href: '/projects/saved', label: 'Saved projects' },
    ],
  },
  {
    line: 'test',
    stations: [
      {
        href: '/quizzes',
        label: 'Quizzes',
        match: (p) => p === '/quizzes' || /^\/quizzes\/(?!history)[^/]+$/.test(p) || p.startsWith('/quizzes/attempts'),
      },
      { href: '/quizzes/history', label: 'Quiz history' },
    ],
  },
];

function isActive(s: Station, path: string) {
  return s.match ? s.match(path) : path === s.href || path.startsWith(`${s.href}/`);
}

function StationDot({ color, active }: { color: string; active: boolean }) {
  return (
    <span
      aria-hidden
      className={cn('relative z-10 block shrink-0 rounded-full transition-transform duration-300 ease-[var(--ease-out-expo)]', active ? 'size-[18px] animate-here' : 'size-3.5 group-hover:scale-125')}
      style={{
        background: active ? '#fff' : '#151515',
        border: `${active ? 4 : 3}px solid ${active ? '#ffc20e' : color}`,
      }}
    />
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, loading, error, refresh, logout } = useAuth();
  const pathname = usePathname();
  const [drawer, setDrawer] = useState(false);
  const status = useSystemStatus();

  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const drawerWasOpen = useRef(false);

  useEffect(() => setDrawer(false), [pathname]);

  useEffect(() => {
    if (!drawer) {
      if (drawerWasOpen.current) menuButton.current?.focus();
      drawerWasOpen.current = false;
      return;
    }
    drawerWasOpen.current = true;
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawer(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [drawer]);

  const homeActive = pathname === '/dashboard' || pathname === '/onboarding';

  const nav = (
    <nav aria-label="Main" className="flex flex-1 flex-col overflow-y-auto px-4 pt-5 pb-4">
      <Link
        href="/dashboard"
        aria-current={pathname === '/dashboard' ? 'page' : undefined}
        className={cn(
          'group mb-5 flex items-center gap-3 rounded-lg px-2 py-2 text-[15px] font-bold transition-colors',
          homeActive ? 'bg-white/10 text-white' : 'text-white/75 hover:bg-white/5 hover:text-white',
        )}
      >
        <span aria-hidden className="flex size-7 items-center justify-center rounded-full border-[4px] border-white bg-[#151515]">
          <span className={cn('size-2 rounded-full', homeActive ? 'bg-signal' : 'bg-white')} />
        </span>
        <span className="pt-0.5">Dashboard</span>
      </Link>

      <div className="space-y-4">
        {ROUTE.map(({ line, stations }) => {
          const l = LINES[line];
          return (
            <div key={line}>
              <p className="mb-1 flex items-center gap-2 px-2 text-[11px] font-extrabold tracking-[0.12em] text-white/55 uppercase">
                <LineBullet line={line} size="sm" />
                <span className="pt-0.5">{l.name} line</span>
              </p>
              <ul className="relative">
                <span aria-hidden className="absolute top-1 bottom-1 left-[17px] w-[5px] rounded-full" style={{ background: l.bright }} />
                {stations.map((s) => {
                  const active = isActive(s, pathname);
                  return (
                    <li key={s.href}>
                      <Link
                        href={s.href}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'group flex h-10 items-center gap-3.5 rounded-lg pr-2 pl-[12px] text-[14px] font-semibold transition-colors',
                          active ? 'bg-white/10 text-white' : 'text-white/70 hover:bg-white/5 hover:text-white',
                        )}
                      >
                        <span className="flex w-[15px] justify-center">
                          <StationDot color={l.bright} active={active} />
                        </span>
                        <span className="pt-0.5">{s.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>

      <div className="mt-auto space-y-0.5 border-t border-white/10 pt-4">
        {user?.role === 'ADMIN' && (
          <Link
            href="/admin"
            aria-current={pathname.startsWith('/admin') ? 'page' : undefined}
            className={cn(
              'flex items-center gap-3 rounded-lg px-2.5 py-2 text-[14px] font-semibold',
              pathname.startsWith('/admin') ? 'bg-white/10 text-white' : 'text-white/70 hover:bg-white/5 hover:text-white',
            )}
          >
            <ShieldCheck className="size-[18px]" aria-hidden /> <span className="pt-0.5">Admin</span>
          </Link>
        )}
        <Link
          href="/settings"
          aria-current={pathname.startsWith('/settings') ? 'page' : undefined}
          className={cn(
            'flex items-center gap-3 rounded-lg px-2.5 py-2 text-[14px] font-semibold',
            pathname.startsWith('/settings') ? 'bg-white/10 text-white' : 'text-white/70 hover:bg-white/5 hover:text-white',
          )}
        >
          <Settings className="size-[18px]" aria-hidden /> <span className="pt-0.5">Profile & settings</span>
        </Link>
        <button
          type="button"
          onClick={logout}
          className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-[14px] font-semibold text-white/70 hover:bg-white/5 hover:text-white"
        >
          <LogOut className="size-[18px]" aria-hidden /> <span className="pt-0.5">Sign out</span>
        </button>
      </div>
    </nav>
  );

  const account = user && (
    <div className="flex items-center gap-3 border-t border-white/10 px-5 py-4">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-signal pt-0.5 text-sm font-extrabold text-ink" aria-hidden>
        {firstName(user.name).charAt(0).toUpperCase()}
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-bold text-white">{user.name}</p>
        <p className="truncate text-xs text-white/55">{user.email}</p>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[256px_1fr]">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:shadow-raised"
      >
        Skip to content
      </a>

      <div className="hidden bg-[#151515] lg:block">
        <aside className="sticky top-0 flex h-dvh flex-col">
        <div className="px-5 pt-5">
          <Link href="/dashboard" aria-label="Student Co-Pilot home">
            <Logo tone="light" />
          </Link>
        </div>
        {nav}
        {account}
      </aside>
      </div>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-[#151515] px-4 lg:hidden">
        <Link href="/dashboard" aria-label="Student Co-Pilot home">
          <Logo tone="light" />
        </Link>
        <button
          ref={menuButton}
          type="button"
          onClick={() => setDrawer(true)}
          className="rounded-lg p-2 text-white hover:bg-white/10"
          aria-label="Open navigation"
          aria-expanded={drawer}
        >
          <Menu className="size-5" />
        </button>
      </header>
      {drawer && (
        <div className="fixed inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className="absolute inset-0 bg-ink/50" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[min(18rem,85vw)] animate-rise flex-col bg-[#151515] shadow-raised">
            <div className="flex items-center justify-between px-5 pt-4">
              <Logo tone="light" />
              <button ref={closeButton} type="button" onClick={() => setDrawer(false)} className="rounded-lg p-2 text-white hover:bg-white/10" aria-label="Close navigation">
                <X className="size-5" />
              </button>
            </div>
            {nav}
            {account}
          </div>
        </div>
      )}

      <div className="min-w-0">
        {status?.ai.mode === 'mock' && (
          <div className="flex items-center justify-center gap-3 bg-signal px-4 py-2 text-[13px] text-ink">
            <span className="hidden shrink-0 rounded bg-ink px-1.5 pt-[3px] pb-0.5 text-[11px] font-extrabold tracking-wider text-signal uppercase sm:inline">
              Mock mode
            </span>
            <p>
              <strong className="font-extrabold">AI_PROVIDER=mock.</strong> Roadmaps, project ideas and quizzes come from fixed templates, not from an AI model.
            </p>
          </div>
        )}
        {status?.ai.mode === 'unconfigured' && (
          <div className="bg-bad-600 px-4 py-2 text-center text-[13px] text-white">
            <strong className="font-extrabold">AI is not configured on this server.</strong> Generation is unavailable until an administrator sets an AI provider and
            API key.
          </div>
        )}
        <main id="main" className="mx-auto w-full max-w-[1180px] px-4 py-7 sm:px-6 lg:px-10 lg:py-10">
          {loading ? (
            <PageSkeleton />
          ) : error ? (
            <ErrorState title="Could not load your account" message={error} onRetry={refresh} />
          ) : user ? (
            children
          ) : (
            <div className="flex justify-center py-20">
              <Button variant="secondary" onClick={() => (window.location.href = '/login')}>
                Go to sign in
              </Button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
