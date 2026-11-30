import type { CardOf } from '../../../shared/types.js';
import { Slip, type Ctx } from './parts';

export function MessageSlip({ card, ctx, onUndo }: { card: CardOf<'message'>; ctx: Ctx; onUndo?: () => void }) {
  const { s } = ctx;
  return (
    <Slip
      kind="message"
      title={card.to}
      onUndo={onUndo}
      undoLabel={s.undo}
      actions={
        <button
          type="button"
          className="btn btn--wa"
          onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(card.text)}`, '_blank', 'noopener')}
        >
          {s.sendWa}
        </button>
      }
    >
      <blockquote className="message-text">{card.text}</blockquote>
    </Slip>
  );
}

// Links come from the server; only plain web addresses are allowed through.
const safeUrl = (url: string) => (/^https:\/\//i.test(url) ? url : undefined);

export function LinksSlip({ card, ctx, onUndo }: { card: CardOf<'links'>; ctx: Ctx; onUndo?: () => void }) {
  const { s } = ctx;
  return (
    <Slip
      kind="links"
      title={card.query}
      onUndo={onUndo}
      undoLabel={s.undo}
      actions={
        <>
          <a className="btn btn--ghost" href={safeUrl(card.youtube)} target="_blank" rel="noopener noreferrer">
            {s.links.youtube}
          </a>
          <a className="btn btn--ghost" href={safeUrl(card.images)} target="_blank" rel="noopener noreferrer">
            {s.links.images}
          </a>
        </>
      }
    />
  );
}
