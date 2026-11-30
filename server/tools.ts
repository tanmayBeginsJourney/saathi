// The thirteen tools. Each one is pure: (state, input, ctx) -> new state, a card, and a
// compact result the model reads. A tool never throws; when it cannot act it returns
// { error } and leaves state unchanged. The demo brain calls the same functions.
import { z } from 'zod';
import type { Card, Chip, Entry, Item, Lang, Order, State, ToolName } from '../shared/types.js';
import { addDays, formatDay, formatTime, resolveDay, weekdayKey } from '../shared/dates.js';
import {
  DEFAULT_HOURLY_RATE,
  DEFAULT_MARGIN,
  MAX_MARGIN,
  MIN_MARGIN,
  costPlus,
  priceFromCost,
  profitAt,
  timeBased,
  r2,
} from '../shared/pricing.js';
import { balanceOf, catalogCard, customerKey, customersCard, insights, isCosted, ledgerCard, todayCard } from '../shared/select.js';
import { itemId } from '../shared/seed.js';
import { chip, line, type LineKey } from '../shared/lines.js';

export type Ctx = { today: string; now: string; lang: Lang; undoState?: State };

export type ToolOut = {
  state: State;
  card?: Card;
  result: Record<string, unknown>;
  chips?: Chip[];
  /** Set by `ask`: ends the turn. */
  ask?: { question: string; options: string[] };
  /** A ready hi/en sentence for the same error, for the demo brain. */
  errorLine?: string;
};

type ErrKey = Extract<LineKey, `err_${string}`>;

function fail(state: State, ctx: Ctx, key: ErrKey, error: string, vars: Record<string, string | number> = {}): ToolOut {
  return { state, result: { error }, errorLine: line(key, ctx.lang, vars) };
}

const rupees = (n: number) => Math.round(n);
const fold = (s: string) => customerKey(s);

/** Exact after trim and case fold, else a unique substring match, else a unique first-word match. */
export function matchName(names: string[], query: string): string | null {
  const q = fold(query);
  if (!q) return null;
  const uniq = [...new Map(names.map((n) => [fold(n), n.trim()])).entries()];
  const exact = uniq.find(([k]) => k === q);
  if (exact) return exact[1];
  const sub = uniq.filter(([k]) => k.includes(q) || q.includes(k));
  if (sub.length === 1) return sub[0][1];
  if (sub.length > 1) return null;
  // The same name in another script: "Gupta ji" for गुप्ता जी, ਗੁਪਤਾ ਜੀ for गुप्ता जी.
  const sk = skeleton(q);
  if (sk.replace(/ /g, '').length >= 2) {
    const same = uniq.filter(([k]) => skeleton(k) === sk);
    if (same.length === 1) return same[0][1];
    if (same.length > 1) return null;
    const part = uniq.filter(([k]) => {
      const s = skeleton(k);
      return s.replace(/ /g, '').length >= 2 && (s.includes(sk) || sk.includes(s));
    });
    if (part.length === 1) return part[0][1];
    if (part.length > 1) return null;
  }
  const first = q.split(' ')[0];
  const tok = uniq.filter(([k]) => k.split(' ')[0] === first);
  return tok.length === 1 ? tok[0][1] : null;
}

const DEVA_CONSONANTS: Record<string, string> = {
  क: 'k', ख: 'k', ग: 'g', घ: 'g', ङ: 'n', च: 'c', छ: 'c', ज: 'j', झ: 'j', ञ: 'n', ट: 't', ठ: 't', ड: 'd', ढ: 'd', ण: 'n',
  त: 't', थ: 't', द: 'd', ध: 'd', न: 'n', प: 'p', फ: 'p', ब: 'b', भ: 'b', म: 'm', य: '', र: 'r', ल: 'l', ळ: 'l', व: 'v',
  श: 's', ष: 's', स: 's', ह: '', 'ं': 'n', 'ँ': 'n',
};
const INDIC_BLOCKS = [0x0900, 0x0a00, 0x0a80, 0x0b80, 0x0c00]; // Devanagari, Gurmukhi, Gujarati, Tamil, Telugu share one layout

