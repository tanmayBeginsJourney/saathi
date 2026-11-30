import { describe, expect, it } from 'vitest';
import type { State, TurnEvent, TurnRequest } from '../shared/types.js';
import { EMPTY_STATE } from '../shared/types.js';
import { seedShop } from '../shared/seed.js';
import { chip, CHIP_LABELS, chipKeyOf, line } from '../shared/lines.js';
import { brainTurn, plan, spokenNumbers } from '../server/brain.js';

const TODAY = '2026-11-30'; // a Monday
const seed = () => seedShop('sunita', TODAY);

const req = (text: string, state: State, more: Partial<TurnRequest> = {}): TurnRequest => ({
  text,
  via: 'typed',
  history: [],
  state,
  lang: 'hi',
  today: TODAY,
  now: '10:00',
  ...more,
});

const call = (text: string, state: State = seed(), more: Partial<TurnRequest> = {}) => {
  const p = plan(req(text, state, more));
  if (p.kind !== 'tool') throw new Error(`"${text}" gave the line ${p.line}, not a tool`);
  return p;
};

function turn(text: string, state: State, more: Partial<TurnRequest> = {}) {
  const events: TurnEvent[] = [];
  const trace = brainTurn(req(text, state, more), (e) => events.push(e));
  return { events, trace, state: trace.state };
}

describe('spoken numbers', () => {
  it('reads Hindi number words', () => {
    expect(spokenNumbers('ढाई सौ का तेल, डेढ़ सौ का मसाला')).toEqual([250, 150]);
    expect(spokenNumbers('साढ़े तीन सौ')).toEqual([350]);
    expect(spokenNumbers('सवा सौ')).toEqual([125]);
    expect(spokenNumbers('पौने दो सौ')).toEqual([175]);
    expect(spokenNumbers('डेढ़ हज़ार')).toEqual([1500]);
    expect(spokenNumbers('दो हज़ार पांच सौ')).toEqual([2500]);
    expect(spokenNumbers('एक सौ अस्सी')).toEqual([180]);
    expect(spokenNumbers('चालीस जार')).toEqual([40]);
    expect(spokenNumbers('४०० रुपये')).toEqual([400]);
  });
  it('reads Latin and English number words, and leaves the verb "do" alone', () => {
    expect(spokenNumbers('dhai sau ka tel')).toEqual([250]);
    expect(spokenNumbers('two hundred fifty')).toEqual([250]);
    expect(spokenNumbers('twenty five jars')).toEqual([25]);
    expect(spokenNumbers('paise de do')).toEqual([]);
    expect(spokenNumbers('पैसे दे दो')).toEqual([]);
  });
});

