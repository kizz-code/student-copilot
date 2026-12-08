'use client';

import { useId, useMemo, useRef, useState } from 'react';
import { Plus, X } from 'lucide-react';
import { SKILL_LEVELS, type SkillLevel } from '@copilot/shared';
import { cn, label as labelOf } from '@/lib/format';
import { radioGroupKeyDown, radioTabIndex } from './field';

/**
 * Free-text tag input with a searchable suggestion list (combobox pattern).
 * Enter or comma adds the typed value; arrow keys move through suggestions.
 */
export function TagInput({
  value,
  onChange,
  suggestions = [],
  placeholder,
  max = 15,
  id,
  invalid,
  describedBy,
  ariaLabel,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  suggestions?: readonly string[];
  placeholder?: string;
  max?: number;
  id?: string;
  invalid?: boolean;
  describedBy?: string;
  ariaLabel?: string;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const q = query.trim().toLowerCase();
    const taken = new Set(value.map((v) => v.toLowerCase()));
    return suggestions.filter((s) => !taken.has(s.toLowerCase()) && (!q || s.toLowerCase().includes(q))).slice(0, 8);
  }, [query, suggestions, value]);

  const add = (raw: string) => {
    const v = raw.trim().replace(/,$/, '').slice(0, 80);
    if (!v || value.some((x) => x.toLowerCase() === v.toLowerCase()) || value.length >= max) return;
    onChange([...value, v]);
    setQuery('');
    setActive(0);
  };

  return (
    <div
      className={cn(
        'relative flex min-h-11 w-full flex-wrap items-center gap-1.5 rounded-lg border-[1.5px] border-line-strong bg-surface px-2 py-1.5 transition-[border-color,box-shadow] hover:border-ink/50 focus-within:border-ink focus-within:ring-4 focus-within:ring-signal/50',
        invalid ? 'border-bad-600' : 'border-line hover:border-line-strong',
      )}
      onClick={() => inputRef.current?.focus()}
    >
      {value.map((tag) => (
        <span key={tag} className="inline-flex items-center gap-1 rounded-md bg-ink pt-1.5 pb-1 pr-1 pl-2.5 text-[13px] font-bold text-white">
          {tag}
          <button
            type="button"
            className="relative rounded p-0.5 text-white/70 after:absolute after:-inset-2 after:content-[''] hover:bg-white/15 hover:text-white"
            aria-label={`Remove ${tag}`}
            onClick={(e) => {
              e.stopPropagation();
              onChange(value.filter((v) => v !== tag));
            }}
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        ref={inputRef}
        id={id}
        role="combobox"
        aria-expanded={open && matches.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        aria-label={ariaLabel}
        aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined}
        className="h-8 min-w-[8rem] flex-1 bg-transparent px-1.5 text-[15px] text-ink outline-none placeholder:text-faint"
        placeholder={value.length >= max ? `Maximum ${max} reached` : placeholder}
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            const typed = query.trim();
            const exact = matches.find((m) => m.toLowerCase() === typed.toLowerCase());
            if (exact) add(exact);
            else if (e.key === 'Enter' && open && matches[active]) add(matches[active]);
            else add(typed);
          } else if (e.key === 'ArrowDown') {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, matches.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === 'Backspace' && !query && value.length) {
            onChange(value.slice(0, -1));
          } else if (e.key === 'Escape') {
            setOpen(false);
          }
        }}
      />
      {open && (matches.length > 0 || query.trim()) && (
        <ul id={listId} role="listbox" className="absolute top-full right-0 left-0 z-30 mt-1.5 max-h-64 overflow-auto rounded-xl border border-line bg-surface p-1 shadow-raised">
          {matches.map((m, i) => (
            <li
              key={m}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                add(m);
              }}
              onMouseEnter={() => setActive(i)}
              className={cn('cursor-pointer rounded-lg px-3 py-2 text-sm', i === active ? 'bg-ink text-white' : 'text-ink-2')}
            >
              {m}
            </li>
          ))}
          {query.trim() && !matches.some((m) => m.toLowerCase() === query.trim().toLowerCase()) && (
            <li
              role="option"
              aria-selected={false}
              onMouseDown={(e) => {
                e.preventDefault();
                add(query);
              }}
              className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted hover:bg-sunken"
            >
              <Plus className="size-3.5" /> Add “{query.trim()}”
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

export interface SkillValue {
  name: string;
  level: SkillLevel;
}

export function SkillEditor({
  value,
  onChange,
  suggestions,
  invalid,
  id,
  describedBy,
  max = 30,
}: {
  value: SkillValue[];
  onChange: (next: SkillValue[]) => void;
  suggestions: readonly string[];
  invalid?: boolean;
  id?: string;
  describedBy?: string;
  max?: number;
}) {
  return (
    <div className="space-y-2.5">
      <TagInput
        id={id}
        invalid={invalid}
        describedBy={describedBy}
        ariaLabel={id ? undefined : 'Search or add a skill'}
        value={value.map((s) => s.name)}
        max={max}
        suggestions={suggestions}
        placeholder="Search skills, e.g. Python, React, SQL"
        onChange={(names) => {
          const byName = new Map(value.map((s) => [s.name, s]));
          onChange(names.map((n) => byName.get(n) ?? { name: n, level: 'BEGINNER' }));
        }}
      />
      {value.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line">
          {value.map((s) => (
            <li key={s.name} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
              <span className="text-sm font-bold text-ink">{s.name}</span>
              <div role="radiogroup" aria-label={`${s.name} proficiency`} className="flex w-full gap-1 rounded-lg bg-sunken p-0.5 sm:w-auto">
                {SKILL_LEVELS.map((lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    role="radio"
                    aria-checked={s.level === lvl}
                    tabIndex={radioTabIndex(SKILL_LEVELS, s.level, lvl)}
                    onClick={() => onChange(value.map((x) => (x.name === s.name ? { ...x, level: lvl } : x)))}
                    onKeyDown={(e) => radioGroupKeyDown(e, SKILL_LEVELS, s.level, (next) => onChange(value.map((x) => (x.name === s.name ? { ...x, level: next } : x))))}
                    className={cn(
                      'min-h-9 flex-1 rounded-md px-1.5 pt-1.5 pb-1 text-[11px] font-bold whitespace-nowrap transition-colors sm:min-h-0 sm:flex-none sm:px-2.5 sm:text-xs',
                      s.level === lvl ? 'bg-ink text-white' : 'text-muted hover:text-ink',
                    )}
                  >
                    {labelOf(lvl)}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ChipSelect<T extends string>({
  options,
  value,
  onChange,
  max,
  label,
}: {
  options: readonly T[];
  value: T[];
  onChange: (next: T[]) => void;
  max?: number;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = value.includes(o);
        const disabled = !on && max !== undefined && value.length >= max;
        return (
          <button
            key={o}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(on ? value.filter((v) => v !== o) : [...value, o])}
            className={cn(
              'rounded-full border-[1.5px] px-3 pt-2 pb-1.5 text-[13px] font-bold transition-colors disabled:opacity-40',
              on ? 'border-ink bg-ink text-white' : 'border-line-strong bg-surface text-ink-2 hover:border-ink',
            )}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}
