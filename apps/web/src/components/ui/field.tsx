'use client';

import { forwardRef, useId } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/format';

const control =
  'w-full rounded-lg border-[1.5px] border-line-strong bg-surface px-3.5 text-[15px] text-ink transition-[border-color,box-shadow] placeholder:text-faint hover:border-ink/50 focus:border-ink focus:outline-none focus:ring-4 focus:ring-signal/50 disabled:bg-sunken disabled:text-muted aria-[invalid=true]:border-bad-600 aria-[invalid=true]:focus:ring-bad-50';

interface FieldProps {
  label: string;
  hint?: React.ReactNode;
  error?: string;
  required?: boolean;
  optional?: boolean;
  className?: string;
  children: (props: { id: string; 'aria-invalid'?: boolean; 'aria-describedby'?: string }) => React.ReactNode;
}

export function Field({ label, hint, error, required, optional, className, children }: FieldProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={cn('flex flex-col gap-1.5', className)}>
      <label htmlFor={id} className="text-sm font-bold text-ink">
        {label}
        {required && <span className="text-bad-600"> *</span>}
        {optional && <span className="font-normal text-muted"> (optional)</span>}
      </label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {hint && !error && (
        <p id={hintId} className="text-[13px] text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="text-[13px] font-medium text-bad-600">
          {error}
        </p>
      )}
    </div>
  );
}

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} className={cn(control, 'h-11', className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { className, rows = 3, ...rest },
  ref,
) {
  return <textarea ref={ref} rows={rows} className={cn(control, 'resize-y py-2.5 leading-relaxed', className)} {...rest} />;
});

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className, children, ...rest },
  ref,
) {
  return (
    <div className="relative">
      <select ref={ref} className={cn(control, 'h-11 appearance-none pr-10', className)} {...rest}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-muted" aria-hidden />
    </div>
  );
});

export function Checkbox({
  checked,
  onChange,
  label,
  disabled,
  className,
  size = 'md',
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
  className?: string;
  size?: 'md' | 'lg';
}) {
  return (
    <label className={cn('relative inline-flex shrink-0 cursor-pointer items-center', disabled && 'cursor-not-allowed opacity-60', className)}>
      <input
        type="checkbox"
        className="peer absolute inset-0 cursor-pointer opacity-0"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
      />
      <span
        aria-hidden
        className={cn(
          'flex items-center justify-center rounded-full border-[3px] transition-[background-color,border-color,transform] duration-200 ease-[var(--ease-out-expo)] peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-build-600 peer-active:scale-90',
          size === 'lg' ? 'size-6' : 'size-5',
          checked ? 'station-pop border-[var(--tick,#151515)] bg-[var(--tick,#151515)] text-white' : 'border-line-strong bg-surface text-transparent hover:border-[var(--tick,#151515)]',
        )}
      >
        <Check className={size === 'lg' ? 'size-3.5' : 'size-3'} strokeWidth={3.5} />
      </span>
    </label>
  );
}

const RADIO_KEYS = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End'];

/**
 * Arrow-key handling for a radiogroup of buttons (WAI-ARIA radio pattern): arrows move and
 * select with wrap-around, Home/End jump to the ends. Pair with a roving tabIndex so the
 * group is a single tab stop.
 */
export function radioGroupKeyDown<T>(e: React.KeyboardEvent<HTMLElement>, values: readonly T[], current: T, select: (value: T) => void) {
  if (!RADIO_KEYS.includes(e.key) || values.length === 0) return;
  e.preventDefault();
  const n = values.length;
  const i = Math.max(0, values.indexOf(current));
  const next =
    e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i + 1) % n : (i - 1 + n) % n;
  select(values[next]);
  const radios = e.currentTarget.closest('[role="radiogroup"]')?.querySelectorAll<HTMLElement>('[role="radio"]');
  radios?.[next]?.focus();
}

/** Roving tabIndex: the checked option, or the first one when nothing is checked. */
export function radioTabIndex<T>(values: readonly T[], current: T, value: T) {
  const focusable = values.includes(current) ? current : values[0];
  return value === focusable ? 0 : -1;
}

export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: string; hint?: string }[];
  label: string;
  className?: string;
}) {
  const values = options.map((o) => o.value);
  return (
    <div role="radiogroup" aria-label={label} className={cn('inline-flex flex-wrap gap-1 rounded-lg border-[1.5px] border-line-strong bg-surface p-1', className)}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={radioTabIndex(values, value, o.value)}
            title={o.hint}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => radioGroupKeyDown(e, values, value, onChange)}
            className={cn(
              'h-9 flex-1 rounded-md px-3 pt-px text-sm font-bold whitespace-nowrap transition-[background-color,color,box-shadow]',
              active ? 'bg-ink text-white' : 'text-muted hover:bg-sunken hover:text-ink',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
