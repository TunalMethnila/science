import { ClubEvent } from '../types/club';

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

function parseIsoDateParts(iso: string): { y: number; m: number; d: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

/**
 * Formats YYYY-MM-DD as "Dec 18, 2026" without timezone drift.
 */
export function formatDisplayDate(rawDate: string): string {
  const parts = parseIsoDateParts(rawDate);
  if (!parts) return rawDate;
  return `${MONTHS[parts.m - 1]} ${parts.d}, ${parts.y}`;
}

/**
 * Returns a concise countdown cue for upcoming dates (e.g. "Today", "Tomorrow", "In 6 days").
 */
export function getRelativeEventHint(rawDate: string): string | null {
  const parts = parseIsoDateParts(rawDate);
  if (!parts) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const eventUtc = Date.UTC(parts.y, parts.m - 1, parts.d);
  const diffDays = Math.round((eventUtc - todayUtc) / 86_400_000);
  if (diffDays < 0) return null;
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays <= 60) return `In ${diffDays} days`;
  return null;
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

/**
 * Downloads a standards-compliant all-day .ics calendar invite for a club event.
 */
export function downloadEventIcs(event: ClubEvent): boolean {
  const parts = parseIsoDateParts(event.date);
  if (!parts) return false;
  const pad = (n: number) => String(n).padStart(2, '0');
  const startStr = `${parts.y}${pad(parts.m)}${pad(parts.d)}`;
  const nextDay = new Date(Date.UTC(parts.y, parts.m - 1, parts.d + 1));
  const endStr = `${nextDay.getUTCFullYear()}${pad(nextDay.getUTCMonth() + 1)}${pad(nextDay.getUTCDate())}`;
  const stamp = new Date()
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}Z$/, 'Z');

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Sivali Junior Science Club//Portal//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${event.id}@sivali-junior-science-club`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${startStr}`,
    `DTEND;VALUE=DATE:${endStr}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
    ...(event.place ? [`LOCATION:${escapeIcsText(event.place)}`] : []),
    ...(event.description
      ? [`DESCRIPTION:${escapeIcsText(event.description)}`]
      : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  const slug = event.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);

  const blob = new Blob([lines.join('\r\n')], {
    type: 'text/calendar;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${slug || 'club-event'}-${event.date}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

/**
 * Copies text to the clipboard with a safe fallback for restricted iframe contexts.
 */
export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.className = 'fixed -left-[9999px] top-0 opacity-0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/**
 * Escapes a CSV cell and neutralizes leading spreadsheet formula characters.
 */
export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? '');
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${neutralized.replace(/"/g, '""')}"`;
}
