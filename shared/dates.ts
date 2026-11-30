// STUB: the server agent replaces the bodies. Keep these exported signatures.
import type { Lang } from './types.js';

/** 'today' | 'tomorrow' | 'day_after' | 'mon'..'sun' (next such day, never today) | 'YYYY-MM-DD' -> 'YYYY-MM-DD', or null. */
export function resolveDay(day: string, today: string): string | null { throw new Error('stub'); }
/** "शनिवार, 5 दिसंबर" in the given language; "आज" / "कल" style words when `today` is passed and applies. */
export function formatDay(iso: string, lang: Lang, today?: string): string { throw new Error('stub'); }
/** "दिसंबर 2026" */
export function formatMonth(iso: string, lang: Lang): string { throw new Error('stub'); }
/** "14:00" -> "दोपहर 2:00" style, per language. */
export function formatTime(hhmm: string, lang: Lang): string { throw new Error('stub'); }
