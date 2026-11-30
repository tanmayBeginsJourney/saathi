// The history panel: this month's savings, past work grouped by day, and a quiet settings block.
import { useEffect, useRef, useState } from 'react';
import { LANGS } from '../../shared/types.js';
import type { Card, Order } from '../../shared/types.js';
import { addDays } from '../../shared/dates.js';
import { profitAt } from '../../shared/pricing.js';
import { customerKey, ledgerCard, monthTotals } from '../../shared/select.js';
import { STRINGS, fill, money } from '../../shared/strings.js';
import { day, itemQty, owed, type Ctx } from './cards';
import {
  clearAll,
  loadShop,
  openCard,
  setLang,
  setSpeaker,
  setTheme,
  setUpi,
  type Show,
  type Store,
} from './store';

type Entry = { key: string; day: string; rank: number; kind: string; title: string; detail: string; amount: string; open: Show };

function attempt<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

/** Everything she has done, newest day first, built from her state and this session's posters. */
function entries(st: Store, ctx: Ctx): Entry[] {
  const { s, u } = ctx;
  const { data, seen, today } = st;
  const out: Entry[] = [];

  for (const it of data.items) {
    const sheet = it.sheet;
    const costed = !!sheet && sheet.lines.length > 0 && it.unitCost !== undefined;
    const batch = data.ledger.find((e) => e.kind === 'out' && e.id.startsWith(`out:${it.id}:`));
    if (!costed && !batch) continue;
    const profit = profitAt(it.unitCost ?? it.price, it.price, sheet?.units ?? 0, sheet?.hours ?? 0);
    out.push({
      key: `i:${it.id}`,
      day: batch?.date ?? seen[`i:${it.id}`] ?? today,
      rank: 0,
      kind: u.kinds.price,
      title: it.name,
      detail:
        costed && sheet
          ? `${sheet.units} ${it.unit || s.piece} · ${fill(u.cost, { amt: money(it.unitCost ?? 0) })}`
          : it.unit,
      amount: money(it.price),
      open: { kind: 'price', item: it, ...profit },
    });
  }

  for (const o of data.orders) {
    const bal = owed(o);
    out.push({
      key: `o:${o.id}`,
      day: seen[`o:${o.id}`] ?? today,
      rank: 1,
      kind: o.time ? u.kinds.booking : u.kinds.order,
      title: `${o.customer} · ${itemQty(o, data).replace(`${o.item} · `, '')}`,
      detail: o.status === 'open' ? fill(s.dueBy, { day: day(o.due, ctx.lang, today) }) : s.status[o.status],
      amount: bal > 0 ? fill(s.owes, { amt: money(bal) }) : money(o.total),
      open: { kind: 'order', order: o, balance: bal },
    });
  }

  for (const m of st.made) {
    out.push({
      key: `p:${m.key}`,
      day: m.day,
      rank: 2,
      kind: u.kinds.poster,
      title: m.card.title,
      detail: m.sent ? u.sent : '',
      amount: '',
      open: m.card,
    });
  }

  const byId = new Map<number, Order>(data.orders.map((o) => [o.id, o]));
  data.ledger.forEach((e, i) => {
    if (e.kind !== 'in') return;
    const order = e.orderId !== undefined ? byId.get(e.orderId) : undefined;
    const customer = order?.customer ?? e.note;
    const balance = order
      ? data.orders.filter((o) => customerKey(o.customer) === customerKey(order.customer)).reduce((sum, o) => sum + owed(o), 0)
      : 0;
    out.push({
      key: `e:${e.id}:${i}`,
      day: e.date,
      rank: 3,
      kind: u.kinds.paid,
      title: customer,
      detail: order ? itemQty(order, data) : '',
      amount: money(e.amount),
      open: { kind: 'payment', customer, amount: e.amount, balance },
    });
  });

  return out.sort((a, b) => b.day.localeCompare(a.day) || a.rank - b.rank);
}

function Switch({ label, on, onChange }: { label: string; on: boolean; onChange(on: boolean): void }) {
  return (
    <button type="button" className="set-row" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <span>{label}</span>
      <span className="switch" aria-hidden="true" />
    </button>
  );
}

