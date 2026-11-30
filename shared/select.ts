// Pure selectors over State. The browser builds the home screen from these with no model call.
import type { CardOf, Insight, Item, Order, State } from './types.js';
import { addDays, diffDays } from './dates.js';
import { profitAt } from './pricing.js';

export function balanceOf(order: Order): number {
  if (order.status === 'cancelled') return 0;
  return Math.max(0, order.total - order.paid);
}

/** Customers are derived from orders by name: trimmed, case-insensitive. */
export function customerKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
}

function byDue(a: Order, b: Order): number {
  return a.due.localeCompare(b.due) || (a.time ?? '99').localeCompare(b.time ?? '99') || a.id - b.id;
}

export function monthTotals(state: State, today: string): { in: number; out: number; pending: number } {
  const month = today.slice(0, 7);
  let inn = 0;
  let out = 0;
  for (const e of state.ledger) {
    if (e.date.slice(0, 7) !== month) continue;
    if (e.kind === 'in') inn += e.amount;
    else out += e.amount;
  }
  const pending = state.orders.reduce((s, o) => s + balanceOf(o), 0);
  return { in: inn, out, pending };
}

/** `days` = how far ahead `upcoming` looks (default 7). Overdue open orders count as due. */
export function todayCard(state: State, today: string, days = 7): CardOf<'today'> {
  const open = state.orders.filter((o) => o.status === 'open');
  const last = addDays(today, days);
  return {
    kind: 'today',
    date: today,
    due: open.filter((o) => o.due <= today).sort(byDue),
    upcoming: open.filter((o) => o.due > today && o.due <= last).sort(byDue),
    month: monthTotals(state, today),
  };
}

export function ledgerCard(state: State, today: string): CardOf<'ledger'> {
  const month = today.slice(0, 7);
  const t = monthTotals(state, today);
  const entries = state.ledger
    .map((e, i) => ({ e, i }))
    .filter((x) => x.e.date.slice(0, 7) === month)
    .sort((a, b) => b.e.date.localeCompare(a.e.date) || b.i - a.i)
    .map((x) => x.e);
  return { kind: 'ledger', month, in: t.in, out: t.out, saved: t.in - t.out, pending: t.pending, entries };
}

export function customersCard(state: State): CardOf<'customers'> {
  const rows = new Map<string, { name: string; orders: number; paid: number; balance: number }>();
  for (const o of state.orders) {
    if (o.status === 'cancelled') continue;
    const key = customerKey(o.customer);
    const row = rows.get(key) ?? { name: o.customer.trim(), orders: 0, paid: 0, balance: 0 };
    row.orders += 1;
    row.paid += o.paid;
    row.balance += balanceOf(o);
    rows.set(key, row);
  }
  return {
    kind: 'customers',
    rows: [...rows.values()].sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name)),
  };
}

export function catalogCard(state: State): CardOf<'catalog'> {
  return { kind: 'catalog', items: state.items };
}

/** A batch that was costed line by line (as opposed to a service or a bare rate-card line). */
export function isCosted(item: Item): boolean {
  return !!item.sheet && item.sheet.lines.length > 0 && item.sheet.units > 0 && item.unitCost !== undefined;
}

export function perHourOf(item: Item): number | null {
  if (!isCosted(item) || !item.sheet || item.sheet.hours <= 0) return null;
  return profitAt(item.unitCost ?? 0, item.price, item.sheet.units, item.sheet.hours).perHour;
}

export const LOW_HOURLY = 50;
export const OLD_BALANCE_DAYS = 14;

/** At most three flags the model may voice. The only source of advice about her numbers. */
export function insights(state: State, today: string): Insight[] {
  const out: Insight[] = [];
  for (const it of state.items) {
    if (it.unitCost !== undefined && it.price < it.unitCost) {
      out.push({ type: 'below_cost', item: it.name, price: it.price, unitCost: it.unitCost });
    }
  }
  for (const o of state.orders) {
    const bal = balanceOf(o);
    if (bal > 0 && o.status === 'open' && o.due === today) {
      out.push({ type: 'due_today_unpaid', customer: o.customer, amount: bal });
    }
  }
  const old = state.orders
    .filter((o) => balanceOf(o) > 0 && diffDays(today, o.due) > OLD_BALANCE_DAYS)
    .sort((a, b) => a.due.localeCompare(b.due));
  for (const o of old) {
    out.push({ type: 'old_balance', customer: o.customer, amount: balanceOf(o), days: diffDays(today, o.due) });
  }
  for (const it of state.items) {
    const ph = perHourOf(it);
    if (ph !== null && ph < LOW_HOURLY && !(it.unitCost !== undefined && it.price < it.unitCost)) {
      out.push({ type: 'low_hourly', item: it.name, perHour: ph });
    }
  }
  // One of each kind first, so a long list of one kind cannot hide the others.
  const seen = new Set<string>();
  const first = out.filter((i) => (seen.has(i.type) ? false : (seen.add(i.type), true)));
  const rest = out.filter((i) => !first.includes(i));
  return [...first, ...rest].slice(0, 3);
}
