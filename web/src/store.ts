// One small store for the whole app: her shop, what Saathi last said, the card on screen, and what the app is doing.
import { useSyncExternalStore } from 'react';
import { EMPTY_STATE, LANGS } from '../../shared/types.js';
import type { Card, CardOf, Chip, Lang, Photo, PosterImageRequest, State, ToolName, TurnRequest } from '../../shared/types.js';
import { seedShop } from '../../shared/seed.js';
import { fallbackLine } from '../../shared/lines.js';
import { STRINGS } from '../../shared/strings.js';
import { getHealth, postTurn } from './api';
import { followLang, hush, replyLang, setEars, speak } from './voice';

export type Via = TurnRequest['via'];
/** What the content card can show: a card from the server, or the list of what Saathi can do. */
export type Show = Card | { kind: 'help' };
export type View = { key: number; show: Show };
export type Made = { key: number; card: CardOf<'poster'>; day: string; sent?: boolean };
export type Line = { text: string; error?: boolean };
export type NoteKey = 'micDenied' | 'noSpeech' | 'micFailed' | 'turn' | 'posterSaved' | 'nothingToSend';
export type Theme = 'light' | 'dark';
/** A picture she attached and has not yet spoken about. */
export type Pending = { blob: Blob; photo: Photo };
/** A poster photo from the image model: being made, made, or not available. */
export type Art = Blob | 'wait' | 'none';

export type Store = {
  data: State;
  undoState?: State;
  undoKey?: number; // key of the card that carries "वापस लें"; 0 when the turn that wrote showed no card
  lang: Lang;
  speaker: boolean;
  theme: Theme;
  line: Line | null; // Saathi's line; null shows the greeting
  me: string | null; // her last words
  view: View | null;
  share: Card | null; // the newest card that can go to WhatsApp
  made: Made[]; // posters made this session
  photo: Blob | null; // her latest product photo, kept for posters
  photoId: number; // changes with every new photo
  pending: Pending | null; // goes out with her next turn
  art: Record<string, Art>; // poster photos by item and photo, for this session
  seen: Record<string, string>; // the day each order and item first appeared
  chips: Chip[];
  retry?: { text: string; via: Via };
  busy: boolean;
  doing: ToolName | 'wait' | null;
  speaking: boolean;
  brain: 'claude' | 'demo' | null;
  online: boolean;
  today: string;
  note: NoteKey | null;
};

const STATE_KEY = 'saathi_state';
const LANG_KEY = 'saathi_lang';
const SPEAKER_KEY = 'saathi_speaker';
const THEME_KEY = 'saathi_theme';
const SEEN_KEY = 'saathi_seen';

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

function loadSeen(): Record<string, string> {
  try {
    const v = JSON.parse(read(SEEN_KEY) ?? '{}') as Record<string, string>;
    return v && typeof v === 'object' ? v : {};
  } catch {
    return {};
  }
}

/** Orders and items carry no "made on" date, so the day each first appears here is kept beside the state. */
function stamp(data: State, seen: Record<string, string>, today: string): Record<string, string> {
  const next: Record<string, string> = {};
  for (const o of data.orders) next[`o:${o.id}`] = seen[`o:${o.id}`] ?? today;
  for (const i of data.items) next[`i:${i.id}`] = seen[`i:${i.id}`] ?? today;
  return next;
}

function applyTheme(theme: Theme): void {
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = theme;
}

const firstData = loadState();
const firstTheme: Theme = read(THEME_KEY) === 'dark' ? 'dark' : 'light';
applyTheme(firstTheme);

let S: Store = {
  data: firstData,
  lang: loadLang(),
  speaker: read(SPEAKER_KEY) !== 'off',
  theme: firstTheme,
  line: null,
  me: null,
  view: null,
  share: null,
  made: [],
  photo: null,
  photoId: 0,
  pending: null,
  art: {},
  seen: stamp(firstData, loadSeen(), localDay()),
  chips: [],
  busy: false,
  doing: null,
  speaking: false,
  brain: null,
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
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
  // An untouched demo shop follows the language, so its names and items are never left in the old script.
  const today = localDay();
  const same = (a: State, b: State) => JSON.stringify(a) === JSON.stringify(b);
  const which = (['sunita', 'rita'] as const).find((w) => {
    try { return same(S.data, seedShop(w, today, S.lang)); } catch { return false; }
  });
  if (which) {
    const data = seedShop(which, today, lang);
    const seen = saveData(data);
    set({ lang, data, seen, view: null, line: null, me: null, chips: [] });
    return;
  }
  set({ lang });
}

