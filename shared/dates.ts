// All date maths runs on 'YYYY-MM-DD' strings in UTC, so the browser's and the
// server's timezones cannot disagree.
import type { Lang } from './types.js';

const DAY_MS = 86400000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

function utc(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

export function isIsoDay(s: string): boolean {
  if (!ISO.test(s)) return false;
  const t = utc(s);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === s;
}

export function addDays(iso: string, n: number): string {
  return new Date(utc(iso) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `b` to `a` (positive when `a` is later). */
export function diffDays(a: string, b: string): number {
  return Math.round((utc(a) - utc(b)) / DAY_MS);
}

/** 0 = Sunday. */
export function weekdayOf(iso: string): number {
  return new Date(utc(iso)).getUTCDay();
}

export function weekdayKey(iso: string): (typeof WEEKDAYS)[number] {
  return WEEKDAYS[weekdayOf(iso)];
}

/** 'today' | 'tomorrow' | 'day_after' | 'mon'..'sun' (next such day, never today) | 'YYYY-MM-DD' -> 'YYYY-MM-DD', or null. */
export function resolveDay(day: string, today: string): string | null {
  if (typeof day !== 'string' || !isIsoDay(today)) return null;
  if (isIsoDay(day.trim())) return day.trim();
  const d = day.trim().toLowerCase().replace(/[\s-]+/g, '_');
  if (d === 'today') return today;
  if (d === 'tomorrow') return addDays(today, 1);
  if (d === 'day_after' || d === 'day_after_tomorrow' || d === 'dayafter') return addDays(today, 2);
  if (!/^[a-z]+$/.test(d)) return null;
  const i = WEEKDAYS.indexOf(d.slice(0, 3) as (typeof WEEKDAYS)[number]);
  if (i < 0) return null;
  const ahead = (i - weekdayOf(today) + 7) % 7 || 7;
  return addDays(today, ahead);
}

const locale = (lang: Lang) => `${lang}-IN-u-nu-latn`;

const TODAY: Record<Lang, string> = { hi: 'आज', en: 'Today', mr: 'आज', gu: 'આજે', pa: 'ਅੱਜ', ta: 'இன்று', te: 'ఈ రోజు' };
const TOMORROW: Record<Lang, string> = { hi: 'कल', en: 'Tomorrow', mr: 'उद्या', gu: 'આવતી કાલે', pa: 'ਭਲਕੇ', ta: 'நாளை', te: 'రేపు' };

/** "शनिवार, 5 दिसंबर" in the given language; "आज" / "कल" style words when `today` is passed and applies. */
export function formatDay(iso: string, lang: Lang, today?: string): string {
  if (!isIsoDay(iso)) return iso;
  if (today && iso === today) return TODAY[lang] ?? TODAY.en;
  if (today && isIsoDay(today) && iso === addDays(today, 1)) return TOMORROW[lang] ?? TOMORROW.en;
  try {
    return new Intl.DateTimeFormat(locale(lang), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(
      new Date(utc(iso)),
    );
  } catch {
    return iso;
  }
}

/** "दिसंबर 2026". Accepts 'YYYY-MM' or 'YYYY-MM-DD'. */
export function formatMonth(iso: string, lang: Lang): string {
  const full = /^\d{4}-\d{2}$/.test(iso) ? `${iso}-01` : iso;
  if (!isIsoDay(full)) return iso;
  try {
    return new Intl.DateTimeFormat(locale(lang), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(utc(full)));
  } catch {
    return iso;
  }
}

/** "14:00" -> "दोपहर 2:00" style, per language. */
export function formatTime(hhmm: string, lang: Lang): string {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm ?? '');
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return hhmm;
  const d = new Date(Date.UTC(2026, 0, 1, Number(m[1]), Number(m[2])));
  try {
    const opts: Intl.DateTimeFormatOptions =
      lang === 'en'
        ? { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' }
        : { hour: 'numeric', minute: '2-digit', dayPeriod: 'short', timeZone: 'UTC' };
    return new Intl.DateTimeFormat(locale(lang), opts).format(d);
  } catch {
    return hhmm;
  }
}
