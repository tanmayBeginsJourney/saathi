// One small store for the whole app: her shop, the thread, and what the app is doing right now.
import { useSyncExternalStore } from 'react';
import { EMPTY_STATE, LANGS } from '../../shared/types.js';
import type { Card, Chip, Lang, State, ToolName, TurnRequest } from '../../shared/types.js';
import { seedShop } from '../../shared/seed.js';
import { STRINGS } from '../../shared/strings.js';
import { getHealth, postTurn } from './api';
import { followLang, hush, replyLang, speak } from './voice';

export type Via = TurnRequest['via'];
export type Part = { key: number; card: Card; tool: ToolName };
export type Turn = {
  id: number;
  me?: { text: string; via: Via };
  doing: ToolName | 'wait' | null; // null once the turn is over
  parts: Part[];
  say?: string;
  failed?: boolean;
  help?: boolean; // the "what Saathi can do" slip
  undone?: boolean;
};
export type NoteKey = 'micDenied' | 'noSpeech' | 'micFailed' | 'turn' | 'posterSaved';

export type Store = {
  data: State;
  undoState?: State;
  undoTurn?: number; // the turn whose newest slip carries "वापस लें"
  lang: Lang;
  speaker: boolean;
  turns: Turn[];
  chips: Chip[];
  retry?: { turn: number; text: string; via: Via };
  busy: boolean;
  speaking: boolean;
  brain: 'claude' | 'demo' | null;
  online: boolean;
  flash: string[]; // keys of book rows that just changed: o:<order id>, i:<item id>, c:<customer>
  today: string;
  note: NoteKey | null;
};

const STATE_KEY = 'saathi_state';
const LANG_KEY = 'saathi_lang';
const SPEAKER_KEY = 'saathi_speaker';

const pad = (n: number) => String(n).padStart(2, '0');
export const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const localTime = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage full or blocked: the session still works */
  }
}

function loadState(): State {
  try {
    const v = JSON.parse(read(STATE_KEY) ?? 'null') as Partial<State> | null;
    if (v && Array.isArray(v.items) && Array.isArray(v.orders) && Array.isArray(v.ledger)) {
      return { ...EMPTY_STATE, ...v, profile: v.profile ?? null };
    }
  } catch {
    /* unreadable: start clean */
  }
  return EMPTY_STATE;
}

function loadLang(): Lang {
  const saved = read(LANG_KEY) as Lang | null;
  return saved && LANGS.includes(saved) ? saved : 'hi';
}

let S: Store = {
  data: loadState(),
  lang: loadLang(),
  speaker: read(SPEAKER_KEY) !== 'off',
  turns: [],
  chips: [],
  busy: false,
  speaking: false,
  brain: null,
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  flash: [],
  today: localDay(),
  note: null,
};