/** A name reduced to its consonants in Latin letters, so the same name matches across scripts. */
export function skeleton(name: string): string {
  let out = '';
  for (const ch of name.normalize('NFC').toLowerCase()) {
    const cp = ch.codePointAt(0) ?? 0;
    const block = INDIC_BLOCKS.find((b) => cp >= b && cp < b + 0x80);
    if (block !== undefined) out += DEVA_CONSONANTS[String.fromCodePoint(cp - block + 0x0900)] ?? '';
    else if (/[a-z]/.test(ch)) out += ch;
    else if (/\s/.test(ch)) out += ' ';
  }
  return out
    .replace(/w/g, 'v')
    .replace(/z/g, 'j')
    .replace(/f/g, 'p')
    .replace(/q/g, 'k')
    .replace(/[aeiouyh]/g, '')
    .replace(/(.)\1+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findItem(state: State, query: string | undefined): Item | null {
  const q = fold(query ?? '');
  if (!q) return null;
  const exact = state.items.find((i) => fold(i.name) === q || i.id === q);
  if (exact) return exact;
  const sub = state.items.filter((i) => fold(i.name).includes(q) || q.includes(fold(i.name)));
  if (sub.length === 1) return sub[0];
  const unit = state.items.filter((i) => i.unit && (fold(i.unit) === q || q.split(' ').includes(fold(i.unit))));
  if (unit.length === 1) return unit[0];
  // The unit word or the item name written in another script: "jar", "ஜார்" for जार.
  const sk = skeleton(q);
  if (sk.replace(/ /g, '').length >= 2) {
    const other = state.items.filter((i) => skeleton(i.name) === sk || (i.unit && skeleton(i.unit) === sk));
    if (other.length === 1) return other[0];
  }
  return null;
}

/** The item she most recently costed: the newest batch entry in the ledger, else the last item. */
export function lastPricedItem(state: State): Item | null {
  for (let i = state.ledger.length - 1; i >= 0; i--) {
    const m = /^out:(.+):\d{4}-\d{2}-\d{2}$/.exec(state.ledger[i].id);
    const it = m && state.items.find((x) => x.id === m[1]);
    if (it) return it;
  }
  return state.items[state.items.length - 1] ?? null;
}

function upsertItem(items: Item[], item: Item): Item[] {
  const i = items.findIndex((x) => x.id === item.id);
  if (i < 0) return [...items, item];
  const next = items.slice();
  next[i] = item;
  return next;
}

function entryId(ledger: Entry[]): string {
  let n = ledger.length + 1;
  while (ledger.some((e) => e.id === `e${n}`)) n++;
  return `e${n}`;
}

function priceCard(item: Item): Card {
  const s = item.sheet;
  const p = profitAt(item.unitCost ?? 0, item.price, s?.units ?? 1, s?.hours ?? 0);
  return { kind: 'price', item, ...p };
}

function customerNames(state: State): string[] {
  return state.orders.filter((o) => o.status !== 'cancelled').map((o) => o.customer);
}

function owingNames(state: State): string[] {
  return customersCard(state)
    .rows.filter((r) => r.balance > 0)
    .map((r) => r.name);
}

function noCustomer(state: State, ctx: Ctx, asked: string): ToolOut {
  const names = owingNames(state);
  if (!names.length) return fail(state, ctx, 'err_no_customer_none', `No customer called "${asked}" was found in her orders.`);
  return fail(state, ctx, 'err_no_customer', `No single customer matches "${asked}". Customers with a balance: ${names.join(', ')}. Ask which one.`, {
    names: names.join(', '),
  });
}

function parseTime(t: string | undefined): string | null {
  if (!t) return null;
  const m = /^(\d{1,2})[:.](\d{2})$/.exec(t.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${m[2]}`;
}

const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));

/** Another open appointment that day whose time overlaps [time, time + hours). */
function clashWith(state: State, due: string, time: string, hours: number, ignoreId?: number): Order | null {
  const start = minutes(time);
  const end = start + hours * 60;
  for (const o of state.orders) {
    if (o.id === ignoreId || o.status !== 'open' || o.due !== due || !o.time) continue;
    const s = minutes(o.time);
    const e = s + (o.hours ?? 1) * 60;
    if (start < e && s < end) return o;
  }
  return null;
}

function orderResult(o: Order, ctx: Ctx) {
  return {
    order_id: o.id,
    customer: o.customer,
    item: o.item,
    qty: o.qty,
    due: o.due,
    due_label: formatDay(o.due, ctx.lang),
    ...(o.time ? { time: o.time, time_label: formatTime(o.time, ctx.lang) } : {}),
    total: o.total,
    paid: o.paid,
    balance: balanceOf(o),
    status: o.status,
  };
}

function itemInsights(state: State, ctx: Ctx, name: string) {
  const list = insights(state, ctx.today).filter((i) => 'item' in i && i.item === name);
  return list.length ? { insights: list } : {};
}

type Def<S extends z.ZodType> = {
  name: ToolName;
  description: string;
  schema: S;
  run: (state: State, input: z.infer<S>, ctx: Ctx) => ToolOut;
};
const def = <S extends z.ZodType>(d: Def<S>) => d;

const DAY_DESC =
  "When it is due or booked: 'today', 'tomorrow', 'day_after', a weekday 'mon'|'tue'|'wed'|'thu'|'fri'|'sat'|'sun' (the next such day), or 'YYYY-MM-DD'. Pass the word; the server works out the date.";

// ---------------------------------------------------------------- save_profile
const saveProfile = def({
  name: 'save_profile',
  description:
    'Create or update her shop profile. Call it as soon as she tells you her name, town and what she makes or does, and whenever she gives a UPI ID or corrects any of these. Only pass the fields she said.',
  schema: z.object({
    name: z.string().optional().describe('Her first name, as she said it'),
    town: z.string().optional(),
    work: z.string().optional().describe('What she makes or does, e.g. "आम का अचार", "मेहंदी और पार्लर"'),
    kind: z.enum(['goods', 'service']).optional().describe('goods = she makes and sells things; service = she charges for her time (tailoring, mehndi, parlour)'),
    upi: z.string().optional().describe('UPI ID such as name@upi'),
  }),
  run(state, input, ctx) {
    const prev = state.profile;
    const name = (input.name ?? prev?.name ?? '').trim();
    if (!name) return fail(state, ctx, 'err_need_name', 'Her name is missing. Ask her name.');
    const profile = {
      ...(prev ?? {}),
      name,
      town: (input.town ?? prev?.town ?? '').trim(),
      work: (input.work ?? prev?.work ?? '').trim(),
      kind: input.kind ?? prev?.kind ?? 'goods',
      ...(input.upi?.trim() ? { upi: input.upi.trim() } : {}),
    };
    const next = { ...state, profile };
    return {
      state: next,
      card: todayCard(next, ctx.today),
      result: { saved: true, profile, is_new: !prev },
      chips: [chip('work_price', ctx.lang), chip('new_order', ctx.lang)],
    };
  },
});

// ----------------------------------------------------------------- price_batch
const priceBatch = def({
  name: 'price_batch',
  description:
    'Work out the selling price of something she makes in batches, from what the batch cost her. Needs the cost (every line she named, or one line with the total) and how many pieces the batch made; if pieces are missing, use ask. Hours are optional: never ask for them. When she says how much she wants to make from the batch ("200 बचने चाहिए", "so that I make 200"), pass target_profit and the tool returns the exact price that earns it. When she names the price herself, pass price. Saves the item and its price, and writes the batch cost to her account.',
  schema: z.object({
    item: z.string().describe('What she made. Reuse the exact name from state items when it is the same thing; otherwise her words or her profile work.'),
    unit: z.string().describe('One sellable piece in her words: जार, डिब्बा, पीस, किलो, box'),
    units: z.number().positive().describe('How many pieces this batch made'),
    lines: z
      .array(
        z.object({
          label: z.string().describe('What the money went on, in her words'),
          amount: z.number().positive().describe('Rupees'),
          packing: z.boolean().optional().describe('true for jars, boxes, packets, bags, labels'),
        }),
      )
      .min(1),
    hours: z.number().positive().optional().describe('Hours of her work on this batch, only if she said them'),
    margin_pct: z.number().min(0).max(300).optional().describe('Leave out unless she names a margin. Default 30.'),
    target_profit: z.number().positive().optional().describe('Rupees she wants to keep from the whole batch after costs. The price is set to earn exactly this.'),
    price: z.number().positive().optional().describe('The selling price per piece, only when she names it herself.'),
  }),
  run(state, input, ctx) {
    const name = input.item.trim();
    const existing = findItem(state, name);
    const id = existing?.id ?? itemId(name);
    const lines = input.lines.map((l) => ({ label: l.label.trim(), amount: rupees(l.amount), ...(l.packing ? { packing: true } : {}) }));
    const marginPct = input.margin_pct ?? existing?.sheet?.marginPct ?? DEFAULT_MARGIN;
    const hours = input.hours ?? existing?.sheet?.hours ?? 0;
    let c = costPlus({ lines, units: input.units, hours, marginPct: marginPct || DEFAULT_MARGIN });
    // A price she names, or the one that earns the profit she asked for, replaces the margin price.
    const wanted = input.price ?? (input.target_profit ? Math.ceil(r2((c.batchCost + input.target_profit) / input.units)) : undefined);
    if (wanted) {
      const pct = c.unitCost > 0 ? Math.round(((wanted - c.unitCost) / c.unitCost) * 100) : c.marginPct;
      c = { ...c, price: rupees(wanted), marginPct: pct, ...profitAt(c.unitCost, rupees(wanted), input.units, hours) };
    }
    const item: Item = {
      id,
      name: existing?.name ?? name,
      unit: input.unit.trim() || existing?.unit || '',
      price: c.price,
      unitCost: c.unitCost,
      sheet: { units: input.units, hours, marginPct: c.marginPct, lines },
    };
    const entry: Entry = {
      id: `out:${id}:${ctx.today}`,
      date: ctx.today,
      kind: 'out',
      amount: rupees(c.batchCost),
      note: `${item.name} · ${input.units} ${item.unit}`.trim(),
    };
    const next: State = {
      ...state,
      items: upsertItem(state.items, item),
      ledger: [...state.ledger.filter((e) => e.id !== entry.id), entry],
    };
    return {
      state: next,
      card: priceCard(item),
      result: {
        saved: true,
        item: item.name,
        unit: item.unit,
        batch_cost: entry.amount,
        cost_per_unit: c.unitCost,
        price: c.price,
        saved_per_unit: c.profitPerUnit,
        batch_saving: c.batchProfit,
        ...(hours > 0 ? { per_hour: c.perHour } : {}),
        ...(input.target_profit ? { target_profit: input.target_profit, target_met: c.batchProfit >= input.target_profit } : {}),
        ...itemInsights(next, ctx, item.name),
      },
      chips: [chip('raise_price', ctx.lang, item.name), chip('lower_price', ctx.lang, item.name), chip('make_poster', ctx.lang, item.name)],
    };
  },
});

// --------------------------------------------------------------- price_service
const priceService = def({
  name: 'price_service',
  description:
    'Work out what to charge for a job priced by her time: tailoring a blouse, bridal mehndi, a facial at home. Uses her hourly rate (given now, else saved, else an assumed ₹60). Saves the service in her rate card.',
  schema: z.object({
    item: z.string().describe('The service, in her words'),
    hours: z.number().positive().describe('Hours the job takes'),
    material: z.number().min(0).optional().describe('Rupees of material used on one job. Default 0.'),
    travel: z.number().min(0).optional().describe('Rupees of travel for one job. Default 0.'),
    difficulty: z.enum(['simple', 'medium', 'heavy']).optional().describe('heavy for bridal or very detailed work. Default simple.'),
    hourly_rate: z.number().positive().optional().describe('Only if she says what she wants to earn per hour'),
  }),
  run(state, input, ctx) {
    const name = input.item.trim();
    const existing = findItem(state, name);
    const material = rupees(input.material ?? 0);
    const travel = rupees(input.travel ?? 0);
    const difficulty = input.difficulty ?? 'simple';
    const given = input.hourly_rate ?? state.profile?.hourlyRate;
    const hourlyRate = rupees(given ?? DEFAULT_HOURLY_RATE);
    const assumedRate = given === undefined;
    const price = timeBased({ material, travel, hours: input.hours, hourlyRate, difficulty });
    const item: Item = {
      id: existing?.id ?? itemId(name),
      name: existing?.name ?? name,
      unit: existing?.unit ?? '',
      price,
      unitCost: material + travel,
      sheet: { units: 1, hours: input.hours, marginPct: 0, lines: [] },
    };
    const profile = state.profile && input.hourly_rate !== undefined ? { ...state.profile, hourlyRate } : state.profile;
    const next: State = { ...state, profile, items: upsertItem(state.items, item) };
    return {
      state: next,
      card: { kind: 'service_price', item, material, travel, hours: input.hours, hourlyRate, difficulty, assumedRate },
      result: {
        saved: true,
        item: item.name,
        price,
        hours: input.hours,
        material,
        travel,
        difficulty,
        hourly_rate: hourlyRate,
        charge_for_her_time: price - material - travel,
        ...(assumedRate ? { rate_was_assumed: 'She has not said her hourly rate, so 60 was assumed. Tell her and offer to change it.' } : {}),
      },
      chips: [chip('raise_price', ctx.lang, item.name), chip('lower_price', ctx.lang, item.name), chip('rate_card', ctx.lang)],
    };
  },
});

// ------------------------------------------------------------------- set_price
const setPrice = def({
  name: 'set_price',
  description:
    "Change her price list. step 'up' or 'down' raises or lowers an item's price one notch (use for \"दाम बढ़ाओ\", \"थोड़ा कम करो\"). price sets an exact price, and adds the item as a rate-card line if it is new (\"थ्रेडिंग 30 रुपये\"). remove deletes the item. Leave item out when she does not name one: the server uses her only item, or the one she priced last.",
  schema: z.object({
    item: z.string().optional().describe('Item name. Reuse the exact name from state items when it exists. Leave out to mean her only item or the one priced last.'),
    price: z.number().positive().optional().describe('Exact new price in rupees'),
    step: z.enum(['up', 'down']).optional(),
    unit: z.string().optional().describe('Only for a new item sold by the piece'),
    remove: z.boolean().optional(),
  }),
  run(state, input, ctx) {
    const fallbackItem = input.item?.trim() ? null : state.items.length === 1 ? state.items[0] : input.step ? lastPricedItem(state) : null;
    const name = (input.item ?? fallbackItem?.name ?? '').trim();
    if (!name) return fail(state, ctx, 'err_bad_input', 'Which item? Use ask, with her item names as options.');
    const existing = findItem(state, name);
    if (input.remove) {
      if (!existing) return fail(state, ctx, 'err_no_item', `"${name}" is not in her price list.`, { item: name });
      const next = { ...state, items: state.items.filter((i) => i.id !== existing.id) };
      return { state: next, card: catalogCard(next), result: { removed: existing.name, items_left: next.items.length } };
    }
    let item: Item;
    if (input.price !== undefined) {
      const price = rupees(input.price);
      item = existing
        ? { ...existing, price, ...(input.unit ? { unit: input.unit.trim() } : {}) }
        : { id: itemId(name), name, unit: (input.unit ?? '').trim(), price };
    } else if (input.step) {
      if (!existing) return fail(state, ctx, 'err_no_item', `"${name}" is not in her price list. Ask which item.`, { item: name });
      const dir = input.step === 'up' ? 1 : -1;
      if (isCosted(existing) && existing.sheet) {
        let margin = existing.sheet.marginPct;
        let price = existing.price;
        // Move 10 points at a time until the rounded price actually changes.
        while (price === existing.price) {
          const m = margin + dir * 10;
          if (m < MIN_MARGIN || m > MAX_MARGIN) break;
          margin = m;
          price = priceFromCost(existing.unitCost ?? 0, margin);
        }
        if (price === existing.price) {
          return fail(state, ctx, 'err_at_limit', `${existing.name} is already at the ${dir > 0 ? 'highest' : 'lowest'} price this can suggest (₹${existing.price}). She can name an exact price instead.`, {
            item: existing.name,
          });
        }
        item = { ...existing, price, sheet: { ...existing.sheet, marginPct: margin } };
      } else {
        const round = existing.price >= 200 ? 10 : 5;
        const delta = Math.max(round, Math.round((existing.price * 0.1) / round) * round);
        const price = existing.price + dir * delta;
        if (price <= 0) return fail(state, ctx, 'err_at_limit', `${existing.name} cannot go lower than ₹${existing.price}.`, { item: existing.name });
        item = { ...existing, price };
      }
    } else {
      return fail(state, ctx, 'err_bad_input', 'Give a price, a step (up or down), or remove.');
    }
    const next = { ...state, items: upsertItem(state.items, item) };
    const costed = isCosted(item);
    const card = costed ? priceCard(item) : catalogCard(next);
    const p = costed ? profitAt(item.unitCost ?? 0, item.price, item.sheet?.units ?? 1, item.sheet?.hours ?? 0) : null;
    return {
      state: next,
      card,
      result: {
        saved: true,
        item: item.name,
        ...(existing ? { old_price: existing.price } : { added_to_rate_card: true }),
        price: item.price,
        ...(p ? { cost_per_unit: item.unitCost, saved_per_unit: p.profitPerUnit, per_hour: p.perHour } : {}),
        ...itemInsights(next, ctx, item.name),
      },
      chips: [costed || state.profile?.kind !== 'service' ? chip('make_poster', ctx.lang, item.name) : chip('rate_card', ctx.lang)],
    };
  },
});

// ------------------------------------------------------------------- add_order
const addOrder = def({
  name: 'add_order',
  description:
    'Write down a new order or appointment. One sentence can carry everything: "शर्मा आंटी को 10 जार शनिवार तक, 200 दे गईं" is customer, qty 10, day sat, advance 200. The total is worked out from the price list, so only pass total when she names the full amount. For a booking at a time (parlour, mehndi, fitting) pass time; a clash with another booking is refused. When she sells one thing, or names only a unit ("10 जार"), do not ask which item: leave item out or pass the unit word.',
  schema: z.object({
    customer: z.string().describe('Customer name as she said it. Reuse the exact spelling from state orders for a known customer.'),
    item: z.string().optional().describe('What is ordered. Copy the name from state items exactly as it is written there, in its own script; never translate or respell it (a unit word like "जार" means the item sold in that unit). Leave out when she has one item.'),
    qty: z.number().positive().optional().describe('How many. Default 1.'),
    day: z.string().describe(DAY_DESC),
    time: z.string().optional().describe('HH:MM, 24 hour, only for appointments. "दोपहर 2 बजे" is 14:00.'),
    hours: z.number().positive().optional().describe('Length of the appointment, if she says it'),
    total: z.number().min(0).optional().describe('Full amount for this order, only if she states it'),
    advance: z.number().min(0).optional().describe('Money already received for this order'),
    note: z.string().optional(),
  }),
  run(state, input, ctx) {
    const customer = input.customer.trim().replace(/\s+/g, ' ');
    if (!customer) return fail(state, ctx, 'err_bad_input', 'The customer name is missing. Ask who the order is for.');
    const due = resolveDay(input.day, ctx.today);
    if (!due) return fail(state, ctx, 'err_bad_day', `"${input.day}" is not a day this understands. Ask which day.`);
    const wanted = (input.item ?? '').trim();
    const item = findItem(state, wanted) ?? (!wanted && state.items.length === 1 ? state.items[0] : null);
    const qty = input.qty ?? 1;
    const itemName = item?.name ?? wanted;
    if (!itemName) return fail(state, ctx, 'err_bad_input', 'Which item is the order for? Use ask, with her item names as options. Nothing was saved.');
    if (input.total === undefined && !item) {
      return fail(state, ctx, 'err_no_item_price', `"${itemName}" is not in her price list, so the total cannot be worked out. Ask her the price of one, or the total for this order. Nothing was saved.`, {
        item: itemName,
      });
    }
    const total = rupees(input.total ?? qty * (item?.price ?? 0));
    const advance = rupees(input.advance ?? 0);
    if (advance > total) {
      return fail(state, ctx, 'err_advance_over', `The advance ₹${advance} is more than the order total ₹${total}. Check the numbers with her. Nothing was saved.`, { advance, total });
    }
    let time: string | undefined;
    let hours: number | undefined;
    if (input.time) {
      const t = parseTime(input.time);
      if (!t) return fail(state, ctx, 'err_bad_time', `"${input.time}" is not a time. Ask what time.`);
      time = t;
      hours = input.hours ?? (item?.sheet && item.sheet.units === 1 ? item.sheet.hours : undefined) ?? 1;
      const other = clashWith(state, due, time, hours);
      if (other) {
        return fail(
          state,
          ctx,
          'err_clash',
          `Clash: ${other.customer} is already booked on ${formatDay(due, ctx.lang)} at ${other.time} (${formatTime(other.time ?? '', ctx.lang)}) for ${other.hours ?? 1} hour(s). Nothing was saved. Use ask: the question must first say that this customer is already booked at that time, then ask for another time.`,
          { customer: other.customer, time: formatTime(other.time ?? '', ctx.lang) },
        );
      }
    }
    const known = matchName(customerNames(state), customer);
    const order: Order = {
      id: state.nextOrderId,
      customer: known && fold(known) === fold(customer) ? known : customer,
      item: itemName,
      qty,
      due,
      ...(time ? { time, hours } : {}),
      total,
      paid: advance,
      status: 'open',
      ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    };
    const ledger = advance > 0
      ? [...state.ledger, { id: entryId(state.ledger), date: ctx.today, kind: 'in' as const, amount: advance, note: `${order.customer} · ${itemName}`, orderId: order.id }]
      : state.ledger;
    const next: State = { ...state, orders: [...state.orders, order], ledger, nextOrderId: state.nextOrderId + 1 };
    const balance = balanceOf(order);
    return {
      state: next,
      card: { kind: 'order', order, balance },
      result: { saved: true, ...orderResult(order, ctx), advance },
      chips: balance > 0 ? [chip('payment_received', ctx.lang, order.customer), chip('reminder', ctx.lang, order.customer)] : [chip('today', ctx.lang)],
    };
  },
});

// -------------------------------------------------------------- record_payment
const recordPayment = def({
  name: 'record_payment',
  description:
    'Record money a customer paid for an order already written down. Pass amount, or full when she says all of it was paid ("पूरे पैसे दे दिए"). If she says the payment you just recorded had the wrong amount ("गलत, 300 था"), call this again with the right amount and correct_last true: it replaces that payment instead of adding a second one.',
  schema: z.object({
    customer: z.string().describe('Customer name. Reuse the exact spelling from state orders.'),
    amount: z.number().positive().optional().describe('Rupees received'),
    full: z.boolean().optional().describe('true when the whole balance was paid'),
    correct_last: z.boolean().optional().describe("true to replace this customer's most recent payment with this amount"),
  }),
  run(state, input, ctx) {
    const name = matchName(customerNames(state), input.customer);
    if (!name) return noCustomer(state, ctx, input.customer);
    const key = fold(name);
    let orders = state.orders;
    let ledger = state.ledger;
    let preferId: number | undefined;

    if (input.correct_last) {
      const ids = new Set(orders.filter((o) => fold(o.customer) === key).map((o) => o.id));
      let idx = -1;
      for (let i = ledger.length - 1; i >= 0; i--) {
        const e = ledger[i];
        if (e.kind === 'in' && e.orderId !== undefined && ids.has(e.orderId)) {
          idx = i;
          break;
        }
      }
      if (idx < 0) return fail(state, ctx, 'err_no_payment', `${name} has no earlier payment to correct.`, { customer: name });
      // One payment can be spread over several orders ("e7", "e7.2"): take back all of it.
      const base = ledger[idx].id.split('.')[0];
      const group = ledger.filter((e) => e.kind === 'in' && e.orderId !== undefined && ids.has(e.orderId) && (e.id === base || e.id.startsWith(`${base}.`)));
      preferId = group[0].orderId;
      for (const old of group) {
        orders = orders.map((o) => (o.id === old.orderId ? { ...o, paid: Math.max(0, o.paid - old.amount) } : o));
      }
      ledger = ledger.filter((e) => !group.includes(e));
    }

    const owing = orders
      .filter((o) => fold(o.customer) === key && balanceOf(o) > 0)
      .sort((a, b) => (a.id === preferId ? -1 : b.id === preferId ? 1 : a.id - b.id));
    const totalBalance = owing.reduce((s, o) => s + balanceOf(o), 0);
    if (!owing.length) return fail(state, ctx, 'err_no_balance', `${name} has no balance to pay. Nothing was saved.`, { customer: name });

    let amount: number;
    let targets: Order[];
    if (input.full) {
      // "Paid in full" clears the oldest order with a balance, as the spec says.
      targets = [owing[0]];
      amount = balanceOf(owing[0]);
      if (input.amount !== undefined && rupees(input.amount) !== amount) {
        const exact = owing.find((o) => balanceOf(o) === rupees(input.amount ?? 0));
        if (exact) targets = [exact];
        amount = balanceOf(targets[0]);
      }
    } else if (input.amount !== undefined) {
      amount = rupees(input.amount);
      if (amount > totalBalance) {
        return fail(state, ctx, 'err_over_balance', `₹${amount} is more than ${name}'s balance, which is ₹${totalBalance}. Nothing was saved. Tell her the balance and ask what to record.`, {
          customer: name,
          balance: totalBalance,
        });
      }
      const exact = preferId === undefined ? owing.find((o) => balanceOf(o) === amount) : undefined;
      targets = exact ? [exact] : owing;
    } else {
      return fail(state, ctx, 'err_need_amount', `The amount is missing. Ask how much ${name} paid. Their balance is ₹${totalBalance}.`, { customer: name });
    }

    let left = amount;
    let lastId = targets[0].id;
    let groupId = '';
    let part = 1;
    for (const t of targets) {
      if (left <= 0) break;
      const pay = Math.min(left, balanceOf(t));
      left -= pay;
      lastId = t.id;
      const id = groupId ? `${groupId}.${++part}` : entryId(ledger);
      groupId ||= id;
      orders = orders.map((o) => (o.id === t.id ? { ...o, paid: o.paid + pay } : o));
      ledger = [...ledger, { id, date: ctx.today, kind: 'in', amount: pay, note: `${name} · ${t.item}`, orderId: t.id }];
    }
    const next: State = { ...state, orders, ledger };
    const last = orders.find((o) => o.id === lastId) as Order;
    const orderBalance = balanceOf(last);
    // The card shows everything this customer still owes, across all her orders.
    const customerBalance = orders.filter((o) => fold(o.customer) === key).reduce((s, o) => s + balanceOf(o), 0);
    return {
      state: next,
      card: { kind: 'payment', customer: name, amount, balance: customerBalance },
      result: {
        saved: true,
        customer: name,
        received: amount,
        ...(input.correct_last ? { replaced_earlier_payment: true } : {}),
        order_id: last.id,
        balance_on_this_order: orderBalance,
        customer_total_balance: customerBalance,
        ...(customerBalance > orderBalance ? { note: 'This order is settled or part paid; the rest of her balance is on another order.' } : {}),
      },
      chips: [chip('month_account', ctx.lang), chip('who_owes', ctx.lang)],
    };
  },
});

