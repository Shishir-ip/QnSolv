const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

export function formatDate(ms: number | null | undefined, opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', year: 'numeric' }): string {
  if (!ms) return '—';
  return new Intl.DateTimeFormat('en', opts).format(new Date(ms));
}

export function formatDateTime(ms: number | null | undefined): string {
  return formatDate(ms, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function formatTime(ms: number | null | undefined): string {
  return formatDate(ms, { hour: 'numeric', minute: '2-digit' });
}

/** "3 min ago", "in 2 hours", "yesterday" */
export function formatRelative(ms: number | null | undefined, now = Date.now()): string {
  if (!ms) return '—';
  const diff = ms - now;
  const abs = Math.abs(diff);
  const minute = 60_000;
  const hour = 3_600_000;
  const day = 86_400_000;
  let value: number;
  let unit: Intl.RelativeTimeFormatUnit;
  if (abs < minute) {
    return diff < 0 ? 'just now' : 'in a moment';
  } else if (abs < hour) {
    value = Math.round(diff / minute);
    unit = 'minute';
  } else if (abs < day) {
    value = Math.round(diff / hour);
    unit = 'hour';
  } else if (abs < 30 * day) {
    value = Math.round(diff / day);
    unit = 'day';
  } else if (abs < 365 * day) {
    value = Math.round(diff / (30 * day));
    unit = 'month';
  } else {
    value = Math.round(diff / (365 * day));
    unit = 'year';
  }
  return rtf.format(value, unit);
}

/** Compact range such as "12 Mar – 14 Mar, 2026". */
export function formatDateRange(start: number | null, end: number | null): string {
  if (!start && !end) return 'Any time';
  if (start && !end) return `From ${formatDate(start)}`;
  if (!start && end) return `Until ${formatDate(end)}`;
  return `${formatDate(start, { month: 'short', day: 'numeric' })} – ${formatDate(end)}`;
}

/** "1h 20m" for durations shown in lists. */
export function formatDuration(totalSec: number | null | undefined): string {
  if (totalSec === null || totalSec === undefined) return 'No time limit';
  const sec = Math.max(0, Math.round(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return s ? `${h}h ${m}m ${s}s` : `${h}h ${m}m`;
  if (m > 0) return s ? `${m}m ${s}s` : `${m}m`;
  return `${s}s`;
}

/** "12:05" or "1:02:03" for ticking clocks. */
export function formatClock(totalSec: number): string {
  const sec = Math.max(0, Math.ceil(totalSec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatMarks(n: number | null | undefined): string {
  if (n === null || n === undefined) return '—';
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0$/, '');
}

export function formatPercent(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '—';
  return `${Number.isInteger(n) ? n : n.toFixed(1)}%`;
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('en', { notation: n >= 10000 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n);
}

export function pluralize(n: number, singular: string, plural = `${singular}s`): string {
  return `${formatNumber(n)} ${n === 1 ? singular : plural}`;
}

/** "1st", "2nd", "3rd", "4th" … for ranks. */
export function ordinal(n: number): string {
  const abs = Math.abs(Math.round(n));
  const lastTwo = abs % 100;
  const suffix = lastTwo >= 11 && lastTwo <= 13 ? 'th' : abs % 10 === 1 ? 'st' : abs % 10 === 2 ? 'nd' : abs % 10 === 3 ? 'rd' : 'th';
  return `${n}${suffix}`;
}

export function initialsOf(name: string | null | undefined): string {
  if (!name) return '?';
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? '')
    .join('');
}

/** `datetime-local` inputs want "YYYY-MM-DDTHH:mm" in local time. */
export function toLocalInputValue(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInputValue(value: string): number | null {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}
