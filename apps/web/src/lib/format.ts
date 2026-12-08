import { LABELS } from '@copilot/shared';

export function cn(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(' ');
}

export function label(value: string): string {
  return (LABELS as Record<string, string>)[value] ?? value;
}

export function formatDate(iso: string, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) {
  return new Date(iso).toLocaleDateString('en-IN', opts);
}

export function formatDateTime(iso: string) {
  return new Date(iso).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function relativeTime(iso: string) {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  return formatDate(iso);
}

export function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function pct(value: number | null | undefined, digits = 0) {
  return value === null || value === undefined ? '—' : `${value.toFixed(digits)}%`;
}

export function weeks(n: number) {
  const v = Math.round(n * 10) / 10;
  return `${v} ${v === 1 ? 'week' : 'weeks'}`;
}

export function hours(n: number) {
  const v = Math.round(n * 10) / 10;
  return `${v} h`;
}

export function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name;
}