// ---------------------------------------------------------------- update_order
const updateOrder = def({
  name: 'update_order',
  description:
    'Change an order already written down: mark it delivered or cancelled, move the day or time, or fix the quantity or total. Find it by id from state, or by customer (their latest open order).',
  schema: z.object({
    id: z.number().optional().describe('Order id from state'),
    customer: z.string().optional(),
    status: z.enum(['open', 'delivered', 'cancelled']).optional(),
    day: z.string().optional().describe(DAY_DESC),
    time: z.string().optional().describe('HH:MM, 24 hour'),
    qty: z.number().positive().optional(),
    total: z.number().min(0).optional(),
  }),
  run(state, input, ctx) {
    let order: Order | undefined;
    if (input.id !== undefined) order = state.orders.find((o) => o.id === input.id);
    if (!order && input.customer) {
      const name = matchName(state.orders.map((o) => o.customer), input.customer);
      if (!name) return noCustomer(state, ctx, input.customer);
      const theirs = state.orders.filter((o) => fold(o.customer) === fold(name)).sort((a, b) => b.id - a.id);
      order = theirs.find((o) => o.status === 'open') ?? theirs[0];
    }
    if (!order) return fail(state, ctx, 'err_no_order', 'That order was not found. Ask which customer.');
    const next: Order = { ...order };
    if (input.day) {
      const due = resolveDay(input.day, ctx.today);
      if (!due) return fail(state, ctx, 'err_bad_day', `"${input.day}" is not a day this understands. Ask which day.`);
      next.due = due;
    }
    if (input.time) {
      const t = parseTime(input.time);
      if (!t) return fail(state, ctx, 'err_bad_time', `"${input.time}" is not a time. Ask what time.`);
      next.time = t;
      next.hours = next.hours ?? 1;
    }
    if (input.qty !== undefined && input.qty !== order.qty) {
      const each = findItem(state, order.item)?.price ?? (order.qty > 0 ? order.total / order.qty : 0);
      next.qty = input.qty;
      if (input.total === undefined) next.total = rupees(each * input.qty);
    }
    if (input.total !== undefined) next.total = rupees(input.total);
    if (input.status) next.status = input.status;
    if (next.status === 'open' && next.time && (input.day || input.time)) {
      const other = clashWith(state, next.due, next.time, next.hours ?? 1, next.id);
      if (other) {
        return fail(state, ctx, 'err_clash', `Clash: ${other.customer} is already booked on ${formatDay(next.due, ctx.lang)} at ${other.time}. Nothing was changed. Use ask: the question must first say that this customer is already booked at that time, then ask for another time.`, {
          customer: other.customer,
          time: formatTime(other.time ?? '', ctx.lang),
        });
      }
    }
    const out: State = { ...state, orders: state.orders.map((o) => (o.id === next.id ? next : o)) };
    const balance = balanceOf(next);
    return {
      state: out,
      card: { kind: 'order', order: next, balance },
      result: { saved: true, ...orderResult(next, ctx) },
      chips: balance > 0 && next.status !== 'cancelled' ? [chip('payment_received', ctx.lang, next.customer), chip('reminder', ctx.lang, next.customer)] : [chip('today', ctx.lang)],
    };
  },
});

