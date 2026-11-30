import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, CSSProperties, FormEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent } from 'react';
import { ArrowUp, BookOpen, Check, Lightbulb, Menu, Store, Trash2, Volume2, VolumeX } from 'lucide-react';
import { LANGS } from '../../shared/types.js';
import type { CardOf } from '../../shared/types.js';
import { chip } from '../../shared/lines.js';
import { catalogCard, customersCard, todayCard } from '../../shared/select.js';
import { STRINGS, fill, money } from '../../shared/strings.js';
import { Boundary, CardSlip, CatalogSlip, CustomersSlip, HelpSlip, TodaySlip, type Ctx } from './cards';
import { mountKolam, type Kolam, type KolamState } from './kolam';
import {
  clearAll,
  getState,
  loadShop,
  retryLast,
  send,
  setLang,
  setNote,
  setSpeaker,
  setUpi,
  showHelp,
  undoLast,
  useStore,
  type Via,
} from './store';
import { canListen, hush, listen, type Listener } from './voice';

const WIDE = '(min-width: 960px)';
const COUNT_MS = 1200; // dictation countdown before sending
const DICTATION_MIN = 12; // characters landing at once that mark dictated or pasted text
const HOLD_MS = 220; // how long the space bar is held before it becomes push-to-talk

// The four chips on the home screen. Labels come from shared/lines.ts, which the server also reads.
const STARTERS = ['new_order', 'payment_received', 'work_price', 'month_account'] as const;

type Live = { kind: 'listen' | 'count'; text: string };
type SheetKind = 'book' | 'menu' | 'lang';

function attempt<T>(fn: () => T): T | null {
  try {
    return fn();
  } catch {
    return null;
  }
}

/** Saathi's living mark. */
function Mark({ block, className, size, mode }: { block?: boolean; className: string; size: number; mode: KolamState }) {
  const el = useRef<HTMLElement | null>(null);
  const kolam = useRef<Kolam | null>(null);
  useEffect(() => {
    if (!el.current) return;
    kolam.current = attempt(() => mountKolam(el.current as HTMLElement, { size }));
    return () => {
      attempt(() => kolam.current?.destroy());
      kolam.current = null;
    };
  }, [size]);
  useEffect(() => {
    attempt(() => kolam.current?.set(mode));
  }, [mode]);
  const ref = (node: HTMLElement | null) => {
    el.current = node;
  };
  return block ? (
    <div ref={ref} className={className} aria-hidden="true" />
  ) : (
    <span ref={ref} className={className} aria-hidden="true" />
  );
}

