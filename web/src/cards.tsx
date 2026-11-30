// The content card: one white card between the wave and the dock, built from whatever the last turn produced.
import { Component, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Card, CardOf, Lang, Order, Profile, State } from '../../shared/types.js';
import { formatDay, formatTime } from '../../shared/dates.js';
import { balanceOf } from '../../shared/select.js';
import { fill, money, type Strings, type Ui } from '../../shared/strings.js';
import { qrDataUrl } from './poster';
import type { Show } from './store';

export type Ctx = {
  s: Strings;
  u: Ui;
  lang: Lang;
  today: string;
  profile: Profile | null;
  data: State;
  /** Her product photo as an object URL, when she has picked one. */
  photoUrl: string | null;
  /** A photo is being made for the poster and there is nothing of hers to show meanwhile. */
  photoWait: boolean;
  /** Sends a sentence as her next message. */
  say(text: string): void;
};

// The shared helpers are pure, but a card should still draw if one of them throws.
export function day(iso: string, lang: Lang, today?: string): string {
  try {
    return formatDay(iso, lang, today);
  } catch {
    return iso;
  }
}
function time(hhmm: string, lang: Lang): string {
  try {
    return formatTime(hhmm, lang);
  } catch {
    return hhmm;
  }
}
export function owed(order: Order): number {
  try {
    return balanceOf(order);
  } catch {
    return order.status === 'cancelled' ? 0 : Math.max(0, order.total - order.paid);
  }
}

/** "आम का अचार · 10 जार", or the name alone for a single piece or visit. */
export function itemQty(o: Order, data: State): string {
  if (o.qty <= 1) return o.item;
  const unit = data.items.find((i) => i.name === o.item)?.unit;
  return `${o.item} · ${o.qty}${unit ? ` ${unit}` : ''}`;
}

export function orderWhen(o: Order, ctx: Pick<Ctx, 'lang' | 'today'>): string {
  const d = day(o.due, ctx.lang, ctx.today);
  return o.time ? `${d}, ${time(o.time, ctx.lang)}` : d;
}

/** A card that cannot draw must not take the screen down with it. */
export class Boundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  render() {
    return this.state.broken ? null : this.props.children;
  }
}

function Row({ label, value, strong }: { label: ReactNode; value: ReactNode; strong?: boolean }) {
  return (
    <div className="row">
      <span>{label}</span>
      <span className={strong ? 'strong' : undefined}>{value}</span>
    </div>
  );
}
const Rule = () => <div className="rule" />;

type Props<K extends Card['kind']> = { card: CardOf<K>; ctx: Ctx };

function PriceCard({ card, ctx }: Props<'price'>) {
  const { s, u } = ctx;
  const it = card.item;
  const unit = it.unit || s.piece;
  const sheet = it.sheet;
  const costed = !!sheet && sheet.lines.length > 0 && it.unitCost !== undefined;
  return (
    <>
      <div className="card-head">
        <span>{costed && sheet ? `${it.name} · ${sheet.units} ${unit}` : it.name}</span>
        <span className="figure grad">{money(it.price)}</span>
      </div>
      {costed && sheet ? (
        <>
          <Rule />
          <Row label={fill(s.costPer, { unit })} value={money(it.unitCost ?? 0)} />
          <Row label={u.batchProfit} value={money(card.batchProfit)} />
          {sheet.hours > 0 ? <Row label={u.hourEarn} value={money(Math.round(card.perHour))} /> : null}
        </>
      ) : null}
      <p className="card-note">{u.priceHint}</p>
    </>
  );
}

function ServiceCard({ card, ctx }: Props<'service_price'>) {
  const { s } = ctx;
  return (
    <>
      <div className="card-head">
        <span>{card.item.name}</span>
        <span className="figure grad">{money(card.item.price)}</span>
      </div>
      <Rule />
      {card.material > 0 ? <Row label={s.material} value={money(card.material)} /> : null}
      {card.travel > 0 ? <Row label={s.travel} value={money(card.travel)} /> : null}
      <Row label={s.labour} value={`${fill(s.hours, { n: card.hours })} × ${money(card.hourlyRate)}`} />
      <Row label={s.difficulty[card.difficulty]} value="" />
      {card.assumedRate ? <p className="card-note">{fill(s.assumedRate, { amt: money(card.hourlyRate) })}</p> : null}
    </>
  );
}