// ------------------------------------------------------------------------ show
const show = def({
  name: 'show',
  description:
    "Show one of her views. Read only. today: today's work and what is coming. week: the next seven days. ledger: this month's money in, spent, saved and still owed (\"इस महीने का हिसाब\"). catalog: her price list or rate card. customers: who has paid and who still owes (\"कौन बाकी है\").",
  schema: z.object({ view: z.enum(['today', 'week', 'ledger', 'catalog', 'customers']) }),
  run(state, input, ctx) {
    const L = ctx.lang;
    if (input.view === 'ledger') {
      const card = ledgerCard(state, ctx.today);
      return {
        state,
        card,
        result: { month: card.month, came_in: card.in, spent: card.out, saved: card.saved, still_owed_to_her: card.pending, entries: card.entries.length },
        chips: [chip('who_owes', L), chip('today', L)],
      };
    }
    if (input.view === 'catalog') {
      const card = catalogCard(state);
      return {
        state,
        card,
        result: { items: card.items.map((i) => ({ name: i.name, unit: i.unit, price: i.price, ...(i.unitCost !== undefined ? { cost: i.unitCost } : {}) })) },
        chips: [state.profile?.kind === 'service' ? chip('rate_card', L) : chip('make_poster', L), chip('work_price', L)],
      };
    }
    if (input.view === 'customers') {
      const card = customersCard(state);
      const owing = card.rows.filter((r) => r.balance > 0);
      return {
        state,
        card,
        result: {
          customers: card.rows.length,
          owing: owing.map((r) => ({ name: r.name, balance: r.balance })),
          total_owed_to_her: owing.reduce((s, r) => s + r.balance, 0),
        },
        chips: owing.length ? [chip('reminder', L, owing[0].name), chip('payment_received', L, owing[0].name)] : [chip('new_order', L)],
      };
    }
    const card = todayCard(state, ctx.today, 7);
    const brief = (o: Order) => ({
      customer: o.customer,
      item: o.item,
      qty: o.qty,
      due_label: formatDay(o.due, L, ctx.today),
      ...(o.time ? { time_label: formatTime(o.time, L) } : {}),
      balance: balanceOf(o),
    });
    return {
      state,
      card,
      result: {
        date: ctx.today,
        due_today_count: card.due.length,
        due_today: card.due.map(brief),
        upcoming_count: card.upcoming.length,
        upcoming: card.upcoming.slice(0, 8).map(brief),
        month: { came_in: card.month.in, spent: card.month.out, still_owed_to_her: card.month.pending },
      },
      chips: [chip('new_order', L), chip('payment_received', L), chip('month_account', L)],
    };
  },
});

