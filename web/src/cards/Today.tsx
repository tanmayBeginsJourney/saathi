import type { CardOf, Order } from '../../../shared/types.js';
import { fill, money } from '../../../shared/strings.js';
import { Row, Slip, day, itemQty, owed, time, type Ctx } from './parts';

function OrderRow({ o, ctx, dated }: { o: Order; ctx: Ctx; dated: boolean }) {
  const { s, lang, today } = ctx;
  const bal = owed(o);
  const when = [dated || o.due !== today ? day(o.due, lang, today) : '', o.time ? time(o.time, lang) : '']
    .filter(Boolean)
    .join(', ');
  return (
    <Row
      label={o.customer}
      note={[itemQty(o), when].filter(Boolean).join(' · ')}
      flash={ctx.flash?.includes(`o:${o.id}`)}
      value={
        bal > 0 ? (
          <span className="tag tag--due">{fill(s.owes, { amt: money(bal) })}</span>
        ) : (
          <span className="tag tag--ok">{s.paidUp}</span>
        )
      }
    />
  );
}

export function TodaySlip({ card, ctx, onUndo }: { card: CardOf<'today'>; ctx: Ctx; onUndo?: () => void }) {
  const { s, lang } = ctx;
  return (
    <Slip kind="today" title={s.today} meta={day(card.date, lang)} onUndo={onUndo} undoLabel={s.undo}>
      {card.due.length ? (
        <dl className="rows">
          {card.due.map((o) => (
            <OrderRow key={o.id} o={o} ctx={ctx} dated={false} />
          ))}
        </dl>
      ) : (
        <p className="slip-empty">{s.emptyToday}</p>
      )}
      {card.upcoming.length ? (
        <>
          <h4 className="slip-sub">{s.upcoming}</h4>
          <dl className="rows">
            {card.upcoming.map((o) => (
              <OrderRow key={o.id} o={o} ctx={ctx} dated />
            ))}
          </dl>
        </>
      ) : null}
    </Slip>
  );
}
