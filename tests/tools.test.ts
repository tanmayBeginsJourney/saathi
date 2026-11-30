import { describe, expect, it } from 'vitest';
import type { State } from '../shared/types.js';
import { EMPTY_STATE } from '../shared/types.js';
import { resolveDay, formatDay, formatMonth, formatTime } from '../shared/dates.js';
import { seedShop } from '../shared/seed.js';
import { matchName, runTool, toolDefinitions, TOOLS, type Ctx } from '../server/tools.js';

const TODAY = '2026-11-30'; // a Monday
const ctx: Ctx = { today: TODAY, now: '10:00', lang: 'hi' };
const sunita = () => seedShop('sunita', TODAY);
const rita = () => seedShop('rita', TODAY);
const run = (name: string, state: State, input: unknown, c: Ctx = ctx) => runTool(name, state, input, c);

describe('dates', () => {
  it('resolves saturday to the next Saturday', () => {
    expect(resolveDay('sat', TODAY)).toBe('2026-12-05');
    expect(resolveDay('saturday', TODAY)).toBe('2026-12-05');
  });
  it('never resolves a weekday to today', () => {
    expect(resolveDay('mon', TODAY)).toBe('2026-12-07');
  });
  it('resolves relative words and ISO dates, and rejects the rest', () => {
    expect(resolveDay('today', TODAY)).toBe(TODAY);
    expect(resolveDay('tomorrow', TODAY)).toBe('2026-12-01');
    expect(resolveDay('day_after', TODAY)).toBe('2026-12-02');
    expect(resolveDay('2026-12-25', TODAY)).toBe('2026-12-25');
    expect(resolveDay('someday', TODAY)).toBeNull();
    expect(resolveDay('2026-02-30', TODAY)).toBeNull();
  });
  it('formats per language with Latin digits', () => {
    expect(formatDay('2026-12-05', 'hi')).toBe('शनिवार, 5 दिसंबर');
    expect(formatDay(TODAY, 'hi', TODAY)).toBe('आज');
    expect(formatDay('2026-12-01', 'en', TODAY)).toBe('Tomorrow');
    expect(formatMonth('2026-12', 'hi')).toBe('दिसंबर 2026');
    expect(formatMonth('2026-12-05', 'mr')).toMatch(/2026/);
    expect(formatTime('14:00', 'hi')).toContain('2:00');
  });
});