// ----------------------------------------------------------------- make_poster
const makePoster = def({
  name: 'make_poster',
  description:
    'Make a poster she can send on WhatsApp. Call it straight away for "पोस्टर बनाओ"; never ask which poster. For one product pass item, or leave item out to use her only item or the one she priced last. For a list of her services and prices pass rate_card true; a shop that sells services gets the rate card when no item is named. Write the title and two short selling lines in her language, and one short line in English. Do not put prices in the lines; the poster shows the price from her price list.',
  schema: z.object({
    item: z.string().optional().describe('Item name from state, for a product poster'),
    rate_card: z.boolean().optional().describe('true for a poster listing all her services and prices'),
    title: z.string().optional().describe('Big heading, usually the item name or her shop name'),
    lines: z.array(z.string()).max(2).optional().describe('Two short lines in her language, under 6 words each'),
    line_en: z.string().optional().describe('One short line in English'),
  }),
  run(state, input, ctx) {
    const lines = (input.lines ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 2);
    const fill = lines.length ? lines : [line('poster_line1', ctx.lang), line('poster_line2', ctx.lang)];
    const lineEn = input.line_en?.trim() || undefined;
    const named = findItem(state, input.item);
    const wantsCard = input.rate_card || (!named && state.profile?.kind === 'service' && state.items.length > 1);
    if (wantsCard) {
      if (!state.items.length) return fail(state, ctx, 'err_no_item', 'Her rate card is empty. Ask for a service and its price first.', { item: input.item ?? '' });
      const title = input.title?.trim() || state.profile?.name || state.profile?.work || '';
      return {
        state,
        card: { kind: 'poster', variant: 'rate_card', title, lines: fill, lineEn, items: state.items },
        result: { made: 'rate_card', title, services: state.items.length },
      };
    }
    const item = named ?? (input.item?.trim() ? null : lastPricedItem(state));
    if (!item) {
      return fail(state, ctx, 'err_no_item', `"${input.item ?? ''}" is not in her price list. Work out its price first, or ask which item.`, { item: input.item ?? '' });
    }
    const title = input.title?.trim() || item.name;
    return {
      state,
      card: { kind: 'poster', variant: 'product', title, lines: fill, lineEn, price: item.price, unit: item.unit },
      result: { made: 'product', title, item: item.name, price: item.price, unit: item.unit },
    };
  },
});