function OrderCard({ card, ctx }: Props<'order'>) {
  const { s, u } = ctx;
  const o = card.order;
  return (
    <>
      <span className="label">{fill(u.orderNo, { n: String(o.id).padStart(4, '0') })}</span>
      <Row label={u.customer} value={o.customer} strong />
      <Row label={s.material} value={itemQty(o, ctx.data)} />
      <Row label={u.when} value={o.status === 'open' ? orderWhen(o, ctx) : s.status[o.status]} />
      {o.note ? <p className="card-note">{o.note}</p> : null}
      <Rule />
      <Row label={u.total} value={money(o.total)} />
      {o.paid > 0 ? <Row label={card.balance > 0 ? s.advance : s.received} value={money(o.paid)} /> : null}
      {o.status !== 'cancelled' ? <Row label={s.balance} value={money(card.balance)} strong /> : null}
    </>
  );
}

function PaymentCard({ card, ctx }: Props<'payment'>) {
  const { s, u } = ctx;
  return (
    <>
      <span className="label">{u.kinds.paid}</span>
      <Row label={u.customer} value={card.customer} strong />
      <Row label={s.received} value={money(card.amount)} />
      <Rule />
      <Row label={s.balance} value={money(card.balance)} strong />
    </>
  );
}

function Slot({ o, ctx }: { o: Order; ctx: Ctx }) {
  const { s } = ctx;
  const bal = owed(o);
  const detail = [itemQty(o, ctx.data), o.hours ? fill(s.hours, { n: o.hours }) : ''].filter(Boolean).join(' · ');
  return (
    <div className="slot">
      {o.time ? <span className="slot-time">{time(o.time, ctx.lang)}</span> : null}
      <span className="slot-who">
        <span>{o.customer}</span>
        <span className="label">{detail}</span>
      </span>
      <span className="slot-amount">{bal > 0 ? fill(s.owes, { amt: money(bal) }) : o.paid > 0 ? s.paidUp : money(o.total)}</span>
    </div>
  );
}

function TodayCard({ card, ctx }: Props<'today'>) {
  const { s, lang, today } = ctx;
  const all = [...card.due, ...card.upcoming];
  if (!all.length) return <p className="card-empty">{s.emptyToday}</p>;
  const days: { iso: string; orders: Order[] }[] = [];
  for (const o of all) {
    // Anything overdue sits with today's work.
    const iso = o.due < card.date ? card.date : o.due;
    const group = days.find((d) => d.iso === iso);
    if (group) group.orders.push(o);
    else days.push({ iso, orders: [o] });
  }
  return (
    <>
      {days.map((d, i) => (
        <div className="stack" key={d.iso}>
          {i > 0 ? <Rule /> : null}
          <span className="label">{day(d.iso, lang, today)}</span>
          {d.orders.map((o) => (
            <Slot key={o.id} o={o} ctx={ctx} />
          ))}
        </div>
      ))}
    </>
  );
}

function LedgerCard({ card, ctx }: Props<'ledger'>) {
  const { s } = ctx;
  return (
    <>
      <Row label={s.cameIn} value={money(card.in)} />
      <Row label={s.spent} value={money(card.out)} />
      <Rule />
      <Row label={s.saved} value={money(card.saved)} strong />
    </>
  );
}

/** Second card under the month's account: who still owes, straight from her orders. */
function OwedCard({ ctx }: { ctx: Ctx }) {
  const owing = ctx.data.orders.filter((o) => owed(o) > 0).sort((a, b) => a.due.localeCompare(b.due));
  if (!owing.length) return null;
  return (
    <section className="card">
      <span className="label">{ctx.u.whoOwes}</span>
      {owing.slice(0, 6).map((o) => (
        <Row key={o.id} label={`${o.customer} · ${day(o.due, ctx.lang, ctx.today)}`} value={money(owed(o))} />
      ))}
    </section>
  );
}

function CatalogCard({ card, ctx }: Props<'catalog'>) {
  const { s, profile } = ctx;
  return (
    <>
      <span className="card-title">{profile?.name ?? s.priceList}</span>
      {profile ? <span className="label">{[profile.town, profile.work].filter(Boolean).join(' · ')}</span> : null}
      <Rule />
      {card.items.length ? (
        card.items.map((it) => <Row key={it.id} label={it.unit ? `${it.name} · ${it.unit}` : it.name} value={money(it.price)} />)
      ) : (
        <p className="card-empty">{s.empty}</p>
      )}
    </>
  );
}