describe('tools', () => {
  it('has fourteen tools with object schemas', () => {
    expect(TOOLS).toHaveLength(14);
    for (const d of toolDefinitions()) expect(d.input_schema.type).toBe('object');
  });

  it('prices a batch and writes one out entry, replaced when priced again the same day', () => {
    const input = {
      item: 'नींबू का अचार',
      unit: 'जार',
      units: 40,
      hours: 4,
      lines: [
        { label: 'नींबू', amount: 400 },
        { label: 'तेल', amount: 180 },
        { label: 'मसाला', amount: 150 },
        { label: 'जार', amount: 470, packing: true },
      ],
    };
    const a = run('price_batch', EMPTY_STATE, input);
    expect(a.card).toMatchObject({ kind: 'price', profitPerUnit: 10, batchProfit: 400, perHour: 100 });
    expect(a.state.items[0]).toMatchObject({ price: 40, unitCost: 30 });
    expect(a.state.ledger).toHaveLength(1);
    expect(a.state.ledger[0]).toMatchObject({ kind: 'out', amount: 1200, date: TODAY });

    const b = run('price_batch', a.state, { ...input, lines: [...input.lines.slice(0, 3), { label: 'जार', amount: 870, packing: true }] });
    expect(b.state.items).toHaveLength(1);
    expect(b.state.ledger.filter((e) => e.kind === 'out')).toHaveLength(1);
    expect(b.state.ledger[0].amount).toBe(1600);
  });

  it('steps the price with the margin and stops at the limits', () => {
    const up = run('set_price', sunita(), { item: 'आम का अचार', step: 'up' });
    expect(up.state.items[0].price).toBe(45);
    expect(up.state.items[0].sheet?.marginPct).toBe(40);
    let s = up.state;
    for (let i = 0; i < 4; i++) s = run('set_price', s, { item: 'आम का अचार', step: 'up' }).state;
    expect(s.items[0].sheet?.marginPct).toBe(60);
    const stuck = run('set_price', s, { item: 'आम का अचार', step: 'up' });
    expect(stuck.result.error).toBeTruthy();
    expect(stuck.state).toBe(s);
  });

  it('adds a rate-card line with a plain price and removes it', () => {
    const a = run('set_price', rita(), { item: 'वैक्सिंग', price: 250 });
    expect(a.card?.kind).toBe('catalog');
    expect(a.state.items.find((i) => i.name === 'वैक्सिंग')?.price).toBe(250);
    const b = run('set_price', a.state, { item: 'वैक्सिंग', remove: true });
    expect(b.state.items.find((i) => i.name === 'वैक्सिंग')).toBeUndefined();
  });

  it('prices a service at her rate, and at an assumed 60 without one', () => {
    const base = { item: 'दुल्हन मेहंदी', material: 150, travel: 50, hours: 4, difficulty: 'heavy' };
    const assumed = run('price_service', rita(), base);
    expect(assumed.card).toMatchObject({ kind: 'service_price', assumedRate: true, hourlyRate: 60 });
    expect(assumed.state.items.find((i) => i.name === 'दुल्हन मेहंदी')?.price).toBe(560);
    const given = run('price_service', rita(), { ...base, hourly_rate: 150 });
    expect(given.card).toMatchObject({ assumedRate: false, hourlyRate: 150 });
    expect(given.state.items.find((i) => i.name === 'दुल्हन मेहंदी')?.price).toBe(1100);
    expect(given.state.profile?.hourlyRate).toBe(150);
  });

  it('writes an order from the current price, with one in entry for the advance', () => {
    const s = sunita();
    const out = run('add_order', s, { customer: 'रेखा जी', item: 'जार', qty: 10, day: 'sat', advance: 200 });
    expect(out.card).toMatchObject({ kind: 'order', balance: 200 });
    const order = out.state.orders.at(-1);
    expect(order).toMatchObject({ id: 4, customer: 'रेखा जी', item: 'आम का अचार', qty: 10, due: '2026-12-05', total: 400, paid: 200 });
    expect(out.state.nextOrderId).toBe(5);
    const added = out.state.ledger.filter((e) => !s.ledger.includes(e));
    expect(added).toHaveLength(1);
    expect(added[0]).toMatchObject({ kind: 'in', amount: 200, orderId: 4, date: TODAY });
  });

  it('refuses an order for an unknown item with no total', () => {
    const s = sunita();
    const out = run('add_order', s, { customer: 'रेखा', item: 'नींबू का अचार', qty: 2, day: 'tomorrow' });
    expect(out.result.error).toBeTruthy();
    expect(out.state).toBe(s);
    const ok = run('add_order', s, { customer: 'रेखा', item: 'नींबू का अचार', qty: 2, day: 'tomorrow', total: 180 });
    expect(ok.state.orders.at(-1)?.total).toBe(180);
  });

  it('refuses an overlapping appointment and names the other customer', () => {
    const s = rita(); // कविता, फेशियल, Friday 14:00, one hour
    const clash = run('add_order', s, { customer: 'पूजा', item: 'फेशियल', day: 'fri', time: '14:30' });
    expect(String(clash.result.error)).toContain('कविता');
    expect(clash.errorLine).toContain('कविता');
    expect(clash.state).toBe(s);
    // A four-hour bridal booking from 11:00 runs into the 14:00 facial.
    const long = run('add_order', s, { customer: 'पूजा', item: 'दुल्हन मेहंदी', day: 'fri', time: '11:00' });
    expect(String(long.result.error)).toContain('कविता');
    const fine = run('add_order', s, { customer: 'पूजा', item: 'फेशियल', day: 'fri', time: '15:00' });
    expect(fine.result.error).toBeUndefined();
    expect(fine.state.orders.at(-1)).toMatchObject({ time: '15:00', hours: 1, total: 300, due: '2026-12-04' });
  });

  it('refuses a payment over the balance and states the balance', () => {
    const s = sunita();
    const out = run('record_payment', s, { customer: 'गुप्ता जी', amount: 500 });
    expect(String(out.result.error)).toContain('200');
    expect(out.state).toBe(s);
  });

  it('clears the balance with full', () => {
    const out = run('record_payment', sunita(), { customer: 'गुप्ता', full: true });
    expect(out.card).toMatchObject({ kind: 'payment', customer: 'गुप्ता जी', amount: 200, balance: 0 });
    expect(out.state.orders.find((o) => o.id === 2)?.paid).toBe(200);
    expect(out.state.ledger.at(-1)).toMatchObject({ kind: 'in', amount: 200, orderId: 2 });
  });

  it('applies a part payment to the oldest order and lists who owes when the name is unknown', () => {
    const out = run('record_payment', sunita(), { customer: 'वर्मा जी', amount: 50 });
    expect(out.card).toMatchObject({ balance: 150 });
    const unknown = run('record_payment', sunita(), { customer: 'रमेश', amount: 50 });
    expect(String(unknown.result.error)).toContain('गुप्ता जी');
  });

  it('replaces the last payment instead of adding a second one', () => {
    const first = run('record_payment', sunita(), { customer: 'वर्मा जी', amount: 100 });
    const fixed = run('record_payment', first.state, { customer: 'वर्मा जी', amount: 150, correct_last: true });
    const order = fixed.state.orders.find((o) => o.id === 3);
    expect(order?.paid).toBe(350);
    expect(fixed.state.ledger.filter((e) => e.orderId === 3).map((e) => e.amount)).toEqual([200, 150]);
  });

  it('shows what the customer still owes across both of her open orders', () => {
    // वर्मा जी owes 200 on order 3; a second order adds 250 more.
    const two = run('add_order', sunita(), { customer: 'वर्मा जी', qty: 10, day: 'sat', total: 450, advance: 200 }).state;
    const exact = run('record_payment', two, { customer: 'वर्मा जी', amount: 250 });
    expect(exact.state.orders.find((o) => o.id === 4)?.paid).toBe(450); // the order whose balance matches
    expect(exact.card).toMatchObject({ kind: 'payment', amount: 250, balance: 200 });
    expect(exact.result).toMatchObject({ order_id: 4, balance_on_this_order: 0, customer_total_balance: 200 });

    const spread = run('record_payment', two, { customer: 'वर्मा जी', amount: 300 });
    expect(spread.state.orders.find((o) => o.id === 3)?.paid).toBe(400); // oldest first
    expect(spread.state.orders.find((o) => o.id === 4)?.paid).toBe(300);
    expect(spread.card).toMatchObject({ amount: 300, balance: 150 });
    expect(spread.result).toMatchObject({ balance_on_this_order: 150, customer_total_balance: 150 });

    // Correcting a spread payment takes back every part of it.
    const fixed = run('record_payment', spread.state, { customer: 'वर्मा जी', amount: 100, correct_last: true });
    expect(fixed.state.orders.find((o) => o.id === 3)?.paid).toBe(300);
    expect(fixed.state.orders.find((o) => o.id === 4)?.paid).toBe(200);
    expect(fixed.card).toMatchObject({ amount: 100, balance: 350 });

    expect(String(run('record_payment', two, { customer: 'वर्मा जी', amount: 500 }).result.error)).toContain('450');
    const full = run('record_payment', two, { customer: 'वर्मा जी', full: true });
    expect(full.card).toMatchObject({ amount: 200, balance: 250 });
  });

  it('defaults the item when she has one, and asks when she has several', () => {
    const s = sunita();
    expect(run('set_price', s, { step: 'up' }).state.items[0].price).toBe(45);
    expect(run('add_order', s, { customer: 'रेखा', qty: 2, day: 'tomorrow' }).state.orders.at(-1)).toMatchObject({ item: 'आम का अचार', total: 80 });
    expect(run('make_poster', s, {}).card).toMatchObject({ variant: 'product', title: 'आम का अचार', price: 40 });
    expect(run('make_poster', rita(), {}).card).toMatchObject({ variant: 'rate_card' });
    const r = rita();
    expect(run('add_order', r, { customer: 'पूजा', day: 'tomorrow' }).result.error).toBeTruthy();
    expect(run('set_price', r, { price: 50 }).result.error).toBeTruthy();
  });

  it('matches a customer named in another script', () => {
    const names = ['मीना', 'गुप्ता जी', 'वर्मा जी'];
    expect(matchName(names, 'Gupta ji')).toBe('गुप्ता जी');
    expect(matchName(names, 'gupta')).toBe('गुप्ता जी');
    expect(matchName(names, 'Verma ji')).toBe('वर्मा जी');
    expect(matchName(names, 'Meena')).toBe('मीना');
    expect(matchName(names, 'ਗੁਪਤਾ ਜੀ')).toBe('गुप्ता जी');
    expect(matchName(names, 'ગુપ્તા જી')).toBe('गुप्ता जी');
    expect(matchName(names, 'గుప్తా')).toBe('गुप्ता जी');
    expect(matchName(names, 'Sharma aunty')).toBeNull();
    expect(matchName(names, 'शर्मा आंटी')).toBeNull();
    expect(run('record_payment', sunita(), { customer: 'Gupta ji', amount: 200 }).card).toMatchObject({ customer: 'गुप्ता जी', balance: 0 });
  });

  it('updates an order: delivered, moved, resized', () => {
    const s = sunita();
    const done = run('update_order', s, { customer: 'मीना', status: 'delivered' });
    expect(done.state.orders.find((o) => o.id === 1)?.status).toBe('delivered');
    const moved = run('update_order', s, { id: 2, day: 'fri', qty: 6 });
    expect(moved.state.orders.find((o) => o.id === 2)).toMatchObject({ due: '2026-12-04', qty: 6, total: 240 });
  });

  it('restores the prior state on undo, and errors with nothing to undo', () => {
    const before = sunita();
    const after = run('record_payment', before, { customer: 'गुप्ता जी', full: true }).state;
    const undone = run('undo', after, {}, { ...ctx, undoState: before });
    expect(undone.state).toEqual(before);
    expect(run('undo', after, {}).result.error).toBeTruthy();
  });

  it('shows each view, makes posters, drafts a reminder and finds links', () => {
    const s = sunita();
    expect(run('show', s, { view: 'today' }).card?.kind).toBe('today');
    expect(run('show', s, { view: 'week' }).card?.kind).toBe('today');
    expect(run('show', s, { view: 'ledger' }).card?.kind).toBe('ledger');
    expect(run('show', s, { view: 'catalog' }).card?.kind).toBe('catalog');
    const cust = run('show', s, { view: 'customers' });
    expect(cust.card?.kind).toBe('customers');
    expect(cust.chips?.[0].say).toContain('गुप्ता जी');

    const poster = run('make_poster', s, { item: 'आम का अचार', title: 'सुनीता का अचार', lines: ['घर का स्वाद', 'ताज़ा मसाले'], line_en: 'Home-made mango pickle' });
    expect(poster.card).toMatchObject({ kind: 'poster', variant: 'product', price: 40, unit: 'जार' });
    const rate = run('make_poster', rita(), { rate_card: true });
    expect(rate.card).toMatchObject({ kind: 'poster', variant: 'rate_card' });
    expect(rate.card && 'items' in rate.card && rate.card.items).toHaveLength(4);

    const msg = run('draft_message', s, { customer: 'गुप्ता जी', purpose: 'payment_reminder', text: 'नमस्ते गुप्ता जी, ₹{balance} बाकी हैं।' });
    expect(msg.card).toMatchObject({ kind: 'message', to: 'गुप्ता जी', text: 'नमस्ते गुप्ता जी, ₹200 बाकी हैं।' });
    const wrong = run('draft_message', s, { customer: 'गुप्ता जी', purpose: 'payment_reminder', text: 'गुप्ता जी, ₹999 बाकी हैं।' });
    expect(wrong.card && 'text' in wrong.card && wrong.card.text).toContain('₹200');

    const links = run('find_tutorial', s, { query: 'arabic mehndi design' });
    expect(links.card).toMatchObject({ kind: 'links' });
  });

  it('never throws on bad input', () => {
    const s = sunita();
    for (const t of TOOLS) {
      const out = run(t.name, s, { nonsense: true });
      expect(out.state).toBeDefined();
    }
    expect(run('add_order', s, null).result.error).toBeTruthy();
    expect(run('no_such_tool', s, {}).result.error).toBeTruthy();
    // Numbers sent as strings are repaired.
    expect(run('record_payment', s, { customer: 'गुप्ता जी', amount: '200' }).result.error).toBeUndefined();
  });

  it('saves a profile by voice', () => {
    const out = run('save_profile', EMPTY_STATE, { name: 'सुनीता', town: 'करनाल', work: 'आम का अचार', kind: 'goods' });
    expect(out.state.profile).toMatchObject({ name: 'सुनीता', town: 'करनाल', work: 'आम का अचार', kind: 'goods' });
    expect(out.card?.kind).toBe('today');
    expect(run('save_profile', EMPTY_STATE, { town: 'करनाल' }).result.error).toBeTruthy();
  });
});
