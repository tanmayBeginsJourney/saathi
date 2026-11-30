import { describe, expect, it } from 'vitest';
import type { State } from '../shared/types.js';
import { EMPTY_STATE } from '../shared/types.js';
import { seedShop } from '../shared/seed.js';
import { balanceOf, catalogCard, customersCard, insights, ledgerCard, monthTotals, todayCard } from '../shared/select.js';

const TODAY = '2026-11-30'; // a Monday

describe('select on the seed', () => {
  const s = seedShop('sunita', TODAY);

  it('totals the month and what is pending', () => {
    expect(monthTotals(s, TODAY)).toEqual({ in: 320, out: 1200, pending: 400 });
  });
  it('builds the today card', () => {
    const c = todayCard(s, TODAY);
    expect(c.due.map((o) => o.customer)).toEqual(['मीना']);
    expect(c.upcoming.map((o) => o.customer)).toEqual(['गुप्ता जी', 'शर्मा आंटी']);
    expect(c.upcoming[1].due).toBe('2026-12-05');
    expect(c.month).toEqual({ in: 320, out: 1200, pending: 400 });
  });
  it('builds the ledger, customers and catalog cards', () => {
    const l = ledgerCard(s, TODAY);
    expect(l).toMatchObject({ month: '2026-11', in: 320, out: 1200, saved: -880, pending: 400 });
    expect(l.entries).toHaveLength(3);
    const c = customersCard(s);
    expect(c.rows).toHaveLength(3);
    expect(c.rows.find((r) => r.name === 'शर्मा आंटी')).toMatchObject({ orders: 1, paid: 200, balance: 200 });
    expect(c.rows.find((r) => r.name === 'मीना')?.balance).toBe(0);
    expect(catalogCard(s).items).toHaveLength(1);
  });
  it('keeps the batch cost inside the month on the 1st and 2nd', () => {
    const early = seedShop('sunita', '2026-12-02');
    expect(monthTotals(early, '2026-12-02').out).toBe(1200);
  });
  it('seeds the service shop with a Friday appointment', () => {
    const r = seedShop('rita', TODAY);
    expect(r.profile?.kind).toBe('service');
    expect(r.items.map((i) => i.price)).toEqual([30, 30, 300, 2000]);
    expect(r.orders[0]).toMatchObject({ customer: 'कविता', due: '2026-12-04', time: '14:00', total: 300, paid: 0 });
    expect(insights(r, TODAY)).toEqual([]);
  });
  it('groups customers by name, trimmed and case-insensitive, and ignores cancelled orders', () => {
    const st: State = {
      ...EMPTY_STATE,
      orders: [
        { id: 1, customer: 'Meena', item: 'x', qty: 1, due: TODAY, total: 100, paid: 0, status: 'open' },
        { id: 2, customer: ' meena ', item: 'x', qty: 1, due: TODAY, total: 50, paid: 50, status: 'delivered' },
        { id: 3, customer: 'MEENA', item: 'x', qty: 1, due: TODAY, total: 70, paid: 0, status: 'cancelled' },
      ],
    };
    expect(customersCard(st).rows).toEqual([{ name: 'Meena', orders: 2, paid: 50, balance: 100 }]);
    expect(balanceOf(st.orders[2])).toBe(0);
  });
});

describe('insights', () => {
  const item = (price: number, hours: number) => ({
    id: 'laddu',
    name: 'लड्डू',
    unit: 'डिब्बा',
    price,
    unitCost: 50,
    sheet: { units: 10, hours, marginPct: 30, lines: [{ label: 'सामान', amount: 500 }] },
  });
  const order = (due: string, paid: number) => ({ id: 1, customer: 'रेखा', item: 'लड्डू', qty: 2, due, total: 130, paid, status: 'open' as const });

  it('flags an item priced under its cost', () => {
    const s: State = { ...EMPTY_STATE, items: [item(45, 2)] };
    expect(insights(s, TODAY)).toEqual([{ type: 'below_cost', item: 'लड्डू', price: 45, unitCost: 50 }]);
  });
  it('flags a batch earning under 50 an hour', () => {
    const s: State = { ...EMPTY_STATE, items: [item(65, 4)] }; // 15 x 10 / 4
    expect(insights(s, TODAY)).toEqual([{ type: 'low_hourly', item: 'लड्डू', perHour: 37.5 }]);
    expect(insights({ ...EMPTY_STATE, items: [item(65, 2)] }, TODAY)).toEqual([]);
  });
  it('flags a balance on an order due more than 14 days ago', () => {
    const s: State = { ...EMPTY_STATE, orders: [order('2026-11-10', 30)] };
    expect(insights(s, TODAY)).toEqual([{ type: 'old_balance', customer: 'रेखा', amount: 100, days: 20 }]);
    expect(insights({ ...EMPTY_STATE, orders: [order('2026-11-16', 30)] }, TODAY)).toEqual([]);
  });
  it('flags an order due today with a balance', () => {
    const s: State = { ...EMPTY_STATE, orders: [order(TODAY, 30)] };
    expect(insights(s, TODAY)).toEqual([{ type: 'due_today_unpaid', customer: 'रेखा', amount: 100 }]);
  });
  it('returns at most three', () => {
    const s: State = {
      ...EMPTY_STATE,
      items: [item(45, 2)],
      orders: [order(TODAY, 0), { ...order('2026-11-01', 0), id: 2 }, { ...order('2026-11-02', 0), id: 3 }, { ...order('2026-11-03', 0), id: 4 }],
    };
    const out = insights(s, TODAY);
    expect(out).toHaveLength(3);
    expect(out.map((i) => i.type)).toEqual(['below_cost', 'due_today_unpaid', 'old_balance']);
  });
});