// --------------------------------------------------------------- draft_message
const numbersIn = (s: string) => (s.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);

const draftMessage = def({
  name: 'draft_message',
  description:
    'Draft a polite WhatsApp message to a customer in her language: a payment reminder, order ready, thanks, or custom. Write the text yourself, short and warm, signed with her name. Where the amount due goes, write ₹{balance}; the server fills in the real figure.',
  schema: z.object({
    customer: z.string().describe('Customer name. Reuse the exact spelling from state orders.'),
    purpose: z.enum(['payment_reminder', 'order_ready', 'thanks', 'custom']),
    text: z.string().optional().describe('The message. Use ₹{balance} for the amount due.'),
  }),
  run(state, input, ctx) {
    const name = matchName(state.orders.map((o) => o.customer), input.customer);
    if (!name && input.purpose !== 'custom') return noCustomer(state, ctx, input.customer);
    const to = name ?? input.customer.trim();
    const theirs = state.orders.filter((o) => fold(o.customer) === fold(to));
    const balance = theirs.reduce((s, o) => s + balanceOf(o), 0);
    if (input.purpose === 'payment_reminder' && balance <= 0) {
      return fail(state, ctx, 'err_no_balance', `${to} has no balance, so there is nothing to remind them about.`, { customer: to });
    }
    const me = state.profile?.name ?? '';
    const template =
      input.purpose === 'custom' ? '' : line(`msg_${input.purpose}`, ctx.lang, { to, balance, me });
    let text = (input.text ?? '').trim().replace(/\{(balance|amount)\}/g, String(balance)).replace(/\{(name|customer)\}/g, to);
    if (!text) text = template;
    if (!text) return fail(state, ctx, 'err_bad_input', 'The message text is missing. Write it and call again.');
    if (input.purpose !== 'custom') {
      // Amounts come from state: any figure the model wrote that is not hers falls back to the template.
      const allowed = new Set<number>([balance, ...numbersIn(JSON.stringify(theirs)), ...numbersIn(theirs.map((o) => formatDay(o.due, ctx.lang)).join(' '))]);
      if (numbersIn(text.replace(/[,]/g, '')).some((n) => !allowed.has(n))) text = template;
    }
    return {
      state,
      card: { kind: 'message', to, text },
      result: { drafted: true, to, purpose: input.purpose, balance },
    };
  },
});

