import type { CardOf } from '../../../shared/types.js';
import { fill, money } from '../../../shared/strings.js';
import { Row, Slip, day, itemQty, time, type Ctx } from './parts';

export function OrderSlip({ card, ctx, onUndo }: { card: CardOf<'order'>; ctx: Ctx; onUndo?: () => void }) {
  const { s, lang, today } = ctx;
  const o = card.order;
  const when = o.time
    ? `${day(o.due, lang, today)}, ${time(o.time, lang)}`
    : fill(s.dueBy, { day: day(o.due, lang, today) });
  return (
    <Slip
      kind="order"
      title={o.customer}
      meta={o.status === 'open' ? when : s.status[o.status]}
      onUndo={onUndo}
      undoLabel={s.undo}
    >
      <dl className="rows">
        <Row label={itemQty(o)} note={o.note} value={money(o.total)} />
        {o.paid > 0 ? (
          <Row mod="ok" label={card.balance > 0 ? s.advance : s.received} value={money(o.paid)} />
        ) : null}
        {o.status !== 'cancelled' ? (
          <Row mod={card.balance > 0 ? 'due' : 'ok'} label={s.balance} value={money(card.balance)} />
        ) : null}
      </dl>
    </Slip>
  );
}

export function PaymentSlip({ card, ctx, onUndo }: { card: CardOf<'payment'>; ctx: Ctx; onUndo?: () => void }) {
  const { s } = ctx;
  return (
    <Slip kind="payment" title={card.customer} onUndo={onUndo} undoLabel={s.undo}>
      <dl className="rows">
        <Row mod="ok" label={s.received} value={money(card.amount)} />
        <Row mod={card.balance > 0 ? 'due' : 'ok'} label={s.balance} value={money(card.balance)} />
      </dl>
    </Slip>
  );
}
