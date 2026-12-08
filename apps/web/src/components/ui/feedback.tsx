import { AlertTriangle, Info, RotateCw, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/format';
import { Button } from './button';
import { LINES, ProposedIcon, StationSign, type LineId } from '../metro';
import { cssVars } from '@/components/motion';

export function Spinner({ className, label = 'Loading' }: { className?: string; label?: string }) {
  return (
    <span role="status" aria-label={label} className={cn('inline-block size-5 animate-spin rounded-full border-[3px] border-line border-t-ink', className)} />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={cn('skeleton', className)} />;
}

export function PageSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-9 w-64" />
      <Skeleton className="h-4 w-96 max-w-full" />
      <div className="grid gap-4 md:grid-cols-3">
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
        <Skeleton className="h-32" />
      </div>
      <Skeleton className="h-64" />
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
  className,
  line = 'build',
}: {
  icon: LucideIcon;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  line?: LineId;
}) {
  const c = LINES[line].color;
  return (
    <div className={cn('relative overflow-hidden rounded-2xl border border-line bg-surface px-6 py-12 text-center', className)}>
      <div aria-hidden className="mx-auto mb-6 flex w-full max-w-xs items-center">
        <span className="h-1.5 flex-1 rounded-l-full" style={{ background: c }} />
        <span className="flex size-12 items-center justify-center rounded-full border-[5px] bg-white" style={{ borderColor: c }}>
          <Icon className="size-5 text-ink" aria-hidden />
        </span>
        <span className="flex-1 border-t-[6px] border-dotted" style={{ borderColor: `${c}55` }} />
      </div>
      <h3 className="text-lg font-extrabold text-ink">{title}</h3>
      {children && <div className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-muted">{children}</div>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retrying,
  className,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retrying?: boolean;
  className?: string;
}) {
  return (
    <div role="alert" className={cn('flex flex-col items-start gap-3 rounded-2xl border border-bad-600/20 bg-bad-50 p-5 sm:flex-row sm:items-center', className)}>
      <AlertTriangle className="size-5 shrink-0 text-bad-600" aria-hidden />
      <div className="flex-1">
        <p className="font-semibold text-bad-600">{title}</p>
        <p className="mt-0.5 text-sm text-ink-2">{message}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry} loading={retrying} icon={<RotateCw className="size-3.5" />}>
          Try again
        </Button>
      )}
    </div>
  );
}

type Tone = 'info' | 'warn' | 'ok' | 'bad' | 'ai';

const toneClass: Record<Tone, string> = {
  info: 'bg-brand-50 text-brand-700 border-brand-100',
  warn: 'bg-warn-50 text-warn-600 border-warn-600/15',
  ok: 'bg-ok-50 text-ok-600 border-ok-600/15',
  bad: 'bg-bad-50 text-bad-600 border-bad-600/15',
  ai: 'bg-ai-50 text-ai-700 border-dashed border-ai-600/50',
};

export function Notice({ tone = 'info', title, children, className }: { tone?: Tone; title?: string; children: React.ReactNode; className?: string }) {
  const Icon = tone === 'ai' ? ProposedIcon : tone === 'info' ? Info : AlertTriangle;
  return (
    <div className={cn('flex gap-3 rounded-xl border px-4 py-3 text-sm', toneClass[tone], className)}>
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="leading-relaxed">
        {title && <p className="font-semibold">{title}</p>}
        <div className={cn(title && 'mt-0.5', 'text-ink-2')}>{children}</div>
      </div>
    </div>
  );
}

const badgeTone: Record<Tone | 'neutral', string> = {
  neutral: 'bg-sunken text-ink-2',
  info: 'bg-brand-50 text-brand-700',
  warn: 'bg-warn-50 text-warn-600',
  ok: 'bg-ok-50 text-ok-600',
  bad: 'bg-bad-50 text-bad-600',
  ai: 'bg-ai-50 text-ai-700 ring-1 ring-ai-600/40 ring-inset',
};

export function Badge({ tone = 'neutral', children, className, icon }: { tone?: Tone | 'neutral'; children: React.ReactNode; className?: string; icon?: React.ReactNode }) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md px-2 pt-[3px] pb-0.5 text-xs font-bold whitespace-nowrap', badgeTone[tone], className)}>
      {icon}
      {children}
    </span>
  );
}

export function ProgressBar({
  value,
  className,
  tone = 'brand',
  label,
}: {
  value: number;
  className?: string;
  tone?: 'brand' | 'ok' | LineId;
  label: string;
}) {
  const v = Math.max(0, Math.min(100, value));
  const color = tone === 'brand' ? '#151515' : tone === 'ok' ? LINES.test.color : LINES[tone].color;
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(v)}
      aria-valuemin={0}
      aria-valuemax={100}
      className={cn('relative h-2 w-full rounded-full', className)}
      style={{ background: `${color}22` }}
    >
      <div
        className="grow-x h-full rounded-full transition-[width] duration-700 ease-[var(--ease-out-expo)]"
        style={{ width: `${v}%`, background: color, ...cssVars({ '--d': '150ms', '--dur': '1000ms' }) }}
      />
      {v > 0 && v < 100 && (
        <span
          aria-hidden
          className="station-on absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] bg-white transition-[left] duration-700 ease-[var(--ease-out-expo)]"
          style={{ left: `${v}%`, borderColor: color }}
        />
      )}
    </div>
  );
}

export function Panel({ className, children, as: Tag = 'section' }: { className?: string; children: React.ReactNode; as?: 'section' | 'div' | 'article' }) {
  return <Tag className={cn('rounded-2xl border border-line bg-surface', className)}>{children}</Tag>;
}

export function PageHeader({
  title,
  description,
  actions,
  line,
}: {
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  line?: LineId | null;
}) {
  return <StationSign title={title} description={description} actions={actions} line={line} />;
}
