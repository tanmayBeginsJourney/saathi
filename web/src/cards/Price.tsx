import type { CardOf } from '../../../shared/types.js';
import { fill, money } from '../../../shared/strings.js';
import { Row, Slip, type Ctx } from './parts';

type Props<K extends 'price' | 'service_price'> = { card: CardOf<K>; ctx: Ctx; onUndo?: () => void };

export function PriceSlip({ card, ctx, onUndo }: Props<'price'>) {
  const { s } = ctx;
  const it = card.item;
  const unit = it.unit || s.piece;
  const sheet = it.sheet;
  const costed = !!sheet && sheet.lines.length > 0 && it.unitCost !== undefined;
  return (
    <Slip
      kind="price"
      title={it.name}
      meta={costed && sheet ? `${sheet.units} ${unit}` : undefined}
      onUndo={onUndo}
      undoLabel={s.undo}
    >
      {costed && sheet ? (
        <dl className="rows">
          {sheet.lines.map((line, i) => (
            <Row key={i} label={line.label} value={money(line.amount)} />
          ))}
          <Row mod="total" label={fill(s.costPer, { unit })} value={money(it.unitCost ?? 0)} />
        </dl>
      ) : null}
      <div className="figure">
        <span className="figure-label">{s.sellPrice}</span>
        <span className="sticker">{money(it.price)}</span>
        {costed && sheet ? (
          <ul className="figure-notes">
            <li>{fill(s.savedPer, { unit, amt: money(card.profitPerUnit) })}</li>
            {sheet.hours > 0 ? <li>{fill(s.perHour, { amt: money(Math.round(card.perHour)) })}</li> : null}
          </ul>
        ) : null}
      </div>
    </Slip>
  );
}

export function ServiceSlip({ card, ctx, onUndo }: Props<'service_price'>) {
  const { s } = ctx;
  return (
    <Slip
      kind="service"
      title={card.item.name}
      meta={fill(s.hours, { n: card.hours })}
      onUndo={onUndo}
      undoLabel={s.undo}
    >
      <dl className="rows">
        {card.material > 0 ? <Row label={s.material} value={money(card.material)} /> : null}
        {card.travel > 0 ? <Row label={s.travel} value={money(card.travel)} /> : null}
        <Row
          label={s.labour}
          note={s.difficulty[card.difficulty]}
          value={`${fill(s.hours, { n: card.hours })} × ${money(card.hourlyRate)}`}
        />
      </dl>
      <div className="figure">
        <span className="figure-label">{s.price}</span>
        <span className="sticker">{money(card.item.price)}</span>
        {card.assumedRate ? (
          <ul className="figure-notes">
            <li>{fill(s.assumedRate, { amt: money(card.hourlyRate) })}</li>
          </ul>
        ) : null}
      </div>
    </Slip>
  );
}