/** Stops Saathi's voice at once. */
export function quiet(): void {
  hush();
  if (S.speaking) set({ speaking: false });
}

export function setSpeaker(on: boolean): void {
  if (!on) quiet();
  write(SPEAKER_KEY, on ? 'on' : 'off');
  set({ speaker: on });
}

export function setTheme(theme: Theme): void {
  write(THEME_KEY, theme);
  applyTheme(theme);
  set({ theme });
}

let noteTimer = 0;
export function setNote(note: NoteKey | null): void {
  clearTimeout(noteTimer);
  if (note) noteTimer = window.setTimeout(() => set({ note: null }), 9000);
  if (note !== S.note) set({ note });
}

function saveData(data: State): Record<string, string> {
  write(STATE_KEY, JSON.stringify(data));
  const seen = stamp(data, S.seen, localDay());
  write(SEEN_KEY, JSON.stringify(seen));
  return seen;
}

const SHAREABLE: Card['kind'][] = ['poster', 'order', 'payment', 'catalog', 'message'];
const canShare = (card: Show): card is Card => SHAREABLE.includes(card.kind as Card['kind']);

// ---- the shop ----

function resetThread(data: State): void {
  quiet();
  history = [];
  lastChipKey = '';
  S = { ...S, seen: {} };
  const seen = saveData(data);
  set({
    data,
    seen,
    undoState: undefined,
    undoKey: undefined,
    line: null,
    me: null,
    view: null,
    share: null,
    made: [],
    photo: null,
    pending: null,
    art: {},
    chips: [],
    retry: undefined,
    doing: null,
    note: null,
    today: localDay(),
  });
}

/** Loads a demo shop in the browser. False when it could not be built. */
export function loadShop(which: 'sunita' | 'rita'): boolean {
  if (S.busy) return false;
  try {
    // The third argument (the language of the seed data) is optional on the shared side.
    const seed = seedShop as (which: 'sunita' | 'rita', today: string, lang?: Lang) => State;
    resetThread(seed(which, localDay(), S.lang));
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
  const seen = saveData(data);
  set({ data, seen });
}

/** Restores the state from before the last turn that wrote. No server call. */
export function undoLast(): void {
  const back = S.undoState;
  if (!back || S.busy) return;
  quiet();
  const s = STRINGS[S.lang];
  history.push({ role: 'user', text: s.undo }, { role: 'assistant', text: s.undone });
  const seen = saveData(back);
  set({
    data: back,
    seen,
    undoState: undefined,
    undoKey: undefined,
    chips: [],
    retry: undefined,
    view: null,
    share: null,
    me: null,
    line: { text: s.undone },
  });
}

/** Puts a card on screen without a turn: from the history panel, or after she picks a photo. */
export function openCard(show: Show): void {
  if (S.busy) return;
  quiet();
  let text = '';
  if (show.kind === 'help') text = STRINGS[S.lang].whatCan;
  else {
    try {
      text = fallbackLine(show, S.lang, { today: S.today });
    } catch {
      text = '';
    }
  }
  set({
    view: { key: ++seq, show },
    line: text ? { text } : null,
    me: null,
    chips: [],
    retry: undefined,
    note: null,
    share: canShare(show) ? show : S.share,
  });
}

/** Back to the greeting. */
export function goHome(): void {
  if (S.busy) return;
  quiet();
  set({ view: null, line: null, me: null, chips: [], retry: undefined, note: null });
}

/** Holds a picture for her next turn and remembers it as the latest product photo. */
export function attach(pending: Pending): void {
  quiet();
  set({ pending, photo: pending.blob, photoId: S.photoId + 1, note: null });
}

/** Takes the pending picture away again. */
export function detach(): void {
  if (S.pending) set({ pending: null, photo: null, photoId: S.photoId + 1 });
}

export const artKey = (card: CardOf<'poster'>, photoId: number) => `${card.title}|${photoId}`;

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(new Error('unreadable'));
    r.readAsDataURL(blob);
  });
}

/** Asks the image model for the poster's photo, once per item and photo. Never throws; the poster stays as it is on failure. */
export function wantArt(card: CardOf<'poster'>): void {
  if (card.variant !== 'product') return;
  const key = artKey(card, S.photoId);
  if (S.art[key]) return;
  set({ art: { ...S.art, [key]: 'wait' } });
  const settle = (value: Art) => set({ art: { ...S.art, [key]: value } });
  // A failed call is not remembered, so opening the poster again tries once more.
  const forget = () => {
    const { [key]: _gone, ...rest } = S.art;
    set({ art: rest });
  };
  void (async () => {
    try {
      const mine = S.photo;
      const req: PosterImageRequest = { item: card.title, work: S.data.profile?.work };
      if (mine) req.photo = { mime: 'image/jpeg', data: await toBase64(mine) };
      const res = await fetch('/api/poster-image', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(req),
        signal: AbortSignal.timeout(60000),
      });
      if (res.status === 204) return settle('none'); // no image key on this server
      if (res.status !== 200) return forget();
      const body = (await res.json()) as { mime?: string; data?: string };
      if (!body.data) return settle('none');
      const made = await (await fetch(`data:${body.mime || 'image/png'};base64,${body.data}`)).blob();
      settle(made.size > 0 ? made : 'none');
    } catch {
      forget();
    }
  })();
}

