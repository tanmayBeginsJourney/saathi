import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent, ReactNode } from 'react';
import type { Card, CardOf, Profile } from '../../shared/types.js';
import { STRINGS, UI, fill } from '../../shared/strings.js';
import { CardView, posterCaption, shareText, type Ctx } from './cards';
import { History } from './History';
import { drawPoster } from './poster';
import { imageIn, shrink, urlOf } from './photo';
import {
  artKey,
  attach,
  detach,
  getState,
  goHome,
  loadShop,
  markSent,
  quiet,
  retryLast,
  send,
  setNote,
  undoLast,
  useStore,
  wantArt,
  type Via,
} from './store';
import { canListen, cue, hasEars, listen, openMeter, type Listener, type Meter } from './voice';
import { Defs, Wave, type WaveMode } from './Wave';

const COUNT_MS = 1200; // dictation countdown before sending
const DICTATION_MIN = 12; // characters landing at once that mark dictated or pasted text
const HOLD_MS = 220; // how long the space bar is held before it becomes push-to-talk
const LOGO_HOLD_MS = 2000; // long-press on the logo opens the text box
const NO_PROFILE: Profile = { name: '', town: '', work: '', kind: 'goods' };
const FILE_NAME = 'saathi-poster.png';
const NO_WAVE: string[] = ['poster', 'ledger', 'catalog']; // tall cards take the wave's room
const ERROR_NOTES = ['micDenied', 'noSpeech', 'micFailed', 'turn'];

type Live = { kind: 'listen' | 'count'; text: string };

/** Saathi's mark: two hands gripping to form the S. The gradient follows the theme. */
function Mark() {
  return (
    <svg viewBox="14 14 72 72" width="30" height="30" aria-hidden="true">
      <defs>
        <linearGradient id="mark-grad" gradientUnits="userSpaceOnUse" x1="20" y1="20" x2="80" y2="80">
          <stop offset="0" style={{ stopColor: 'var(--grad-1)' }} />
          <stop offset="0.5" style={{ stopColor: 'var(--grad-3)' }} />
          <stop offset="1" style={{ stopColor: 'var(--grad-4)' }} />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#mark-grad)" strokeWidth="10.5" strokeLinejoin="round">
        <path d="M 76 25 L 37 25 A 12 12 0 0 0 28.51 45.49 L 42.01 58.99" />
        <path d="M 24 75 L 63 75 A 12 12 0 0 0 71.49 54.51 L 57.99 41.01" />
      </g>
    </svg>
  );
}

const icon = (d: ReactNode, size = 24) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);

/** Saathi's line with at most one phrase in gradient. Line breaks in the text are kept. */
function Line({ text, phrase }: { text: string; phrase?: string }) {
  const at = phrase ? text.lastIndexOf(phrase) : -1;
  const parts: { text: string; grad?: boolean }[] =
    at < 0 || !phrase
      ? [{ text }]
      : [{ text: text.slice(0, at) }, { text: phrase, grad: true }, { text: text.slice(at + phrase.length) }];
  return (
    <>
      {parts.map((p, i) => {
        const lines = p.text.split('\n').map((l, j) => (
          <span key={j}>
            {j > 0 ? <br /> : null}
            {l}
          </span>
        ));
        return p.grad ? (
          <span className="grad" key={i}>
            {lines}
          </span>
        ) : (
          <span key={i}>{lines}</span>
        );
      })}
    </>
  );
}

/** The last rupee amount in a line: ₹ followed by digits and commas. */
function lastAmount(text: string): string | undefined {
  const all = text.match(/₹\s?\d[\d,]*(?:\.\d+)?/g);
  return all ? all[all.length - 1] : undefined;
}

