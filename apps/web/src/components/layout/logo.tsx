import { cn } from '@/lib/format';

/** Three lines (plan, build, test) meeting at one interchange. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={cn('size-8', className)} aria-hidden>
      <rect width="32" height="32" rx="7" fill="#151515" />
      <path d="M5 9h7l7 7" fill="none" stroke="#ef4b52" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M5 16h14" fill="none" stroke="#4b8af0" strokeWidth="3.2" strokeLinecap="round" />
      <path d="M5 23h7l7-7" fill="none" stroke="#2fbf72" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="21.5" cy="16" r="5" fill="#fff" stroke="#ffc20e" strokeWidth="2.6" />
    </svg>
  );
}

export function Logo({ className, tone = 'dark' }: { className?: string; tone?: 'dark' | 'light' }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <LogoMark />
      <span className={cn('pt-0.5 text-[16px] font-extrabold tracking-tight whitespace-nowrap', tone === 'light' ? 'text-white' : 'text-ink')}>Student Co-Pilot</span>
    </span>
  );
}