function CustomersCard({ card, ctx }: Props<'customers'>) {
  const { s } = ctx;
  return (
    <>
      <span className="label">{s.customers}</span>
      {card.rows.length ? (
        card.rows.map((r) => (
          <Row
            key={r.name}
            label={`${r.name} · ${fill(s.nOrders, { n: r.orders })}`}
            value={r.balance > 0 ? fill(s.owes, { amt: money(r.balance) }) : s.paidUp}
          />
        ))
      ) : (
        <p className="card-empty">{s.empty}</p>
      )}
    </>
  );
}

function Qr({ ctx }: { ctx: Ctx }) {
  const { profile } = ctx;
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    setSrc(null);
    if (profile) void qrDataUrl(profile).then((url) => current && setSrc(url));
    return () => {
      current = false;
    };
  }, [profile?.upi, profile?.name]);
  if (!src) return null;
  return (
    <div className="qr">
      <img src={src} alt="UPI QR" width={84} height={84} />
      {ctx.u.scanPay}
    </div>
  );
}

const TEXTURE = '/texture-glow-landscape.jpg';

/** The poster's photo frame. A new picture fades in over the one before it. */
function PosterPhoto({ src, wait }: { src: string; wait: boolean }) {
  const last = useRef(src);
  const under = last.current;
  useEffect(() => {
    last.current = src;
  }, [src]);
  return (
    <div className="poster-photo" data-wait={wait || undefined} style={{ backgroundImage: 'url("' + under + '")' }}>
      <img key={src} src={src} alt="" />
    </div>
  );
}

function PosterCard({ card, ctx }: Props<'poster'>) {
  const { profile } = ctx;
  if (card.variant === 'rate_card') {
    const items = card.items ?? [];
    return (
      <>
        <span className="card-title">{profile?.name || card.title}</span>
        <span className="label">{[profile?.town, card.title || profile?.work].filter(Boolean).join(' · ')}</span>
        <Rule />
        {items.map((it) => (
          <Row key={it.id} label={it.unit ? `${it.name} · ${it.unit}` : it.name} value={money(it.price)} />
        ))}
        {card.lines[0] ? <p className="card-note">{card.lines[0]}</p> : null}
        <Qr ctx={ctx} />
      </>
    );
  }
  return (
    <>
      <PosterPhoto src={ctx.photoUrl ?? TEXTURE} wait={ctx.photoWait} />
      {ctx.photoWait ? <span className="label">{ctx.u.photoMaking}</span> : null}
      <div className="poster-body">
        <div className="poster-words">
          <span className="poster-title">{card.title}</span>
          {card.lines.length || card.lineEn ? (
            <span className="poster-lines">
              {card.lines.slice(0, 2).map((l, i) => (
                <span key={i}>{l}</span>
              ))}
              {card.lineEn ? <span lang="en">{card.lineEn}</span> : null}
            </span>
          ) : null}
          {card.price !== undefined ? (
            <span className="poster-price">
              <span className="grad">{money(card.price)}</span>
              {card.unit ? <span className="label"> / {card.unit}</span> : null}
            </span>
          ) : null}
          {profile ? <span className="label">{[profile.name, profile.town].filter(Boolean).join(' · ')}</span> : null}
        </div>
        <Qr ctx={ctx} />
      </div>
    </>
  );
}

function MessageCard({ card, ctx }: Props<'message'>) {
  return (
    <>
      <span className="label">{card.to}</span>
      <p className="message">{card.text}</p>
      <p className="card-note">{ctx.u.sendHint}</p>
    </>
  );
}

