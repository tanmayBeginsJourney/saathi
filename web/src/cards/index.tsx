import type { Card } from '../../../shared/types.js';
import { HelpSlip } from './Help';
import { CatalogSlip, CustomersSlip, LedgerSlip } from './Lists';
import { OrderSlip, PaymentSlip } from './Order';
import { PosterSlip } from './Poster';
import { PriceSlip, ServiceSlip } from './Price';
import { LinksSlip, MessageSlip } from './Share';
import { TodaySlip } from './Today';
import { Boundary, type Ctx } from './parts';

export { Boundary, CatalogSlip, CustomersSlip, HelpSlip, TodaySlip };
export type { Ctx };

/** One slip per card kind. */
export function CardSlip({ card, ctx, onUndo }: { card: Card; ctx: Ctx; onUndo?: () => void }) {
  switch (card.kind) {
    case 'price':
      return <PriceSlip card={card} ctx={ctx} onUndo={onUndo} />;
    case 'service_price':
      return <ServiceSlip card={card} ctx={ctx} onUndo={onUndo} />;
    case 'order':
      return <OrderSlip card={card} ctx={ctx} onUndo={onUndo} />;
    case 'payment':
      return <PaymentSlip card={card} ctx={ctx} onUndo={onUndo} />;
    case 'today':
      return <TodaySlip card={card} ctx={ctx} onUndo={onUndo} />;
    case 'ledger':
      return <LedgerSlip card={card} ctx={ctx} onUndo={onUndo} />;
    case 'catalog':
      return <CatalogSlip card={card} ctx={ctx} onUndo={onUndo} />;
    case 'customers':
      return <CustomersSlip card={card} ctx={ctx} onUndo={onUndo} />;
    case 'poster':
      return <PosterSlip card={card} ctx={ctx} onUndo={onUndo} />;
    case 'message':
      return <MessageSlip card={card} ctx={ctx} onUndo={onUndo} />;
    case 'links':
      return <LinksSlip card={card} ctx={ctx} onUndo={onUndo} />;
    default:
      return null;
  }
}
