import type { CardOf } from '../../../shared/types.js';
import { fill, money } from '../../../shared/strings.js';
import { customerKey } from '../store';
import { Row, Slip, day, month, type Ctx } from './parts';

type Props<K extends 'ledger' | 'catalog' | 'customers'> = { card: CardOf<K>; ctx: Ctx; onUndo?: () => void };

const NEWEST = 6;

export function LedgerSlip({ card, ctx, onUndo }: Props<'ledger'>) {
  const { s, lang, today } = ctx;
  return (
    <Slip kind="ledger" title={s.monthAccount} meta={month(card.month, lang)} onUndo={onUndo} undoLabel={s.undo}>
      <dl className="rows">
        {card.entries.slice(0, NEWEST).map((e) => (
          <Row
            key={e.id}
            label={e.note}
            note={day(e.date, lang, today)}
            value={`${e.kind === 'in' ? '+' : '−'}${money(e.amount)}`}
          />
        ))}
        <Row mod="ok" label={s.cameIn} value={money(card.in)} />
        <Row label={s.spent} value={money(card.out)} />
        <Row mod="due" label={s.stillOwed} value={money(card.pending)} />
      </dl>
      <div className="figure">
        <span className="figure-label">{s.saved}</span>
        <span className="sticker">{money(card.saved)}</span>
      </div>
    </Slip>
  );
}

export function CatalogSlip({ card, ctx, onUndo }: Props<'catalog'>) {
  const { s } = ctx;
  return (
    <Slip kind="catalog" title={s.priceList} onUndo={onUndo} undoLabel={s.undo}>
      {card.items.length ? (
        <dl className="rows">
          {card.items.map((it) => (
            <Row
              key={it.id}
              label={it.name}
              note={it.unit || undefined}
              value={money(it.price)}
              flash={ctx.flash?.includes(`i:${it.id}`)}
            />
          ))}
        </dl>
      ) : (
        <p className="slip-empty">{s.empty}</p>
      )}
    </Slip>
  );
}

export function CustomersSlip({ card, ctx, onUndo }: Props<'customers'>) {
  const { s } = ctx;
  return (
    <Slip kind="customers" title={s.customers} onUndo={onUndo} undoLabel={s.undo}>
      {card.rows.length ? (
        <dl className="rows">
          {card.rows.map((r) => (
            <Row
              key={r.name}
              label={r.name}
              note={fill(s.nOrders, { n: r.orders })}
              flash={ctx.flash?.includes(`c:${customerKey(r.name)}`)}
              value={
                r.balance > 0 ? (
                  <span className="tag tag--due">{fill(s.owes, { amt: money(r.balance) })}</span>
                ) : (
                  <span className="tag tag--ok">{s.paidUp}</span>
                )
              }
            />
          ))}
        </dl>
      ) : (
        <p className="slip-empty">{s.empty}</p>
      )}
    </Slip>
  );
}