describe('the demo path, step by step', () => {
  const batch = {
    units: 40,
    hours: 4,
    lines: [
      { amount: 400 },
      { amount: 180 },
      { amount: 150 },
      { amount: 470, packing: true },
    ],
  };

  it.each([
    ['Devanagari', 'आम 400, तेल 180, मसाला 150, जार 470, 40 जार बने, 4 घंटे लगे', ['आम', 'तेल', 'मसाला', 'जार']],
    ['Devanagari without commas', 'आम 400 तेल 180 मसाला 150 जार 470 40 जार बने 4 घंटे लगे', ['आम', 'तेल', 'मसाला', 'जार']],
    ['Latin Hindi', 'aam 400, tel 180, masala 150, jar 470, 40 jar bane, 4 ghante lage', ['aam', 'tel', 'masala', 'jar']],
    ['English', 'mango 400, oil 180, spices 150, jars 470, made 40 jars, took 4 hours', ['mango', 'oil', 'spices', 'jars']],
  ])('step 2, the cost list (%s)', (_name, text, labels) => {
    const p = call(text);
    expect(p.tool).toBe('price_batch');
    expect(p.input).toMatchObject({ item: 'आम का अचार', unit: 'जार', ...batch });
    expect((p.input.lines as { label: string }[]).map((l) => l.label)).toEqual(labels);
  });

  it.each([
    ['दाम बढ़ाओ', 'up'],
    ['daam badhao', 'up'],
    ['raise the price', 'up'],
    [chip('raise_price', 'hi', 'आम का अचार').say as string, 'up'],
    [chip('raise_price', 'ta').label, 'up'],
    ['दाम घटाओ', 'down'],
    ['daam kam karo', 'down'],
  ])('step 3, "%s"', (text, step) => {
    expect(call(text)).toMatchObject({ tool: 'set_price', input: { item: 'आम का अचार', step } });
  });

  it.each(['पोस्टर बनाओ', 'poster banao', 'make a poster', chip('make_poster', 'hi', 'आम का अचार').say as string])('step 4, "%s"', (text) => {
    expect(call(text)).toMatchObject({ tool: 'make_poster', input: { item: 'आम का अचार' } });
  });

  it.each([
    ['शर्मा आंटी, 10 जार, शनिवार तक, 200 एडवांस', 'शर्मा आंटी'],
    ['शर्मा आंटी 10 जार शनिवार तक 200 एडवांस', 'शर्मा आंटी'],
    ['Sharma aunty, 10 jar, shanivar tak, 200 advance', 'Sharma aunty'],
    ['Sharma aunty, 10 jars by Saturday, 200 advance', 'Sharma aunty'],
  ])('step 5, "%s"', (text, customer) => {
    expect(call(text)).toMatchObject({ tool: 'add_order', input: { customer, item: 'आम का अचार', qty: 10, day: 'sat', advance: 200 } });
  });

  it.each([
    ['शर्मा आंटी ने 250 दे दिए', 'शर्मा आंटी', { amount: 250 }],
    ['Sharma aunty ne 250 de diye', 'Sharma aunty', { amount: 250 }],
    ['Sharma aunty paid 250', 'Sharma aunty', { amount: 250 }],
    ['गुप्ता जी ने पूरे पैसे दे दिए', 'गुप्ता जी', { full: true }],
    ['शर्मा आंटी ने ढाई सौ दिए', 'शर्मा आंटी', { amount: 250 }],
  ])('step 6, "%s"', (text, customer, rest) => {
    expect(call(text)).toMatchObject({ tool: 'record_payment', input: { customer, ...rest } });
  });

  it.each(['इस महीने का हिसाब', 'is mahine ka hisab', "this month's account", chip('month_account', 'gu').label])('step 7, "%s"', (text) => {
    expect(call(text)).toMatchObject({ tool: 'show', input: { view: 'ledger' } });
  });

  it('runs steps 2 to 7 end to end with the right numbers', () => {
    let s = seed();
    const price = turn('आम 400, तेल 180, मसाला 150, जार 470, 40 जार बने, 4 घंटे लगे', s);
    const priceCard = price.events.find((e) => e.type === 'card');
    expect(priceCard).toMatchObject({ tool: 'price_batch', card: { kind: 'price', profitPerUnit: 10, perHour: 100, item: { price: 40, unitCost: 30 } } });
    expect(price.trace.say).toContain('₹40');
    const chips = price.events.find((e) => e.type === 'chips');
    expect(chips && chips.type === 'chips' && chips.chips.map((c) => c.label)).toEqual(['दाम बढ़ाओ', 'दाम घटाओ', 'पोस्टर बनाओ']);
    s = price.state;

    const raised = turn('दाम बढ़ाओ', s, { via: 'chip' });
    expect(raised.state.items[0].price).toBe(45);
    s = raised.state;

    const poster = turn('पोस्टर बनाओ', s, { via: 'chip' });
    expect(poster.events.find((e) => e.type === 'card')).toMatchObject({ tool: 'make_poster', card: { kind: 'poster', variant: 'product', price: 45 } });
    expect(poster.trace.wrote).toBe(false);

    const order = turn('शर्मा आंटी, 10 जार, शनिवार तक, 200 एडवांस', s);
    expect(order.events.find((e) => e.type === 'card')).toMatchObject({
      card: { kind: 'order', balance: 250, order: { customer: 'शर्मा आंटी', total: 450, paid: 200, due: '2026-12-05' } },
    });
    s = order.state;

    const paid = turn('शर्मा आंटी ने 250 दे दिए', s);
    expect(paid.events.find((e) => e.type === 'card')).toMatchObject({ card: { kind: 'payment', customer: 'शर्मा आंटी', amount: 250, balance: 0 } });
    s = paid.state;

    const month = turn('इस महीने का हिसाब', s);
    expect(month.events.find((e) => e.type === 'card')).toMatchObject({ card: { kind: 'ledger', in: 770, out: 2400, pending: 400 } });
    expect(month.events.at(-1)).toMatchObject({ type: 'state', wrote: false });
  });
});