// --------------------------------------------------------------- find_tutorial
const findTutorial = def({
  name: 'find_tutorial',
  description: 'Give her YouTube and image search links for a design or technique she wants to see or learn, e.g. "arabic mehndi design", "blouse back neck design".',
  schema: z.object({ query: z.string().describe('Search words, in the language most likely to find good results') }),
  run(state, input, ctx) {
    const query = input.query.trim();
    if (!query) return fail(state, ctx, 'err_bad_input', 'The search words are missing.');
    const q = encodeURIComponent(query);
    return {
      state,
      card: { kind: 'links', query, youtube: `https://www.youtube.com/results?search_query=${q}`, images: `https://www.google.com/search?tbm=isch&q=${q}` },
      result: { found: true, query },
    };
  },
});

// ------------------------------------------------------------------------- ask
const ask = def({
  name: 'ask',
  description:
    'Ask her one short question when something a tool needs is missing or a number looks misheard. This ends your turn: the question is shown and read aloud as your reply, and the options become buttons. Write the question and every option in the language and script named in <reply_in>, whatever language the state block is in; a saved customer or item name used as an option stays as it is saved.',
  schema: z.object({
    question: z.string().describe('One short question, in the language and script named in <reply_in>'),
    options: z.array(z.string()).max(4).optional().describe('Up to four short answers she can tap, when the answer is a choice'),
  }),
  run(state, input) {
    const options = (input.options ?? []).map((s) => s.trim()).filter(Boolean).slice(0, 4);
    return { state, result: { asked: true }, ask: { question: input.question.trim(), options } };
  },
});