const listeners = new Set<() => void>();
function set(patch: Partial<Store>): void {
  S = { ...S, ...patch };
  listeners.forEach((fn) => fn());
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export const getState = (): Store => S;
export const useStore = (): Store => useSyncExternalStore(subscribe, getState);

let seq = 0;
let history: TurnRequest['history'] = [];
let lastChipKey = '';

// ---- small setters ----

export function setLang(lang: Lang): void {
  if (lang === S.lang) return;
  write(LANG_KEY, lang);
  set({ lang });
}

export function setSpeaker(on: boolean): void {
  if (!on) hush();
  write(SPEAKER_KEY, on ? 'on' : 'off');
  set({ speaker: on });
}

let noteTimer = 0;
export function setNote(note: NoteKey | null): void {
  clearTimeout(noteTimer);
  if (note) noteTimer = window.setTimeout(() => set({ note: null }), 9000);
  if (note !== S.note) set({ note });
}

function saveData(data: State): void {
  write(STATE_KEY, JSON.stringify(data));
}

export const customerKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();

function changedRows(prev: State, next: State): string[] {
  const keys = new Set<string>();
  const orders = new Map(prev.orders.map((o) => [o.id, JSON.stringify(o)]));
  for (const o of next.orders) {
    if (orders.get(o.id) !== JSON.stringify(o)) {
      keys.add(`o:${o.id}`);
      keys.add(`c:${customerKey(o.customer)}`);
    }
  }
  const items = new Map(prev.items.map((i) => [i.id, JSON.stringify(i)]));
  for (const i of next.items) if (items.get(i.id) !== JSON.stringify(i)) keys.add(`i:${i.id}`);
  return [...keys];
}

let flashTimer = 0;
function flash(prev: State, next: State): void {
  const keys = changedRows(prev, next);
  if (!keys.length) return;
  clearTimeout(flashTimer);
  set({ flash: keys });
  flashTimer = window.setTimeout(() => set({ flash: [] }), 700);
}

// ---- the shop ----

function resetThread(data: State): void {
  hush();
  history = [];
  saveData(data);
  set({ data, undoState: undefined, undoTurn: undefined, turns: [], chips: [], retry: undefined, note: null, today: localDay() });
}

/** Loads a demo shop in the browser. False when it could not be built. */
export function loadShop(which: 'sunita' | 'rita'): boolean {
  if (S.busy) return false;
  try {
    resetThread(seedShop(which, localDay()));
    return true;
  } catch {
    setNote('turn');
    return false;
  }
}

export function clearAll(): void {
  if (S.busy) return;
  resetThread(EMPTY_STATE);
}

export function setUpi(value: string): void {
  if (!S.data.profile) return;
  const upi = value.replace(/\s/g, '');
  const data: State = { ...S.data, profile: { ...S.data.profile, upi: upi || undefined } };
  saveData(data);
  set({ data });
}

/** Restores the state from before the last turn that wrote. No server call. */
export function undoLast(): void {
  const back = S.undoState;
  if (!back || S.busy) return;
  hush();
  const prev = S.data;
  const s = STRINGS[S.lang];
  history.push({ role: 'user', text: s.undo }, { role: 'assistant', text: s.undone });
  saveData(back);
  set({
    data: back,
    undoState: undefined,
    undoTurn: undefined,
    chips: [],
    retry: undefined,
    turns: S.turns.map((t) => (t.id === S.undoTurn ? { ...t, undone: true } : t)),
  });
  flash(prev, back);
}

/** Adds the "what Saathi can do" slip to the thread. */
export function showHelp(): void {
  set({ turns: [...S.turns.filter((t) => !t.help), { id: ++seq, help: true, doing: null, parts: [] }] });
}

export function refreshToday(): void {
  const today = localDay();
  if (today !== S.today) set({ today });
}

// ---- the server ----

/** Asks the server which brain is answering, and whether it can be reached at all when the browser says offline. */
export async function refreshHealth(): Promise<void> {
  const health = await getHealth();
  set({ brain: health?.brain ?? S.brain, online: navigator.onLine || health !== null });
}

/** Sends her words and applies each event as it arrives. False when nothing was sent. */
export async function send(raw: string, via: Via, replaceTurn?: number): Promise<boolean> {
  const text = raw.trim();
  if (!text || S.busy || !S.online) return false;
  hush();
  const lang = followLang(text, S.lang);
  setLang(lang);

  const id = ++seq;
  const today = localDay();
  const req: TurnRequest = {
    text,
    via,
    history: history.slice(-12),
    state: S.data,
    undoState: S.undoState,
    lang,
    today,
    now: localTime(),
  };
  set({
    turns: [...S.turns.filter((t) => t.id !== replaceTurn), { id, me: { text, via }, doing: 'wait', parts: [] }],
    chips: [],
    retry: undefined,
    busy: true,
    note: null,
    today,
  });

  const patch = (p: Partial<Turn>) => set({ turns: S.turns.map((t) => (t.id === id ? { ...t, ...p } : t)) });
  const parts: Part[] = [];
  let said = '';
  let failed = false;
  let wrote = false;

  try {
    await postTurn(req, (ev) => {
      switch (ev.type) {
        case 'doing':
          patch({ doing: ev.tool });
          break;
        case 'card':
          parts.push({ key: ++seq, card: ev.card, tool: ev.tool });
          patch({ parts: [...parts] });
          break;
        case 'say':
          said = ev.text;
          patch({ say: ev.text });
          if (S.speaker) {
            speak(ev.text, replyLang(ev.text, lang), {
              onStart: () => set({ speaking: true }),
              onEnd: () => set({ speaking: false }),
            });
          }
          break;
        case 'chips':
        {
          // The same chip row two turns running reads as noise, so the repeat is dropped.
          const next = Array.isArray(ev.chips) ? ev.chips.filter((c) => c && c.label).slice(0, 4) : [];
          const key = next.map((c) => c.label).join('|');
          set({ chips: key && key === lastChipKey ? [] : next });
          lastChipKey = key;
          break;
        }
        case 'state': {
          const prev = S.data;
          saveData(ev.state);
          if (ev.wrote) {
            wrote = true;
            set({ data: ev.state, undoState: prev, undoTurn: id });
          } else if (parts.some((p) => p.tool === 'undo')) {
            // The server took the last change back; there is nothing left to undo here.
            set({ data: ev.state, undoState: undefined, undoTurn: undefined });
          } else {
            set({ data: ev.state });
          }
          flash(prev, ev.state);
          break;
        }
        case 'error':
          failed = true;
          break;
      }
    });
  } catch {
    failed = true;
  }

  if (!failed && !said && parts.length === 0) failed = true;
  if (!failed || said || parts.length > 0) {
    history.push({ role: 'user', text });
    if (said) history.push({ role: 'assistant', text: said });
  }
  patch({ doing: null, failed: failed || undefined });
  set({
    busy: false,
    // Resending a turn that already wrote would write twice, so no retry chip then.
    retry: failed && !wrote ? { turn: id, text, via } : undefined,
    chips: failed ? [] : S.chips,
  });
  if (failed) void refreshHealth();
  return true;
}

/** Sends the failed text again in place of the failed turn. */
export function retryLast(): void {
  const r = S.retry;
  if (r) void send(r.text, r.via, r.turn);
}

// ---- wiring ----

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void refreshHealth());
  window.addEventListener('offline', () => void refreshHealth());
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshToday();
  });
  void refreshHealth();
}