// Links come from the server; only plain web addresses are allowed through.
const safeUrl = (url: string) => (/^https:\/\//i.test(url) ? url : undefined);

function LinksCard({ card, ctx }: Props<'links'>) {
  const { s, u } = ctx;
  const links = [
    { href: safeUrl(card.youtube), title: u.video, sub: fill(u.opensOn, { site: 'YouTube' }) },
    { href: safeUrl(card.images), title: s.links.images, sub: fill(u.opensOn, { site: 'Google Images' }) },
  ];
  return (
    <>
      <span className="label">{card.query}</span>
      {links.map((l) =>
        l.href ? (
          <a className="link-row" key={l.title} href={l.href} target="_blank" rel="noopener noreferrer">
            <span className="link-words">
              <span>{l.title}</span>
              <span className="label">{l.sub}</span>
            </span>
            <span aria-hidden="true">→</span>
          </a>
        ) : null,
      )}
    </>
  );
}

/** What Saathi can do: six abilities, each with a sentence that sends itself when tapped. */
function HelpCard({ ctx }: { ctx: Ctx }) {
  return (
    <>
      {ctx.s.abilities.map((a) => (
        <button type="button" className="link-row" key={a.name} onClick={() => ctx.say(a.example)}>
          <span className="link-words">
            <span>{a.name}</span>
            <span className="label">“{a.example}”</span>
          </span>
        </button>
      ))}
    </>
  );
}

function body(show: Show, ctx: Ctx): ReactNode {
  switch (show.kind) {
    case 'price':
      return <PriceCard card={show} ctx={ctx} />;
    case 'service_price':
      return <ServiceCard card={show} ctx={ctx} />;
    case 'order':
      return <OrderCard card={show} ctx={ctx} />;
    case 'payment':
      return <PaymentCard card={show} ctx={ctx} />;
    case 'today':
      return <TodayCard card={show} ctx={ctx} />;
    case 'ledger':
      return <LedgerCard card={show} ctx={ctx} />;
    case 'catalog':
      return <CatalogCard card={show} ctx={ctx} />;
    case 'customers':
      return <CustomersCard card={show} ctx={ctx} />;
    case 'poster':
      return <PosterCard card={show} ctx={ctx} />;
    case 'message':
      return <MessageCard card={show} ctx={ctx} />;
    case 'links':
      return <LinksCard card={show} ctx={ctx} />;
    case 'help':
      return <HelpCard ctx={ctx} />;
    default:
      return null;
  }
}

/** One white card per kind. `onUndo` adds the quiet "take it back" button to the card that wrote. */
export function CardView({ show, ctx, onUndo }: { show: Show; ctx: Ctx; onUndo?: () => void }) {
  return (
    <Boundary>
      <section className="card" data-kind={show.kind}>
        {body(show, ctx)}
        {onUndo ? (
          <button type="button" className="quiet" onClick={onUndo}>
            {ctx.s.undo}
          </button>
        ) : null}
      </section>
      {show.kind === 'ledger' ? <OwedCard ctx={ctx} /> : null}
    </Boundary>
  );
}

/** The card as plain text for WhatsApp. Null for a poster (that goes as a picture) and for cards that are not sent. */
export function shareText(card: Card, ctx: Ctx): string | null {
  const { s, u, profile } = ctx;
  const from = profile ? [profile.name, profile.town].filter(Boolean).join(', ') : '';
  const lines = (rows: (string | false | null | undefined)[]) => rows.filter(Boolean).join('\n');
  switch (card.kind) {
    case 'order': {
      const o = card.order;
      return lines([
        fill(u.orderNo, { n: String(o.id).padStart(4, '0') }),
        `${u.customer}: ${o.customer}`,
        `${s.material}: ${itemQty(o, ctx.data)}`,
        `${u.when}: ${orderWhen(o, ctx)}`,
        `${u.total}: ${money(o.total)}`,
        o.paid > 0 && `${card.balance > 0 ? s.advance : s.received}: ${money(o.paid)}`,
        `${s.balance}: ${money(card.balance)}`,
        from && `\n${from}`,
      ]);
    }
    case 'payment':
      return lines([
        `${card.customer}: ${s.received} ${money(card.amount)}`,
        `${s.balance}: ${money(card.balance)}`,
        from && `\n${from}`,
      ]);
    case 'catalog':
      return lines([
        from,
        profile?.work,
        '',
        ...card.items.map((it) => `${it.name}${it.unit ? ` (${it.unit})` : ''}: ${money(it.price)}`),
        profile?.upi ? `\nUPI: ${profile.upi}` : '',
      ]);
    case 'message':
      return card.text;
    default:
      return null;
  }
}

/** One line to go with the poster picture. */
export function posterCaption(card: CardOf<'poster'>, profile: Profile | null): string {
  return [
    card.title,
    card.price !== undefined ? `${money(card.price)}${card.unit ? ` / ${card.unit}` : ''}` : '',
    profile ? [profile.name, profile.town].filter(Boolean).join(', ') : '',
  ]
    .filter(Boolean)
    .join(' · ');
}
