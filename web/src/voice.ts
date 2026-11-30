// Speech in, speech out, and which language her words are in.
import type { Lang } from '../../shared/types.js';

const BCP: Record<Lang, string> = {
  hi: 'hi-IN',
  en: 'en-IN',
  mr: 'mr-IN',
  gu: 'gu-IN',
  pa: 'pa-IN',
  ta: 'ta-IN',
  te: 'te-IN',
};

type Script = 'deva' | 'gu' | 'pa' | 'ta' | 'te' | 'latin';

/** The script most of the letters are in, or null when there are no letters. */
export function scriptOf(text: string): Script | null {
  const count: Record<Script, number> = { deva: 0, gu: 0, pa: 0, ta: 0, te: 0, latin: 0 };
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    if (c >= 0x0900 && c <= 0x097f) count.deva++;
    else if (c >= 0x0a00 && c <= 0x0a7f) count.pa++;
    else if (c >= 0x0a80 && c <= 0x0aff) count.gu++;
    else if (c >= 0x0b80 && c <= 0x0bff) count.ta++;
    else if (c >= 0x0c00 && c <= 0x0c7f) count.te++;
    else if ((c >= 0x41 && c <= 0x5a) || (c >= 0x61 && c <= 0x7a)) count.latin++;
  }
  let best: Script | null = null;
  for (const key of Object.keys(count) as Script[]) {
    if (count[key] > 0 && (best === null || count[key] > count[best])) best = key;
  }
  return best;
}

/** Language follows her: a new script switches; Devanagari keeps Marathi if chosen; Latin keeps the current choice. */
export function followLang(text: string, current: Lang): Lang {
  const script = scriptOf(text);
  if (script === null || script === 'latin') return current;
  if (script === 'deva') return current === 'mr' ? 'mr' : 'hi';
  return script;
}

/** The language to read a reply in. A reply in Latin letters is read by an English voice. */
export function replyLang(text: string, current: Lang): Lang {
  return scriptOf(text) === 'latin' ? 'en' : followLang(text, current);
}

// ---- listening (Web Speech API) ----

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

function recognitionCtor(): (new () => Recognition) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as Record<string, unknown>;
  return ((w.SpeechRecognition ?? w.webkitSpeechRecognition) as new () => Recognition) ?? null;
}

export const canListen = (): boolean => recognitionCtor() !== null;

export type ListenError = 'denied' | 'nospeech' | 'failed';
export type Listener = {
  /** Finish now and deliver what was heard. */
  stop(): void;
  /** Stop without delivering anything. */
  cancel(): void;
};

/** Starts listening. Stops by itself on silence. Exactly one of onDone / onError fires unless cancelled. */
export function listen(
  lang: Lang,
  on: { onText(text: string): void; onDone(text: string): void; onError(error: ListenError): void },
): Listener | null {
  const Ctor = recognitionCtor();
  if (!Ctor) return null;
  let rec: Recognition;
  try {
    rec = new Ctor();
  } catch {
    return null;
  }
  rec.lang = BCP[lang];
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;

  let heard = '';
  let error: ListenError | null = null;
  let cancelled = false;
  let ended = false;

  rec.onresult = (e) => {
    let text = '';
    for (let i = 0; i < e.results.length; i++) text += e.results[i][0]?.transcript ?? '';
    heard = text.trim();
    if (!cancelled) on.onText(heard);
  };
  rec.onerror = (e) => {
    if (e.error === 'aborted') return;
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') error = 'denied';
    else if (e.error === 'no-speech') error = 'nospeech';
    else error = 'failed';
  };
  rec.onend = () => {
    if (ended) return;
    ended = true;
    if (cancelled) return;
    if (heard) on.onDone(heard);
    else on.onError(error ?? 'nospeech');
  };

  try {
    rec.start();
  } catch {
    return null;
  }
  return {
    stop() {
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
    },
    cancel() {
      cancelled = true;
      try {
        rec.abort();
      } catch {
        /* already stopped */
      }
    },
  };
}

// ---- reading aloud ----

const synth = (): SpeechSynthesis | null =>
  typeof window !== 'undefined' && 'speechSynthesis' in window ? window.speechSynthesis : null;

// Voices load late in Chrome; asking early makes them ready by the first reply.
try {
  synth()?.getVoices();
  synth()?.addEventListener?.('voiceschanged', () => synth()?.getVoices());
} catch {
  /* no speech synthesis */
}

function voiceFor(lang: Lang): SpeechSynthesisVoice | null {
  const voices = synth()?.getVoices() ?? [];
  const norm = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace('_', '-');
  return (
    voices.find((v) => norm(v) === BCP[lang].toLowerCase()) ??
    voices.find((v) => norm(v).startsWith(lang)) ??
    null
  );
}

/** Reads `text` aloud. Stays silent, and returns false, when the device has no voice for the language. */
export function speak(text: string, lang: Lang, on?: { onStart?(): void; onEnd?(): void }): boolean {
  const s = synth();
  if (!s || !text.trim()) return false;
  const voice = voiceFor(lang);
  if (!voice) return false;
  try {
    s.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.95;
    u.onstart = () => on?.onStart?.();
    u.onend = () => on?.onEnd?.();
    u.onerror = () => on?.onEnd?.();
    s.speak(u);
    return true;
  } catch {
    return false;
  }
}

/** Stops reading at once. */
export function hush(): void {
  try {
    const s = synth();
    if (s && (s.speaking || s.pending)) s.cancel();
  } catch {
    /* nothing to stop */
  }
}