export function markSent(card: Card): void {
  if (card.kind !== 'poster') return;
  set({ made: S.made.map((m) => (m.card === card ? { ...m, sent: true } : m)) });
}

export function refreshToday(): void {
  const today = localDay();
  if (today !== S.today) set({ today });
}

// ---- the server ----

/** Asks the server which brain is answering, and whether it can be reached at all when the browser says offline. */
export async function refreshHealth(): Promise<void> {
  const health = await getHealth();
  if (health) setEars(!!health.ears);
  set({ brain: health?.brain ?? S.brain, online: navigator.onLine || health !== null });
}

/** Sends her words and applies each event as it arrives. False when nothing was sent. */
export async function send(raw: string, via: Via): Promise<boolean> {
  const text = raw.trim();
  if (!text || S.busy || !S.online) return false;
  quiet();
  const lang = followLang(text, S.lang);
  setLang(lang);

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
  // A picture she attached goes with these words, once.
  if (S.pending) req.photo = S.pending.photo;
  set({
    me: text,
    pending: null,
    line: null,
    view: null,
    undoKey: undefined,
    chips: [],
    retry: undefined,
    busy: true,
    doing: 'wait',
    note: null,
    today,
  });

  const tools: ToolName[] = [];
  let cards = 0;
  let said = '';
  let failed = false;
  let wrote = false;

  try {
    await postTurn(req, (ev) => {
      switch (ev.type) {
        case 'doing':
          set({ doing: ev.tool });
          break;
        case 'card': {
          // The newest card takes the screen. Posters are also kept for the history panel.
          // Setting up the shop has nothing to show yet; an empty today card would only be noise.
          if (ev.tool === 'save_profile' && ev.card.kind === 'today' && !ev.card.due.length && !ev.card.upcoming.length) break;
          cards++;
          tools.push(ev.tool);
          const key = ++seq;
          const card = ev.card;
          set({
            view: { key, show: card },
            share: canShare(card) ? card : S.share,
            made: card.kind === 'poster' ? [...S.made, { key, card, day: today }] : S.made,
            undoKey: wrote ? key : S.undoKey,
          });
          break;
        }
        case 'say':
          said = ev.text;
          set({ line: { text: ev.text } });
          if (S.speaker) {
            void speak(ev.text, replyLang(ev.text, lang), {
              onStart: () => set({ speaking: true }),
              onEnd: () => set({ speaking: false }),
            });
          }
          break;
        case 'chips': {
          // The same options two turns running read as noise, so the repeat is dropped.
          const next = Array.isArray(ev.chips) ? ev.chips.filter((c) => c && c.label).slice(0, 4) : [];
          const key = next.map((c) => c.label).join('|');
          set({ chips: key && key === lastChipKey ? [] : next });
          lastChipKey = key;
          break;
        }
        case 'state': {
          const prev = S.data;
          const seen = saveData(ev.state);
          if (ev.wrote) {
            wrote = true;
            set({ data: ev.state, seen, undoState: prev, undoKey: S.view?.key ?? 0 });
          } else if (tools.includes('undo')) {
            // The server took the last change back; there is nothing left to undo here.
            set({ data: ev.state, seen, undoState: undefined, undoKey: undefined });
          } else {
            set({ data: ev.state, seen });
          }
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

  if (!failed && !said && cards === 0) failed = true;
  if (!failed || said || cards > 0) {
    history.push({ role: 'user', text });
    if (said) history.push({ role: 'assistant', text: said });
  }
  set({
    busy: false,
    doing: null,
    line: failed && !said ? null : S.line,
    note: failed && !said ? 'turn' : S.note,
    // Resending a turn that already wrote would write twice, so no retry then.
    retry: failed && !wrote ? { text, via } : undefined,
    chips: failed ? [] : S.chips,
  });
  if (failed) void refreshHealth();
  return true;
}

/** Sends the failed text again. */
export function retryLast(): void {
  const r = S.retry;
  if (r) void send(r.text, r.via);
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