export function App() {
  const st = useStore();
  const s = STRINGS[st.lang];
  const profile = st.data.profile;
  const blocked = !st.online;

  const fine = useMemo(() => window.matchMedia('(pointer: fine)').matches, []);
  const calm = useMemo(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches, []);
  const canMic = useMemo(() => canListen(), []);

  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches);
  const [text, setText] = useState('');
  const [live, setLive] = useState<Live | null>(null);
  const [sheet, setSheet] = useState<{ kind: SheetKind; open: boolean }>({ kind: 'menu', open: false });
  const [askClear, setAskClear] = useState(false);

  const field = useRef<HTMLTextAreaElement>(null);
  const thread = useRef<HTMLElement>(null);
  const sheetEl = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const prevLen = useRef(0);
  const burst = useRef({ start: 0, last: 0, chars: 0 });
  const counting = useRef<{ raf: number; timer: number } | null>(null);
  const pending = useRef(false); // dictated text waiting for the current turn to finish
  const listener = useRef<Listener | null>(null);
  const heard = useRef('');
  const ptt = useRef<{ timer: number; live: boolean } | null>(null);
  const lastLive = useRef<Live | null>(null);
  const sheetOpen = useRef(false);
  sheetOpen.current = sheet.open;
  if (live) lastLive.current = live;
  const band = live ?? lastLive.current;

  const mode: KolamState = live ? 'listening' : st.busy ? 'thinking' : st.speaking ? 'speaking' : 'idle';

  // ---- the composer keeps focus, so dictation always lands in it ----

  const refocus = (force = false) => {
    if (!fine) return;
    requestAnimationFrame(() => {
      if (!force && sheetOpen.current) return;
      field.current?.focus({ preventScroll: true });
    });
  };

  const putText = (value: string) => {
    prevLen.current = value.length;
    setText(value);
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
    setLive({ kind: 'count', text: value.trim() });
  };

  // ---- the mic ----

  const startListen = () => {
    if (listener.current || !canMic || !getState().online) return;
    hush();
    stopCount();
    setNote(null);
    heard.current = '';
    const l = listen(getState().lang, {
      onText: (t) => {
        heard.current = t;
        setLive({ kind: 'listen', text: t });
      },
      onDone: (t) => {
        listener.current = null;
        heard.current = '';
        setLive(null);
        // Anything she had already typed goes out with what she said.
        submit([field.current?.value.trim(), t].filter(Boolean).join(' '), 'voice');
      },
      onError: (e) => {
        listener.current = null;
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
    setLive({ kind: 'listen', text: '' });
  };

  /** She is done speaking: deliver what was heard. */
  const stopListen = () => listener.current?.stop();

  /** Stop without sending. What was heard so far stays in the field. */
  const cancelListen = () => {
    const l = listener.current;
    if (!l) return;
    l.cancel();
    listener.current = null;
    setLive(null);
    if (heard.current) putText([field.current?.value.trim(), heard.current].filter(Boolean).join(' '));
    heard.current = '';
    refocus();
  };

  const stopLive = () => {
    if (!stopCount()) cancelListen();
    refocus();
  };

  // ---- sheets ----

  const openSheet = (kind: SheetKind) => {
    stopCount();
    setAskClear(false);
    setSheet({ kind, open: true });
  };
  const closeSheet = () => {
    setSheet((v) => ({ ...v, open: false }));
    refocus(true);
  };

  // Handlers below are read by window listeners, which outlive a render.
  const act = useRef({ stopCount, submit, startListen, stopListen, cancelListen, closeSheet, refocus });
  act.current = { stopCount, submit, startListen, stopListen, cancelListen, closeSheet, refocus };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const a = act.current;
      pending.current = false;
      hush(); // a key press means she is about to type or dictate
      if (counting.current) {
        // Any key stops the countdown and leaves the text in the field. Enter sends it now.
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
        if (listener.current) {
          e.preventDefault();
          a.cancelListen();
        } else if (sheetOpen.current) {
          e.preventDefault();
          a.closeSheet();
        }
        return;
      }
      if (sheetOpen.current || e.ctrlKey || e.metaKey || e.altKey) return;
      const here = e.target === field.current || e.target === document.body;
      if (e.code === 'Space' && here && field.current && !field.current.value.trim()) {
        // Holding space on an empty composer is push-to-talk.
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
      // A letter typed with nothing focused belongs in the composer.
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
    const mq = window.matchMedia(WIDE);
    const resized = () => setWide(mq.matches);
    window.addEventListener('keydown', down, true);
    window.addEventListener('keyup', up, true);
    window.addEventListener('blur', release);
    window.addEventListener('focus', back);
    mq.addEventListener('change', resized);
    back();
    return () => {
      window.removeEventListener('keydown', down, true);
      window.removeEventListener('keyup', up, true);
      window.removeEventListener('blur', release);
      window.removeEventListener('focus', back);
      mq.removeEventListener('change', resized);
      listener.current?.cancel();
      listener.current = null;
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

  // Back online: the composer is usable again, so it takes focus again.
  useEffect(() => {
    if (st.online) refocus();
  }, [st.online]);

  // Keep the newest thing in the thread in view.
  useEffect(() => {
    const turns = thread.current?.querySelectorAll('.turn');
    const newest = turns?.length ? turns[turns.length - 1].lastElementChild : thread.current?.firstElementChild;
    const box = thread.current;
    if (!box || !newest) return;
    // Scroll the thread itself; scrollIntoView would also drag clipped ancestors.
    const top = turns?.length ? box.scrollHeight : 0;
    box.scrollTo({ top, behavior: calm || !turns?.length ? 'auto' : 'smooth' });
  }, [st.turns, calm]);

  // Opening a sheet moves focus into it.
  useEffect(() => {
    if (!sheet.open) return;
    requestAnimationFrame(() => sheetEl.current?.querySelector<HTMLElement>('button, input')?.focus());
  }, [sheet.open, sheet.kind]);

  // ---- composer events ----

  const onInput = (e: ChangeEvent<HTMLTextAreaElement>) => {
    const value = e.target.value;
    const added = value.length - prevLen.current;
    prevLen.current = value.length;
    setText(value);
    hush();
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
    if (added >= 4) console.debug('[saathi] input', type || '(no inputType)', added);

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

  const onForm = (e: FormEvent) => {
    e.preventDefault();
    stopCount();
    submit(field.current?.value ?? '', 'typed');
  };

  // A click on anything that is not a text field hands focus back to the composer.
  const onAppClick = (e: MouseEvent<HTMLDivElement>) => {
    if (!fine || sheetOpen.current) return;
    if ((e.target as HTMLElement).closest('input, textarea, a')) return;
    if (window.getSelection()?.toString()) return;
    refocus();
  };

  // ---- what to show ----

  const ctx: Ctx = { s, lang: st.lang, today: st.today, profile, say: sendChip, note: setNote };
  const todayNow = profile ? attempt(() => todayCard(st.data, st.today)) : null;

  // Starter chips belong to the home screen; after a turn the server decides what to offer.
  const lastTurn = st.turns[st.turns.length - 1];
  const atHome = !lastTurn || lastTurn.help || lastTurn.undone;
  const chips: { label: string; tap: () => void }[] = st.busy
    ? []
    : st.retry
      ? [
          {
            label: s.err.retry,
            tap: () => {
              retryLast();
              refocus();
            },
          },
        ]
      : st.chips.length
        ? st.chips.map((c) => ({ label: c.label, tap: () => sendChip(c.say ?? c.label) }))
        : profile
          ? (atHome ? STARTERS.map((key) => chip(key, st.lang)) : []).map((c) => ({
              label: c.label,
              tap: () => sendChip(c.say ?? c.label),
            }))
          : [
              {
                label: s.seeSunita,
                tap: () => {
                  loadShop('sunita');
                  refocus();
                },
              },
            ];

  const noteText = st.note ? (st.note === 'posterSaved' ? s.posterSaved : s.err[st.note]) : null;
  const listening = live?.kind === 'listen';

  const book = (
    <aside className="book" aria-label={s.book}>
      <h2 className="book-title">{s.book}</h2>
      {profile ? (
        <BookSlips ctx={{ ...ctx, flash: st.flash }} today={todayNow} />
      ) : (
        <p className="book-empty">{s.empty}</p>
      )}
    </aside>
  );

  return (
    <div className="app" data-lang={st.lang} data-mode={mode} data-brain={st.brain ?? undefined} onClick={onAppClick}>
      <header className="topbar" inert={sheet.open}>
        <div className="brand">
          <Mark className="brand-mark" size={20} mode={mode} />
          <span className="wordmark">{s.wordmark}</span>
        </div>
        <div className="topbar-actions">
          <button type="button" className="pill lang-pill" aria-haspopup="dialog" onClick={() => openSheet('lang')}>
            {s.name}
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-pressed={st.speaker}
            aria-label={s.speaker}
            onClick={() => setSpeaker(!st.speaker)}
          >
            {st.speaker ? <Volume2 aria-hidden="true" /> : <VolumeX aria-hidden="true" />}
          </button>
          {wide ? null : (
            <button type="button" className="icon-btn" aria-label={s.book} aria-haspopup="dialog" onClick={() => openSheet('book')}>
              <BookOpen aria-hidden="true" />
            </button>
          )}
          <button type="button" className="icon-btn" aria-label={s.menu} aria-haspopup="dialog" onClick={() => openSheet('menu')}>
            <Menu aria-hidden="true" />
          </button>
        </div>
      </header>

      {blocked ? (
        <p className="notice" role="status">
          {s.err.offline}
        </p>
      ) : st.brain === 'demo' ? (
        <p className="notice">{s.demo}</p>
      ) : null}

      <main className="stage" inert={sheet.open}>
        <section className="thread" ref={thread}>
          {profile ? (
            <div className="home">
              <h1 className="greeting">{fill(s.greeting, { name: profile.name })}</h1>
              {todayNow ? (
                <Boundary>
                  <TodaySlip card={todayNow} ctx={ctx} />
                </Boundary>
              ) : null}
              {todayNow ? (
                <div className="stats">
                  <div className="stat stat--in">
                    <span className="stat-label">{s.cameIn}</span>
                    <span className="stat-value">{money(todayNow.month.in)}</span>
                  </div>
                  <div className="stat stat--out">
                    <span className="stat-label">{s.spent}</span>
                    <span className="stat-value">{money(todayNow.month.out)}</span>
                  </div>
                  <div className="stat stat--due">
                    <span className="stat-label">{s.stillOwed}</span>
                    <span className="stat-value">{money(todayNow.month.pending)}</span>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <div className="hello">
              <Mark block className="hello-mark" size={120} mode={mode} />
              <h1 className="hello-line">{s.helloLine}</h1>
              <p className="hello-example">“{s.helloExample}”</p>
            </div>
          )}

          {st.turns.map((t) => (
            <article className="turn" key={t.id} data-undone={t.undone ? 'true' : undefined}>
              {t.me ? (
                <p className="me" data-via={t.me.via}>
                  {t.me.text}
                </p>
              ) : null}
              {t.help ? <HelpSlip ctx={ctx} /> : null}
              {t.parts.map((p, i) => (
                <Boundary key={p.key}>
                  <div className="stamp">{s.did[p.tool] ?? ''}</div>
                  <CardSlip
                    card={p.card}
                    ctx={ctx}
                    onUndo={
                      st.undoTurn === t.id && i === t.parts.length - 1 && !st.busy
                        ? () => {
                            undoLast();
                            refocus();
                          }
                        : undefined
                    }
                  />
                </Boundary>
              ))}
              {t.doing ? (
                <p className="doing">
                  <span className="dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>{t.doing === 'wait' ? '' : (s.doing[t.doing] ?? '')}</span>
                </p>
              ) : null}
              {t.undone ? (
                <p className="say" aria-live="polite">
                  {s.undone}
                </p>
              ) : t.say ? (
                <p className="say" aria-live="polite">
                  {t.say}
                </p>
              ) : null}
              {t.failed ? (
                <p className="say" data-error="true" role="alert">
                  {st.online ? s.err.turn : s.err.offline}
                </p>
              ) : null}
              {st.undoTurn === t.id && t.parts.length === 0 && !st.busy ? (
                <button
                  type="button"
                  className="undo"
                  onClick={() => {
                    undoLast();
                    refocus();
                  }}
                >
                  {s.undo}
                </button>
              ) : null}
            </article>
          ))}
        </section>

        {wide ? book : null}
      </main>

      <footer className="dock" inert={sheet.open}>
        {noteText ? (
          <p className="notice dock-note" role="status">
            {noteText}
          </p>
        ) : null}
        <div className="chips">
          {chips.map((c, i) => (
            <button type="button" className="chip" key={`${i}:${c.label}`} style={{ '--i': i } as CSSProperties} onClick={c.tap}>
              {c.label}
            </button>
          ))}
        </div>
        <form className="composer" onSubmit={onForm}>
          <textarea
            ref={field}
            className="field"
            rows={1}
            value={text}
            onChange={onInput}
            onKeyDown={onFieldKey}
            placeholder={blocked ? s.err.offlineField : s.placeholder}
            aria-label={s.placeholder}
            disabled={blocked}
            enterKeyHint="send"
            autoComplete="off"
          />
          <button type="submit" className="send" aria-label={s.send} disabled={blocked || st.busy || !text.trim()}>
            <ArrowUp aria-hidden="true" />
          </button>
          {canMic ? (
            <button
              type="button"
              className="mic"
              aria-label={listening ? s.stop : s.mic}
              aria-pressed={listening}
              disabled={blocked}
              onClick={() => (listener.current ? stopListen() : startListen())}
            >
              <Mark className="mic-mark" size={28} mode={mode} />
            </button>
          ) : null}
        </form>
        <div className="live" data-open={live ? 'true' : 'false'} data-kind={band?.kind} inert={!live}>
          <Mark block className="live-mark" size={120} mode={mode} />
          <p className="live-label">{band?.kind === 'count' ? s.sending : s.listening}</p>
          <p className="live-text">{band?.text}</p>
          {band?.kind === 'count' ? (
            <div className="countdown">
              <i ref={bar} style={{ '--p': 0 } as CSSProperties} />
            </div>
          ) : null}
          <button type="button" className="live-stop" onClick={stopLive}>
            {s.stop}
          </button>
        </div>
      </footer>

      <div
        className="sheet"
        ref={sheetEl}
        data-open={sheet.open ? 'true' : 'false'}
        data-kind={sheet.kind}
        role="dialog"
        aria-modal="true"
        aria-label={sheet.kind === 'book' ? s.book : sheet.kind === 'lang' ? s.name : s.menu}
        inert={!sheet.open}
      >
        <div className="sheet-body">
          <button type="button" className="btn btn--ghost sheet-close" onClick={closeSheet}>
            {s.close}
          </button>
          {sheet.kind === 'book' ? book : null}
          {sheet.kind === 'lang' ? (
            <ul className="menu">
              {LANGS.map((l) => (
                <li key={l}>
                  <button
                    type="button"
                    className="menu-item"
                    lang={l}
                    aria-current={l === st.lang ? 'true' : undefined}
                    onClick={() => {
                      setLang(l);
                      closeSheet();
                    }}
                  >
                    <span>{STRINGS[l].name}</span>
                    {l === st.lang ? <Check aria-hidden="true" /> : null}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {sheet.kind === 'menu' ? (
            <ul className="menu">
              {profile ? (
                <li>
                  <label className="menu-field">
                    <span>UPI ID</span>
                    <input
                      type="text"
                      value={profile.upi ?? ''}
                      onChange={(e) => setUpi(e.target.value)}
                      placeholder="name@upi"
                      inputMode="email"
                      autoCapitalize="none"
                      autoCorrect="off"
                      autoComplete="off"
                      spellCheck={false}
                    />
                  </label>
                </li>
              ) : null}
              <li>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    showHelp();
                    closeSheet();
                  }}
                >
                  <Lightbulb aria-hidden="true" />
                  <span>{s.whatCan}</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    loadShop('sunita');
                    closeSheet();
                  }}
                >
                  <Store aria-hidden="true" />
                  <span>{s.seeSunita}</span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="menu-item"
                  onClick={() => {
                    loadShop('rita');
                    closeSheet();
                  }}
                >
                  <Store aria-hidden="true" />
                  <span>{s.seeRita}</span>
                </button>
              </li>
              <li>
                {askClear ? (
                  <>
                    <p className="menu-ask" role="alert">
                      {s.clear.ask}
                    </p>
                    <div className="slip-ft">
                      <button
                        type="button"
                        className="btn btn--primary"
                        onClick={() => {
                          clearAll();
                          closeSheet();
                        }}
                      >
                        {s.clear.yes}
                      </button>
                      <button type="button" className="btn btn--ghost" onClick={() => setAskClear(false)}>
                        {s.clear.no}
                      </button>
                    </div>
                  </>
                ) : (
                  <button type="button" className="menu-item" onClick={() => setAskClear(true)}>
                    <Trash2 aria-hidden="true" />
                    <span>{s.clear.label}</span>
                  </button>
                )}
              </li>
            </ul>
          ) : null}
        </div>
      </div>
      <div className="scrim" data-open={sheet.open ? 'true' : 'false'} onClick={closeSheet} />
    </div>
  );
}

/** The book: today, the price list and customers, straight from state. */
function BookSlips({ ctx, today }: { ctx: Ctx; today: CardOf<'today'> | null }) {
  const st = getState();
  const catalog = attempt(() => catalogCard(st.data));
  const customers = attempt(() => customersCard(st.data));
  return (
    <>
      {today ? (
        <Boundary>
          <TodaySlip card={today} ctx={ctx} />
        </Boundary>
      ) : null}
      {catalog ? (
        <Boundary>
          <CatalogSlip card={catalog} ctx={ctx} />
        </Boundary>
      ) : null}
      {customers ? (
        <Boundary>
          <CustomersSlip card={customers} ctx={ctx} />
        </Boundary>
      ) : null}
    </>
  );
}