describe('the rest of the parser', () => {
  it('sets up a new shop by voice', () => {
    expect(call('मैं सुनीता, करनाल से, आम का अचार बनाती हूँ', EMPTY_STATE)).toMatchObject({
      tool: 'save_profile',
      input: { name: 'सुनीता', town: 'करनाल', work: 'आम का अचार', kind: 'goods' },
    });
    expect(call('main Sunita, Karnal se, aam ka achaar banati hoon', EMPTY_STATE)).toMatchObject({
      input: { name: 'Sunita', town: 'Karnal', work: 'aam ka achaar' },
    });
    expect(call('I am Rita from Panipat, I do mehndi and parlour work', EMPTY_STATE)).toMatchObject({
      input: { name: 'Rita', town: 'Panipat', kind: 'service' },
    });
    const t = turn('मैं सुनीता, करनाल से, आम का अचार बनाती हूँ', EMPTY_STATE);
    expect(t.trace.say).toContain('सुनीता');
    expect(t.trace.wrote).toBe(true);
  });

  it('asks for what a cost list is missing, then takes the bare answer', () => {
    const first = plan(req('आम 400, तेल 180, जार 470', seed()));
    expect(first).toMatchObject({ kind: 'say', line: 'ask_units' });
    const history: TurnRequest['history'] = [
      { role: 'user', text: 'आम 400, तेल 180, जार 470' },
      { role: 'assistant', text: line('ask_units', 'hi') },
    ];
    const second = plan(req('40 जार', seed(), { history }));
    expect(second).toMatchObject({ kind: 'say', line: 'ask_hours' });
    const third = call('4', seed(), {
      history: [...history, { role: 'user', text: '40 जार' }, { role: 'assistant', text: line('ask_hours', 'hi') }],
    });
    expect(third).toMatchObject({ tool: 'price_batch', input: { units: 40, hours: 4 } });
    expect((third.input.lines as unknown[]).length).toBe(3);
  });

  it('handles views, reminders, undo, yes and no', () => {
    expect(call('कौन बाकी है')).toMatchObject({ tool: 'show', input: { view: 'customers' } });
    expect(call('who still owes me money?')).toMatchObject({ tool: 'show', input: { view: 'customers' } });
    expect(call('ग्राहक दिखाओ')).toMatchObject({ tool: 'show', input: { view: 'customers' } });
    expect(call('दाम सूची')).toMatchObject({ tool: 'show', input: { view: 'catalog' } });
    expect(call('रेट')).toMatchObject({ tool: 'show', input: { view: 'catalog' } });
    expect(call('आज का काम')).toMatchObject({ tool: 'show', input: { view: 'today' } });
    expect(call('aaj')).toMatchObject({ tool: 'show', input: { view: 'today' } });
    expect(call(chip('reminder', 'hi', 'गुप्ता जी').say as string)).toMatchObject({
      tool: 'draft_message',
      input: { customer: 'गुप्ता जी', purpose: 'payment_reminder' },
    });
    expect(call('वापस लो')).toMatchObject({ tool: 'undo' });
    expect(plan(req('हाँ', seed()))).toMatchObject({ kind: 'say', line: 'ok' });
    expect(plan(req('नहीं', seed()))).toMatchObject({ kind: 'say', line: 'no_change' });
    expect(plan(req('haan ji', seed()))).toMatchObject({ kind: 'say', line: 'ok' });
    expect(plan(req('आज मौसम कैसा है?', seed()))).toMatchObject({ kind: 'say', line: 'unsure' });
    expect(plan(req('कुछ भी', EMPTY_STATE))).toMatchObject({ kind: 'say', line: 'first' });
  });

  it('books an appointment with a time and relays a clash', () => {
    const rita = seedShop('rita', TODAY);
    expect(call('पूजा, फेशियल, शुक्रवार दोपहर 3 बजे', rita)).toMatchObject({
      tool: 'add_order',
      input: { customer: 'पूजा', item: 'फेशियल', day: 'fri', time: '15:00' },
    });
    const clash = turn('पूजा, फेशियल, शुक्रवार दोपहर 2 बजे', rita);
    expect(clash.trace.say).toContain('कविता');
    expect(clash.trace.wrote).toBe(false);
  });

  it('recognises every chip label in every language', () => {
    for (const key of Object.keys(CHIP_LABELS) as (keyof typeof CHIP_LABELS)[]) {
      for (const label of Object.values(CHIP_LABELS[key])) {
        expect(chipKeyOf(label)?.key).toBe(key);
        expect(plan(req(label, seed()))).toBeDefined();
      }
    }
  });

  it('relays a tool error in her language and leaves state alone', () => {
    const s = seed();
    const t = turn('गुप्ता जी ने 900 दे दिए', s);
    expect(t.trace.say).toContain('₹200');
    expect(t.state).toBe(s);
    expect(t.events.some((e) => e.type === 'card')).toBe(false);
  });
});

describe('a count she holds', () => {
  it('reads "I have 10 jars" as the pieces, not a cost', async () => {
    const { plan } = await import('../server/brain.js');
    const seedState = { profile: { name: 'A', town: 'B', work: 'pickle', kind: 'goods' as const }, items: [], orders: [], ledger: [], nextOrderId: 1 };
    const p = plan({ text: 'I have 10 jars, it cost me 80 rupees total, 2 hours', via: 'typed', history: [], state: seedState, lang: 'en', today: '2026-11-30', now: '10:00' } as never) as { kind: string; input?: { units?: number; lines?: { amount: number }[] } };
    expect(p.kind).toBe('tool');
    expect(p.input?.units).toBe(10);
    expect(p.input?.lines?.map((l) => l.amount)).toEqual([80]);
  });
});