/** "आम 400 तेल 180" -> ["आम ₹400", "तेल ₹180"]. Only a run of name-and-number pairs from the start counts. */
function captured(text: string): string[] {
  const pairs = [...text.matchAll(/([^\s\d,।.₹]+)\s+(?:₹\s?)?(\d+(?:,\d+)*)(?!\d)/gu)];
  if (pairs.length < 2 || pairs[0].index !== 0) return [];
  return pairs.slice(0, 6).map((m) => `${m[1]} ₹${m[2]}`);
}

export function App() {
  const st = useStore();
  const s = STRINGS[st.lang];
  const u = UI[st.lang];
  const profile = st.data.profile;
  const blocked = !st.online;

  const fine = useMemo(() => window.matchMedia('(pointer: fine)').matches, []);
  const micLevel = useRef(0);
  // Dictation that lands in one burst is Wispr Flow (or a paste); once seen, the app says so.
  const [flow, setFlow] = useState(() => {
    try {
      return localStorage.getItem('saathi_flow') === '1';
    } catch {
      return false;
    }
  });

  const [text, setText] = useState('');
  const [live, setLive] = useState<Live | null>(null);
  const [panel, setPanel] = useState(false);
  const [box, setBox] = useState(false); // the visible text box, opened by a long-press on the logo
  const [nudge, setNudge] = useState(false); // the wave stirs when a photo lands

  const field = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const bar = useRef<HTMLElement>(null);
  const prevLen = useRef(0);
  const burst = useRef({ start: 0, last: 0, chars: 0 });
  const counting = useRef<{ raf: number; timer: number } | null>(null);
  const pending = useRef(false); // dictated text waiting for the current turn to finish
  const listener = useRef<Listener | null>(null);
  const meter = useRef<Meter | null>(null);
  const heard = useRef('');
  const ptt = useRef<{ timer: number; live: boolean } | null>(null);
  const logoHold = useRef<{ timer: number; fired: boolean }>({ timer: 0, fired: false });
  const poster = useRef<{ key: string; blob: Blob } | null>(null);
  const panelOpen = useRef(false);
  panelOpen.current = panel;
  const boxOpen = useRef(false);
  boxOpen.current = box;

  // ---- the field keeps focus, so dictation (Wispr Flow) and plain typing always land in it ----

  const refocus = () => {
    if (!fine && !boxOpen.current) return;
    requestAnimationFrame(() => {
      if (panelOpen.current) return;
      field.current?.focus({ preventScroll: true });
    });
  };

  const putText = (value: string) => {
    prevLen.current = value.length;
    setText(value);
  };

  // ---- her photo: picked, pasted or dropped, it waits for her next words ----

  const addPhoto = async (file: Blob) => {
    const made = await shrink(file);
    if (!made) return;
    attach(made);
    setNudge(true);
    window.setTimeout(() => setNudge(false), 1400);
    refocus();
  };

  // ---- sending ----

  const stopCount = (): boolean => {
    const c = counting.current;
    if (!c) return false;
    cancelAnimationFrame(c.raf);
    clearTimeout(c.timer);
    counting.current = null;
    setLive(null);
    return true;
  };

  const submit = (raw: string, via: Via) => {
    const value = raw.trim();
    if (!value) return;
    const now = getState();
    if (now.busy || !now.online) {
      // Nothing is lost: spoken words wait in the field and go out when the current turn ends.
      if (via === 'voice') {
        putText(value);
        pending.current = now.online;
      }
      return;
    }
    putText('');
    void send(value, via);
    refocus();
  };

  const sendChip = (value: string) => {
    if (getState().busy) return;
    stopCount();
    putText('');
    void send(value, 'chip');
    refocus();
  };

  const startCount = (value: string) => {
    stopCount();
    const t0 = performance.now();
    const c = { raf: 0, timer: 0 };
    const tick = (now: number) => {
      bar.current?.style.setProperty('--p', Math.min(1, (now - t0) / COUNT_MS).toFixed(3));
      c.raf = requestAnimationFrame(tick);
    };
    c.raf = requestAnimationFrame(tick);
    c.timer = window.setTimeout(() => {
      stopCount();
      submit(field.current?.value ?? value, 'voice');
    }, COUNT_MS);
    counting.current = c;
    if (!flow) {
      setFlow(true);
      try {
        localStorage.setItem('saathi_flow', '1');
      } catch {
        /* private window */
      }
    }
    setLive({ kind: 'count', text: value.trim() });
  };

  // ---- the mic ----

  const closeMeter = () => {
    meter.current?.close();
    meter.current = null;
  };

  const startListen = () => {
    if (listener.current || !getState().online) return;
    if (!canListen()) {
      setNote('micFailed');
      return;
    }
    quiet();
    stopCount();
    setNote(null);
    heard.current = '';
    const l = listen(getState().lang, {
      onText: (t) => {
        heard.current = t;
        setLive({ kind: 'listen', text: t });
      },
      onLevel: (v) => {
        micLevel.current = v;
      },
      onThinking: () => {
        cue('stop');
        micLevel.current = 0;
      },
      onDone: (t) => {
        micLevel.current = 0;
        listener.current = null;
        heard.current = '';
        closeMeter();
        setLive(null);
        // Anything she had already typed goes out with what she said.
        submit([field.current?.value.trim(), t].filter(Boolean).join(' '), 'voice');
      },
      onError: (e) => {
        listener.current = null;
        closeMeter();
        setLive(null);
        setNote(e === 'denied' ? 'micDenied' : e === 'nospeech' ? 'noSpeech' : 'micFailed');
        refocus();
      },
    });
    if (!l) {
      setNote('micFailed');
      return;
    }
    listener.current = l;
    cue('start');
    setLive({ kind: 'listen', text: '' });
    // A second microphone stream measures loudness for the wave. On phones the recogniser needs the
    // microphone to itself, so the wave moves on its own there.
    if (fine && !hasEars()) {
      void openMeter().then((m) => {
        if (!m) return;
        if (listener.current === l) meter.current = m;
        else m.close();
      });
    }
  };

  /** She is done speaking: deliver what was heard. */
  const stopListen = () => listener.current?.stop();

  /** Stop without sending. What was heard so far stays as her words. */
  const cancelListen = () => {
    const l = listener.current;
    if (!l) return;
    l.cancel();
    listener.current = null;
    closeMeter();
    setLive(null);
    if (heard.current) putText([field.current?.value.trim(), heard.current].filter(Boolean).join(' '));
    heard.current = '';
    refocus();
  };

  // ---- the history panel ----

  const openPanel = () => {
    stopCount();
    cancelListen();
    setPanel(true);
  };
  const closePanel = () => {
    setPanel(false);
    panelOpen.current = false;
    refocus();
  };

  // Handlers below are read by window listeners, which outlive a render.
  const act = useRef({ stopCount, submit, startListen, stopListen, cancelListen, closePanel, refocus, putText, addPhoto });
  act.current = { stopCount, submit, startListen, stopListen, cancelListen, closePanel, refocus, putText, addPhoto };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const a = act.current;
      if (e.key === 'Escape' && panelOpen.current) {
        e.preventDefault();
        a.closePanel();
        return;
      }
      if (panelOpen.current) return;
      pending.current = false;
      quiet(); // a key press means she is about to type or dictate
      if (counting.current) {
        // Any key stops the countdown and leaves the words where they are. Enter sends them now.
        const value = field.current?.value ?? '';
        a.stopCount();
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault();
          e.stopPropagation();
          a.submit(value, 'voice');
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (listener.current) a.cancelListen();
        else if (field.current?.value) a.putText('');
        else if (boxOpen.current) setBox(false);
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const here = e.target === field.current || e.target === document.body;
      if (e.code === 'Space' && here && field.current && !field.current.value.trim()) {
        // Holding space with nothing typed is push-to-talk.
        if (!canListen() || !getState().online) return;
        e.preventDefault();
        if (!e.repeat && !ptt.current && !listener.current) {
          const hold = { timer: 0, live: false };
          hold.timer = window.setTimeout(() => {
            if (ptt.current !== hold) return;
            hold.live = true;
            act.current.startListen();
          }, HOLD_MS);
          ptt.current = hold;
        }
        return;
      }
      // A letter typed with nothing focused belongs in the field.
      if (e.target === document.body && e.key.length === 1) field.current?.focus({ preventScroll: true });
    };
    const release = () => {
      const hold = ptt.current;
      if (!hold) return;
      ptt.current = null;
      clearTimeout(hold.timer);
      if (hold.live) act.current.stopListen();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') release();
    };
    const back = () => act.current.refocus();
    const paste = (e: ClipboardEvent) => {
      const file = imageIn(e.clipboardData);
      if (!file) return;
      e.preventDefault();
      void act.current.addPhoto(file);
    };
    const over = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    const drop = (e: DragEvent) => {
      const file = imageIn(e.dataTransfer);
      if (!file) return;
      e.preventDefault();
      void act.current.addPhoto(file);
    };
    window.addEventListener('paste', paste);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('blur', release);
    window.addEventListener('focus', back);
    back();
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', release);
      window.removeEventListener('focus', back);
      window.removeEventListener('paste', paste);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
      listener.current?.cancel();
      listener.current = null;
      meter.current?.close();
      meter.current = null;
      if (counting.current) {
        cancelAnimationFrame(counting.current.raf);
        clearTimeout(counting.current.timer);
        counting.current = null;
      }
    };
  }, []);

  // When a turn ends: take focus back, and send dictation that arrived while it ran.
  useEffect(() => {
    if (st.busy) return;
    refocus();
    if (pending.current) {
      pending.current = false;
      const value = field.current?.value ?? '';
      if (value.trim()) startCount(value);
    }
  }, [st.busy]);

  useEffect(() => {
    document.documentElement.lang = st.lang;
  }, [st.lang]);

  useEffect(() => {
    if (st.online) refocus();
  }, [st.online]);

  useEffect(() => {
    if (box) field.current?.focus({ preventScroll: true });
  }, [box]);

  // ---- field events ----

  const onInput = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    const added = value.length - prevLen.current;
    prevLen.current = value.length;
    setText(value);
    quiet();
    if (st.note) setNote(null);

    const type = (e.nativeEvent as InputEvent).inputType ?? '';
    // Characters arriving far faster than hands can type are dictation too, even one at a time.
    const now = performance.now();
    const b = burst.current;
    if (added > 0) {
      if (now - b.last > 40) {
        b.start = now;
        b.chars = 0;
      }
      b.chars += added;
      b.last = now;
    }
    const edit = type.startsWith('delete') || type.startsWith('history');
    const dropped = type === 'insertFromPaste' || type === 'insertFromDrop';
    // A short spoken command ("पोस्टर बनाओ") is under 12 characters but still arrives as one paste.
    const pasted = !edit && (added >= DICTATION_MIN || (dropped && added >= 2));
    const streamed = added > 0 && b.chars >= DICTATION_MIN && now - b.start < b.chars * 25;

    if (!value.trim()) {
      stopCount();
      return;
    }
    if (pasted || streamed || counting.current) {
      if (getState().busy) pending.current = true;
      else startCount(value);
    }
  };

  const onFieldKey = (e: ReactKeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit(e.currentTarget.value, 'typed');
    }
  };

  // A click on anything that is not a text field hands focus back to the hidden field.
  const onAppClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!fine || panelOpen.current) return;
    if ((e.target as HTMLElement).closest('input, textarea, a')) return;
    if (window.getSelection()?.toString()) return;
    refocus();
  };

  // ---- the logo: tap goes home, a two-second press opens the text box ----

  const logoDown = () => {
    const h = logoHold.current;
    clearTimeout(h.timer);
    h.fired = false;
    h.timer = window.setTimeout(() => {
      h.fired = true;
      setBox((v) => !v);
    }, LOGO_HOLD_MS);
  };
  const logoUp = () => clearTimeout(logoHold.current.timer);
  const logoClick = () => {
    if (logoHold.current.fired) {
      logoHold.current.fired = false;
      return;
    }
    stopCount();
    cancelListen();
    putText('');
    goHome();
  };

  // ---- what is on screen ----

  const listening = live?.kind === 'listen';
  const show = live || !st.view ? null : st.view.show;
  const target: Card | null = st.share; // the newest card that can go to WhatsApp

  // The poster's photo: the image model's version once it arrives, her own photo until then, the texture with neither.
  const posterCard: CardOf<'poster'> | null =
    show?.kind === 'poster' ? show : target?.kind === 'poster' ? target : null;
  const art = posterCard ? st.art[artKey(posterCard, st.photoId)] : undefined;
  const posterPhoto: Blob | null = art instanceof Blob ? art : st.photo;
  const ctx: Ctx = {
    s,
    u,
    lang: st.lang,
    today: st.today,
    profile,
    data: st.data,
    photoUrl: posterPhoto ? urlOf(posterPhoto) : null,
    photoWait: art === 'wait' && !posterPhoto,
    say: sendChip,
  };

  // A product poster on screen asks for its photo once; the answer is kept for the session.
  const shownPoster = show?.kind === 'poster' ? show : null;
  useEffect(() => {
    if (shownPoster) wantArt(shownPoster);
  }, [shownPoster, st.photoId]);

  // The poster picture is drawn ahead of time, so "send" can hand over what is on screen within the tap.
  const posterKey = posterCard
    ? [st.made.find((m) => m.card === posterCard)?.key ?? 'x', posterPhoto ? urlOf(posterPhoto) : '', st.lang, profile?.name, profile?.town, profile?.upi].join('|')
    : '';
  useEffect(() => {
    if (!posterCard) return;
    let current = true;
    drawPoster(posterCard, profile ?? NO_PROFILE, st.lang, posterPhoto)
      .then((blob) => {
        if (current) poster.current = { key: posterKey, blob };
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [posterKey]);

  const share = async () => {
    if (!target) {
      setNote('nothingToSend');
      return;
    }
    if (target.kind !== 'poster') {
      const body = shareText(target, ctx);
      if (body) window.open(`https://wa.me/?text=${encodeURIComponent(body)}`, '_blank', 'noopener');
      return;
    }
    const caption = posterCaption(target, profile);
    let blob = poster.current?.key === posterKey ? poster.current.blob : null;
    if (!blob) {
      try {
        blob = await drawPoster(target, profile ?? NO_PROFILE, st.lang, posterPhoto);
      } catch {
        setNote('turn');
        return;
      }
    }
    // The share sheet reaches WhatsApp on a phone. On a laptop it rarely does, so save the file and open WhatsApp.
    const touch = window.matchMedia?.('(pointer: coarse)').matches;
    if (touch && typeof navigator.share === 'function') {
      const file = new File([blob], FILE_NAME, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], text: caption });
          markSent(target);
          return;
        } catch (err) {
          if ((err as DOMException)?.name === 'AbortError') return;
        }
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = FILE_NAME;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    window.open(`https://wa.me/?text=${encodeURIComponent(caption)}`, '_blank', 'noopener');
    markSent(target);
    setNote('posterSaved');
  };

  const onPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void addPhoto(file);
  };

  // Saathi's line, and the one phrase in it that takes the gradient.
  let line: string;
  let phrase: string | undefined;
  let isError = false;
  const noteText = st.note
    ? st.note === 'posterSaved'
      ? s.posterSaved
      : st.note === 'nothingToSend'
        ? u.nothingToSend
        : s.err[st.note]
    : null;
  if (blocked) {
    line = s.err.offline;
    isError = true;
  } else if (noteText) {
    line = noteText;
    isError = ERROR_NOTES.includes(st.note ?? '');
  } else if (st.line) {
    line = st.line.text;
    phrase = lastAmount(line);
  } else if (st.busy) {
    line = st.doing && st.doing !== 'wait' ? (s.doing[st.doing] ?? s.doing.ask) : s.doing.ask;
  } else if (profile) {
    const named = /\{name\}[^\s.।,!]*(?:\s+[^\s.।,!]+)?/.exec(s.greeting)?.[0] ?? '{name}';
    line = `${fill(s.greeting, { name: profile.name })}\n${u.homeAsk}`;
    phrase = fill(named, { name: profile.name });
  } else {
    line = u.welcome;
    phrase = s.wordmark;
  }

  const home = !st.line && !st.busy && !noteText && !blocked && !st.view;
  const size = home && profile && !live ? 'lg' : line.length > 90 ? 'xs' : (show && show.kind !== 'price') || (home && !profile) ? 'sm' : 'md';

  // Under the line: her words while she speaks or types, her last words after, or a hint.
  const typing = !box && text.trim() ? text.trim() : '';
  const hers = live ? live.text : typing || (st.line || st.busy ? (st.me ?? '') : '');
  const hint = hers
    ? `“${hers}${listening ? '…' : ''}”`
    : listening
      ? s.listening
      : st.pending
        ? u.photoHint
        : show?.kind === 'poster'
          ? u.sendHint
        : home
          ? profile
            ? u.homeHint
            : u.welcomeHint
          : '';

  const pills: { label: string; tap: () => void }[] =
    st.busy || live
      ? []
      : st.retry
        ? [{ label: s.err.retry, tap: () => (retryLast(), refocus()) }]
        : st.chips.map((c) => ({ label: c.label, tap: () => sendChip(c.say ?? c.label) }));
  const canUndo = !!st.undoState && !st.busy;
  const items = live ? captured(live.text) : [];

  const mode: WaveMode = blocked ? 'off' : live ? 'listen' : st.busy ? 'think' : st.speaking || nudge ? 'speak' : 'idle';
  const hideWave = !!show && NO_WAVE.includes(show.kind);
  const waveHeight = live ? 260 : show || !profile ? 120 : 220;
  const level = () => (!listening ? null : meter.current ? meter.current.level() : hasEars() ? micLevel.current : null);

  return (
    <div className="app" data-lang={st.lang} onClick={onAppClick}>
      <div className="halftone" aria-hidden="true">
        <div />
        <div />
      </div>
      <Defs />

      <div className="screen" inert={panel}>
        <header className="top">
          <button
            type="button"
            className="logo"
            aria-label={s.wordmark}
            onPointerDown={logoDown}
            onPointerUp={logoUp}
            onPointerLeave={logoUp}
            onPointerCancel={logoUp}
            onContextMenu={(e) => e.preventDefault()}
            onClick={logoClick}
          >
            <Mark />
          </button>
          <button type="button" className="round" aria-label={u.history} aria-haspopup="dialog" onClick={openPanel}>
            {icon(<path d="M4 7h16M8 12h12M12 17h8" />)}
          </button>
        </header>

        <div className="says" data-size={size}>
          <p className="line" data-error={isError || undefined} aria-live="polite">
            <Line text={line} phrase={phrase} />
          </p>
          {hint || st.pending ? (
            <div className="hers">
              {st.pending ? (
                <span className="thumb">
                  <img src={urlOf(st.pending.blob)} alt="" />
                  <button type="button" aria-label={u.photoRemove} onClick={() => (detach(), refocus())}>
                    {icon(<path d="M6 6l12 12M18 6 6 18" />, 14)}
                  </button>
                </span>
              ) : null}
              {hint ? (
                <p className="hint" data-live={listening || undefined} data-typing={typing && !live ? true : undefined}>
                  {hint}
                </p>
              ) : null}
            </div>
          ) : null}
          {live?.kind === 'count' ? (
            <div className="countdown">
              <i ref={bar} style={{ '--p': 0 } as CSSProperties} />
            </div>
          ) : null}
          {st.brain === 'demo' && home ? <p className="label demo-note">{s.demo}</p> : null}
          {live?.kind === 'count' || (flow && home) ? (
            <p className="flow-tag">
              <span className="flow-bars" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              Wispr Flow
            </p>
          ) : null}
          {pills.length || (canUndo && st.undoKey === 0) ? (
            <div className="pills">
              {pills.map((c, i) => (
                <button type="button" className="pill" key={`${i}:${c.label}`} onClick={c.tap}>
                  {c.label}
                </button>
              ))}
              {canUndo && st.undoKey === 0 ? (
                <button type="button" className="quiet" onClick={() => (undoLast(), refocus())}>
                  {s.undo}
                </button>
              ) : null}
            </div>
          ) : null}
          {/* One field for everything typed or dictated. Off screen but focusable, unless the logo was long-pressed. */}
          <textarea
            ref={field}
            className={box ? 'field field--open' : 'field'}
            rows={1}
            value={text}
            onChange={onInput}
            onKeyDown={onFieldKey}
            onBlur={() => {
              if (!fine && !text.trim()) setBox(false);
            }}
            placeholder={blocked ? s.err.offlineField : s.placeholder}
            aria-label={s.placeholder}
            disabled={blocked}
            enterKeyHint="send"
            autoComplete="off"
            tabIndex={box ? 0 : -1}
          />
        </div>

        <main className="stage" data-card={show ? 'true' : 'false'}>
          {hideWave ? <div className="gap" /> : <Wave mode={mode} height={waveHeight} level={level} />}
          {show && st.view ? (
            <div className="cards">
              <CardView
                key={st.view.key}
                show={show}
                ctx={ctx}
                onUndo={canUndo && st.undoKey === st.view.key ? () => (undoLast(), refocus()) : undefined}
              />
            </div>
          ) : null}
        </main>

        {items.length ? (
          <div className="captured">
            {items.map((it, i) => (
              <span className="pill pill--still" key={i}>
                {it}
              </span>
            ))}
          </div>
        ) : !profile && !live && !st.busy ? (
          <p className="foot">
            <button
              type="button"
              className="quiet"
              onClick={() => {
                loadShop('sunita');
                refocus();
              }}
            >
              {s.seeSunita}
            </button>
          </p>
        ) : home && !live ? (
          <p className="foot">{u.micHint}</p>
        ) : null}

        <footer className="dock">
          <button type="button" className="dock-btn" onClick={() => picker.current?.click()}>
            {icon(
              <>
                <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                <circle cx="12" cy="13" r="3.5" />
              </>,
            )}
            <span>{s.photo}</span>
          </button>
          <span className="mic-ring" data-on={listening}>
            <button
              type="button"
              className="mic"
              aria-label={listening ? s.stop : s.mic}
              aria-pressed={listening}
              disabled={blocked}
              onClick={() => (listener.current ? stopListen() : startListen())}
            >
              {icon(
                <>
                  <rect x="9" y="3" width="6" height="11" rx="3" />
                  <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
                </>,
                30,
              )}
            </button>
          </span>
          <button type="button" className="dock-btn" onClick={() => void share()}>
            {icon(
              <>
                <path d="M21 3 3 10.5l7 2.5 2.5 7z" />
                <path d="m10 13 5-5" />
              </>,
            )}
            <span>{s.send}</span>
          </button>
        </footer>
      </div>

      <History st={st} ctx={ctx} open={panel} onClose={closePanel} />
      <input ref={picker} type="file" accept="image/*" capture="environment" hidden tabIndex={-1} aria-hidden="true" onChange={onPhoto} />
    </div>
  );
}