export function History({ st, ctx, open, onClose }: { st: Store; ctx: Ctx; open: boolean; onClose(): void }) {
  const { s, u } = ctx;
  const profile = st.data.profile;
  const [askClear, setAskClear] = useState(false);
  const [tab, setTab] = useState<'work' | 'settings'>('work');
  const closeBtn = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    setAskClear(false);
    setTab('work');
    requestAnimationFrame(() => closeBtn.current?.focus());
  }, [open]);

  const list = open ? attempt(() => entries(st, ctx), []) : [];
  const month = attempt(() => monthTotals(st.data, st.today), { in: 0, out: 0, pending: 0 });
  const yesterday = attempt(() => addDays(st.today, -1), '');
  const dayLabel = (iso: string) => (iso === st.today ? s.today : iso === yesterday ? u.yesterday : day(iso, ctx.lang));

  const pick = (show: Show) => {
    openCard(show);
    onClose();
  };
  const then = (fn: () => void) => () => {
    fn();
    onClose();
  };

  let lastDay = '';
  return (
    <>
      <div className="scrim" data-open={open} onClick={onClose} />
      <aside className="panel" data-open={open} role="dialog" aria-modal="true" aria-label={u.history} inert={!open}>
        <div className="panel-head">
          <h2>{tab === 'work' ? u.history : u.language}</h2>
          <button
            type="button"
            className="panel-close panel-gear"
            aria-label={u.language}
            aria-pressed={tab === 'settings'}
            onClick={() => setTab(tab === 'work' ? 'settings' : 'work')}
          >
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h10M18 7h2M4 17h2M10 17h10" />
              <circle cx="16" cy="7" r="2" />
              <circle cx="8" cy="17" r="2" />
            </svg>
          </button>
          <button type="button" className="panel-close" ref={closeBtn} aria-label={s.close} onClick={onClose}>
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6 6 18" />
            </svg>
          </button>
        </div>
        <div className="panel-body">
          {tab === 'work' ? (
          <>
          {profile ? (
            <button
              type="button"
              className="saved"
              onClick={() => pick(attempt<Card>(() => ledgerCard(st.data, st.today), { kind: 'catalog', items: st.data.items }))}
            >
              <span className="label">{u.monthSaved}</span>
              <span className="saved-figure grad">{money(month.in - month.out)}</span>
              <span className="label">{fill(u.owedLine, { amt: money(month.pending) })}</span>
            </button>
          ) : null}

          {list.length ? (
            list.map((e) => {
              const head = e.day !== lastDay;
              lastDay = e.day;
              return (
                <div key={e.key}>
                  {head ? <p className="day">{dayLabel(e.day)}</p> : null}
                  <button type="button" className="entry" onClick={() => pick(e.open)}>
                    <span className="entry-words">
                      <span className="kind">{e.kind}</span>
                      <span className="entry-title">{e.title}</span>
                      {e.detail ? <span className="label">{e.detail}</span> : null}
                    </span>
                    <span className="entry-amount">{e.amount}</span>
                  </button>
                </div>
              );
            })
          ) : (
            <p className="day">{s.empty}</p>
          )}
          </>
          ) : (
          <div className="settings">
            <div className="set-row set-row--stack">
              <span className="label">{u.language}</span>
              <span className="langs">
                {LANGS.map((l) => (
                  <button type="button" className="pill" key={l} lang={l} aria-pressed={l === st.lang} onClick={() => setLang(l)}>
                    {STRINGS[l].name}
                  </button>
                ))}
              </span>
            </div>
            {profile ? (
              <label className="set-row">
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
            ) : null}
            <Switch label={s.speaker} on={st.speaker} onChange={setSpeaker} />
            <Switch label={u.dark} on={st.theme === 'dark'} onChange={(on) => setTheme(on ? 'dark' : 'light')} />
            <button type="button" className="set-row" onClick={then(() => loadShop('sunita'))}>
              {s.seeSunita}
            </button>
            <button type="button" className="set-row" onClick={then(() => loadShop('rita'))}>
              {s.seeRita}
            </button>
            {askClear ? (
              <div className="set-row set-row--stack" role="alert">
                <span>{s.clear.ask}</span>
                <span className="confirm">
                  <button type="button" className="quiet quiet--alert" onClick={then(clearAll)}>
                    {s.clear.yes}
                  </button>
                  <button type="button" className="quiet" onClick={() => setAskClear(false)}>
                    {s.clear.no}
                  </button>
                </span>
              </div>
            ) : (
              <button type="button" className="set-row" onClick={() => setAskClear(true)}>
                {s.clear.label}
              </button>
            )}
            <button type="button" className="set-row" onClick={() => pick({ kind: 'help' })}>
              {s.whatCan}
            </button>
            {st.brain === 'demo' ? <p className="label demo-note">{s.demo}</p> : null}
          </div>
          )}
        </div>
      </aside>
    </>
  );
}
