'use client';

import { usePathname } from 'next/navigation';
import { cn } from '@/lib/format';
import { cssVars, reachDelay } from './motion';

export type LineId = 'plan' | 'build' | 'test' | 'ai';

export const LINES: Record<LineId, { name: string; letter: string; color: string; bright: string; text: string; tint: string }> = {
  plan: { name: 'Plan', letter: 'P', color: '#d6262e', bright: '#ef4b52', text: 'text-plan-600', tint: 'bg-plan-50' },
  build: { name: 'Build', letter: 'B', color: '#1d5fc4', bright: '#4b8af0', text: 'text-build-600', tint: 'bg-build-50' },
  test: { name: 'Test', letter: 'T', color: '#0e8a4b', bright: '#2fbf72', text: 'text-test-600', tint: 'bg-test-50' },
  ai: { name: 'Proposed', letter: 'AI', color: '#7446d8', bright: '#9c7af0', text: 'text-ai-600', tint: 'bg-ai-50' },
};

export function lineForPath(path: string): LineId | null {
  if (path.startsWith('/roadmaps')) return 'plan';
  if (path.startsWith('/projects')) return 'build';
  if (path.startsWith('/quizzes')) return 'test';
  return null;
}

export function LineBullet({ line, size = 'md', className }: { line: LineId; size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const l = LINES[line];
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-extrabold text-white',
        size === 'sm' && 'size-5 text-[10px]',
        size === 'md' && 'size-7 text-[13px]',
        size === 'lg' && 'size-11 text-lg',
        line === 'ai' && 'outline-2 outline-offset-2 outline-dashed outline-ai-600/60',
        className,
      )}
      style={{ background: l.color }}
    >
      <span className="translate-y-[1px]">{l.letter}</span>
    </span>
  );
}

/** A station on a line: done (filled), here (filled + signal halo) or ahead (hollow). */
export function Roundel({ line, state, size = 14, className }: { line: LineId; state: 'done' | 'here' | 'ahead'; size?: number; className?: string }) {
  const c = LINES[line].color;
  return (
    <span
      aria-hidden
      className={cn('inline-block shrink-0 rounded-full', state === 'here' && 'animate-here', className)}
      style={{
        width: size,
        height: size,
        background: state === 'ahead' ? '#fff' : state === 'here' ? '#fff' : c,
        border: `${Math.max(3, Math.round(size / 4))}px solid ${state === 'here' ? '#151515' : c}`,
      }}
    />
  );
}

/**
 * Horizontal line with evenly spaced stations; `done` stations are filled and the
 * line is solid up to the current one. Used as the progress indicator everywhere.
 * On arrival the line grows from the first station and each station lights up as
 * the line reaches it.
 */
export function LineProgress({
  line,
  stops,
  done,
  label,
  className,
}: {
  line: LineId;
  stops: number;
  done: number;
  label: string;
  className?: string;
}) {
  const n = Math.max(2, stops);
  const d = Math.max(0, Math.min(n, done));
  const pct = n <= 1 ? 0 : (Math.min(d, n - 1) / (n - 1)) * 100;
  const c = LINES[line].color;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={n}
      aria-valuenow={d}
      className={cn('relative h-4', className)}
    >
      <div className="absolute inset-x-1.5 top-1/2 h-1.5 -translate-y-1/2 rounded-full" style={{ background: `${c}26` }} />
      <div
        className="grow-x absolute top-1/2 left-1.5 h-1.5 -translate-y-1/2 rounded-full transition-[width] duration-700 ease-[var(--ease-out-expo)]"
        style={{ width: `calc((100% - 0.75rem) * ${pct / 100})`, background: c, ...cssVars({ '--dur': '1100ms', '--d': '120ms' }) }}
      />
      <div className="absolute inset-0 flex items-center justify-between">
        {Array.from({ length: n }, (_, i) => (
          <span key={i} className="station-on inline-flex" style={cssVars({ '--d': `${i <= d && pct > 0 ? reachDelay(i / (n - 1) / (pct / 100), 1100, 120) : 520}ms` })}>
            <Roundel line={line} state={i < d ? 'done' : i === d && d < n ? 'here' : 'ahead'} size={i === d ? 14 : 12} className={i === d ? 'animate-none' : undefined} />
          </span>
        ))}
      </div>
    </div>
  );
}

/** Page title set as a station sign: line bullet, name, then the line running out under it. */
export function StationSign({
  title,
  description,
  actions,
  line: lineProp,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  line?: LineId | null;
}) {
  const path = usePathname();
  const line = lineProp === undefined ? lineForPath(path) : lineProp;
  const color = line ? LINES[line].color : '#151515';
  return (
    <header className="mb-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 items-start gap-3.5">
          {line && <LineBullet line={line} size="lg" className="station-on mt-0.5" />}
          <div className="min-w-0">
            <h1 className="text-[1.7rem] leading-[1.05] font-extrabold tracking-tight [overflow-wrap:break-word] text-ink min-[360px]:text-[2rem] sm:text-[2.35rem]">{title}</h1>
            {description && <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">{description}</p>}
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2 sm:pb-1">{actions}</div>}
      </div>
      {/* The line runs out from the left terminus; the far terminus lights when it arrives. */}
      <div aria-hidden className="relative mt-5 h-1.5">
        <span className="grow-x absolute inset-0 rounded-full" style={{ background: color, ...cssVars({ '--dur': '1000ms', '--d': '80ms' }) }} />
        <span className="station-on absolute top-1/2 left-0 size-3.5 -translate-y-1/2 rounded-full border-[3px] bg-white" style={{ borderColor: color }} />
        <span
          className="station-on absolute top-1/2 right-0 size-3.5 -translate-y-1/2 rounded-full border-[3px] bg-white"
          style={{ borderColor: color, ...cssVars({ '--d': '620ms' }) }}
        />
      </div>
    </header>
  );
}

/** Icon for AI-generated material: a dashed proposed line ending in an open station. */
export function ProposedIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={cn('size-4', className)} aria-hidden fill="none" stroke="currentColor" strokeLinecap="round">
      <path d="M1.5 8h7" strokeWidth="2.4" strokeDasharray="2.2 2.4" />
      <circle cx="12" cy="8" r="2.6" strokeWidth="2" />
    </svg>
  );
}