// ------------------------------------------------------------------------ undo
const undo = def({
  name: 'undo',
  description: 'Take back the last change that was saved ("वापस लो", "वो गलत था, हटा दो"). Restores her shop to how it was before that change.',
  schema: z.object({}),
  run(state, _input, ctx) {
    if (!ctx.undoState) return fail(state, ctx, 'err_no_undo', 'There is nothing to take back.');
    const next = ctx.undoState;
    return { state: next, card: todayCard(next, ctx.today), result: { restored: true }, chips: [chip('today', ctx.lang), chip('month_account', ctx.lang)] };
  },
});

// ------------------------------------------------------------------- calculate
/** + - * / and brackets over plain numbers. Returns null for anything else. */
export function evaluate(expression: string): number | null {
  const src = expression.replace(/[₹,\s]/g, '').replace(/×/g, '*').replace(/÷/g, '/');
  if (!src || !/^[0-9.+\-*/()%]+$/.test(src)) return null;
  let i = 0;
  const peek = () => src[i];
  function factor(): number {
    if (peek() === '-') { i++; return -factor(); }
    if (peek() === '(') { i++; const v = sum(); if (peek() !== ')') throw new Error('bracket'); i++; return v; }
    const m = /^\d+(\.\d+)?/.exec(src.slice(i));
    if (!m) throw new Error('number');
    i += m[0].length;
    let v = Number(m[0]);
    if (peek() === '%') { i++; v /= 100; }
    return v;
  }
  function product(): number {
    let v = factor();
    while (peek() === '*' || peek() === '/') { const op = src[i++]; const r = factor(); v = op === '*' ? v * r : v / r; }
    return v;
  }
  function sum(): number {
    let v = product();
    while (peek() === '+' || peek() === '-') { const op = src[i++]; const r = product(); v = op === '+' ? v + r : v - r; }
    return v;
  }
  try {
    const v = sum();
    return i === src.length && Number.isFinite(v) ? r2(v) : null;
  } catch {
    return null;
  }
}

const calculate = def({
  name: 'calculate',
  description:
    'Do arithmetic. Use it for every sum, difference, product, division or percentage you need that no other tool gives you: "how many must I sell to make 5000", "what if I sell 25 at 45", "10% off 450", "split 1200 over 40". Write the numbers into one expression with + - * / and brackets. You may call it several times. Changes nothing in her shop.',
  schema: z.object({
    expression: z.string().describe('For example "(80 + 200) / 10" or "45 * 25 - 1200"'),
    meaning: z.string().describe('What the answer is, in a few plain English words, e.g. "price per jar to keep 200"'),
  }),
  run(state, input, ctx) {
    const value = evaluate(input.expression);
    if (value === null) return { state, result: { error: 'That expression could not be worked out. Use only numbers, + - * / and brackets.' } };
    return { state, result: { expression: input.expression, value, meaning: input.meaning } };
  },
});

/** Fixed order, so the cached prompt prefix never changes. */
export const TOOLS = [
  saveProfile,
  priceBatch,
  priceService,
  setPrice,
  addOrder,
  recordPayment,
  updateOrder,
  show,
  makePoster,
  draftMessage,
  findTutorial,
  ask,
  undo,
  calculate,
] as const;

const BY_NAME = new Map<string, Def<z.ZodType>>(TOOLS.map((t) => [t.name, t as unknown as Def<z.ZodType>]));

export function isToolName(name: string): name is ToolName {
  return BY_NAME.has(name);
}

/** JSON Schema tool definitions for the Messages API. */
export function toolDefinitions(): { name: string; description: string; input_schema: { type: 'object'; [k: string]: unknown } }[] {
  return TOOLS.map((t) => {
    const { $schema: _drop, ...schema } = z.toJSONSchema(t.schema) as Record<string, unknown>;
    return { name: t.name, description: t.description, input_schema: { ...schema, type: 'object' as const } };
  });
}

/** Models sometimes send "40" for 40 or "true" for true. Repair only after a failed parse. */
function loosen(v: unknown): unknown {
  if (typeof v === 'string') {
    const s = v.trim().replace(/^₹\s*/, '').replace(/,(?=\d{3}\b)/g, '');
    if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
    if (s === 'true') return true;
    if (s === 'false') return false;
    return v;
  }
  if (Array.isArray(v)) return v.map(loosen);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).filter(([, x]) => x !== null).map(([k, x]) => [k, loosen(x)]));
  return v;
}

/** Validates the input and runs the tool. Never throws. */
export function runTool(name: string, state: State, rawInput: unknown, ctx: Ctx): ToolOut {
  const tool = BY_NAME.get(name);
  if (!tool) return { state, result: { error: `There is no tool called ${name}.` }, errorLine: line('err_bad_input', ctx.lang) };
  try {
    const raw = rawInput ?? {};
    let parsed = tool.schema.safeParse(raw);
    if (!parsed.success) parsed = tool.schema.safeParse(loosen(raw));
    if (!parsed.success) {
      const why = parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
      return { state, result: { error: `The input was not valid (${why}). If something is missing, ask her for it.` }, errorLine: line('err_bad_input', ctx.lang) };
    }
    return tool.run(state, parsed.data, ctx);
  } catch (e) {
    console.error(`[saathi] tool ${name} failed`, e instanceof Error ? e.message : e);
    return { state, result: { error: 'That could not be done. Nothing was saved.' }, errorLine: line('err_bad_input', ctx.lang) };
  }
}

export { addDays, weekdayKey };
