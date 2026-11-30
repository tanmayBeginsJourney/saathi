// Shared pieces every slip is built from.
import { Component, type ReactNode } from 'react';
import type { Lang, Order, Profile } from '../../../shared/types.js';
import { formatDay, formatMonth, formatTime } from '../../../shared/dates.js';
import { balanceOf } from '../../../shared/select.js';
import type { Strings } from '../../../shared/strings.js';
import type { NoteKey } from '../store';

export type Ctx = {
  s: Strings;
  lang: Lang;
  today: string;
  profile: Profile | null;
  /** Keys of rows that changed in the last turn (book only). */
  flash?: string[];
  /** Sends a sentence as her next message. */
  say(text: string): void;
  /** Shows a short line above the composer. */
  note(key: NoteKey): void;
};

export type SlipProps = {
  kind: string;
  title: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  onUndo?: () => void;
  undoLabel: string;
  children?: ReactNode;
};

export function Slip({ kind, title, meta, actions, onUndo, undoLabel, children }: SlipProps) {
  return (
    <div className={`slip slip--${kind}`}>
      <header className="slip-hd">
        <h3>{title}</h3>
        {meta ? <span className="slip-meta">{meta}</span> : null}
      </header>
      {children}
      {actions || onUndo ? (
        <footer className="slip-ft">
          {actions}
          {onUndo ? (
            <button type="button" className="undo" onClick={onUndo}>
              {undoLabel}
            </button>
          ) : null}
        </footer>
      ) : null}
    </div>
  );
}

export function Row(props: {
  label: ReactNode;
  note?: string;
  value: ReactNode;
  mod?: 'total' | 'ok' | 'due';
  flash?: boolean;
}) {
  return (
    <div className={props.mod ? `row row--${props.mod}` : 'row'} data-flash={props.flash ? 'true' : undefined}>
      <dt>
        {props.note ? (
          // One inline run, so the name and its note wrap together ahead of the dotted leader.
          <span>
            {props.label} <span className="row-note">· {props.note}</span>
          </span>
        ) : (
          props.label
        )}
      </dt>
      <dd>{props.value}</dd>
    </div>
  );
}

/** A slip that cannot draw must not take the thread down with it. */
export class Boundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() {
    return { broken: true };
  }
  render() {
    return this.state.broken ? null : this.props.children;
  }
}

// The shared helpers are pure, but a slip should still draw if one of them throws.
export function day(iso: string, lang: Lang, today?: string): string {
  try {
    return formatDay(iso, lang, today);
  } catch {
    return iso;
  }
}
export function month(iso: string, lang: Lang): string {
  try {
    return formatMonth(iso, lang);
  } catch {
    return iso;
  }
}
export function time(hhmm: string, lang: Lang): string {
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

/** "आम का अचार × 10", or the name alone for a single piece or visit. */
export const itemQty = (o: Order) => (o.qty > 1 ? `${o.item} × ${o.qty}` : o.item);
