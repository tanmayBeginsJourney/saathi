// One turn: her words and her shop in, a stream of events out. With a key the Claude tool
// loop runs; without one, or if a model call fails, the rule parser answers instead.
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import type { Card, Chip, State, ToolName, TurnEvent, TurnRequest } from '../shared/types.js';
import { LANGS } from '../shared/types.js';
import { formatDay, formatTime, isIsoDay, weekdayKey } from '../shared/dates.js';
import { balanceOf, insights, isCosted, monthTotals } from '../shared/select.js';
import { profitAt } from '../shared/pricing.js';
import { chip, fallbackLine, line } from '../shared/lines.js';
import { SYSTEM_PROMPT } from './prompt.js';
import { isToolName, runTool, toolDefinitions, type Ctx } from './tools.js';
import { asciiDigits, brainTurn, plan, priorHistory, spokenNumbers } from './brain.js';

export const DEFAULT_MODEL = 'claude-haiku-5-5';
const MAX_MODEL_CALLS = 6;
const MODEL_TIMEOUT_MS = 12_000;

// ------------------------------------------------------------ request validation
const money = z.number().finite();
const itemSchema = z.object({
  id: z.string(),
  name: z.string(),
  unit: z.string(),
  price: money,
  unitCost: money.optional(),
  sheet: z
    .object({
      units: money,
      hours: money,
      marginPct: money,
      lines: z.array(z.object({ label: z.string(), amount: money, packing: z.boolean().optional() })),
    })
    .optional(),
});
const orderSchema = z.object({
  id: z.number().int(),
  customer: z.string(),
  item: z.string(),
  qty: money,
  due: z.string(),
  time: z.string().optional(),
  hours: money.optional(),
  total: money,
  paid: money,
  status: z.enum(['open', 'delivered', 'cancelled']),
  note: z.string().optional(),
});
const entrySchema = z.object({
  id: z.string(),
  date: z.string(),
  kind: z.enum(['in', 'out']),
  amount: money,
  note: z.string(),
  orderId: z.number().int().optional(),
});
const stateSchema = z.object({
  profile: z
    .object({
      name: z.string(),
      town: z.string(),
      work: z.string(),
      kind: z.enum(['goods', 'service']),
      upi: z.string().optional(),
      hourlyRate: money.optional(),
    })
    .nullable(),
  items: z.array(itemSchema),
  orders: z.array(orderSchema),
  ledger: z.array(entrySchema),
  nextOrderId: z.number().int().positive(),
});

export const turnRequestSchema = z.object({
  text: z.string().trim().min(1).max(2000),
  via: z.enum(['voice', 'chip', 'typed']).catch('typed'),
  history: z
    .array(z.object({ role: z.enum(['user', 'assistant']), text: z.string() }))
    .catch([])
    .transform((h) => h.slice(-12)),
  state: stateSchema,
  undoState: stateSchema.nullish().transform((s) => s ?? undefined),
  lang: z.enum(LANGS as [string, ...string[]]).catch('hi') as unknown as z.ZodType<TurnRequest['lang']>,
  today: z.string().refine(isIsoDay),
  now: z
    .string()
    .regex(/^\d{1,2}:\d{2}$/)
    .catch('12:00'),
});

export function parseTurnRequest(raw: unknown): TurnRequest | null {
  const r = turnRequestSchema.safeParse(raw);
  return r.success ? (r.data as TurnRequest) : null;
}

export function hasKey(): boolean {
  return !!process.env.ANTHROPIC_API_KEY?.trim();
}

// -------------------------------------------------------------------- the guard
/** Every number written with digits, in any Indian script, thousands commas removed. */
export function numbersIn(text: string): number[] {
  const t = asciiDigits(text).replace(/(\d),(?=\d{2,3}(\D|$))/g, '$1');
  return (t.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
}

/** Numbers in `say` that appear nowhere in the facts: tool results, the state block, her words. */
export function unknownNumbers(say: string, facts: string[]): number[] {
  const known = new Set<number>();
  for (const f of facts) {
    for (const n of numbersIn(f)) known.add(n);
    for (const n of spokenNumbers(f)) known.add(n);
  }
  return [...new Set(numbersIn(say))].filter((n) => !known.has(n));
}

/**
 * A reply with a number absent from the facts is replaced by the last card's fallback line.
 * With no card to fall back on (`keepRest`), only the sentences carrying such a number are dropped.
 */
export function guardSay(
  say: string,
  facts: string[],
  fallback: () => string,
  keepRest = false,
): { say: string; replaced: boolean; missing: number[] } {
  const missing = unknownNumbers(say, facts);
  if (!missing.length) return { say, replaced: false, missing };
  if (keepRest) {
    const kept = say
      .split(/(?<=[।.!?])\s+/u)
      .filter((s) => unknownNumbers(s, facts).length === 0)
      .join(' ')
      .trim();
    if (kept) return { say: kept, replaced: true, missing };
  }
  return { say: fallback(), replaced: true, missing };
}

// ------------------------------------------------------------ the reply language
// Marker words of Indian languages typed in Latin letters: Hindi, Marathi, Gujarati, Punjabi.
const ROMAN_INDIC = new Set(
  (
    'ka ke ki ko hai hain ho ne se tak par mein bane bana lage laga ghante ghanta daam dam hisab hisaab mahine mahina batao bata karo kar kiya diye diya banao dikhao kya kaun kiska kitna kitne aaj kal parso mera meri mere nahi nahin haan ji aur ya bhi wala wali abhi baki baaki paise paisa rupaye likho likh lo dena dene gayi gaya chahiye thoda zyada kam badhao badha ghatao tel aam masala achaar mehndi silai ' +
    'mala majha majhi maza mazi cha chi che aahe ahe aala aali ala ali zala zali paryant kaku kaka tai dile dila kela keli ani udya parva sathi pahije kiti kay ' +
    'chhe mane mara mari maru nu ni aapya apya aaje kale ben bhai joiye joie ketla ketlu ane mate ' +
    'da di ditte ditta mainu menu chahida chahidi kinne kinna hun te vich layi'
  ).split(' '),
);
// Function words only: loan words like order, jar, advance and payment are used in every language here.
const ENGLISH = new Set(
  'the is are was were my me who what how when by for wants want paid made took this that owes owe please make show and of to in on with her his she he they has have had gave give still much many from it you your a an at will i we does did not can'.split(' '),
);

export type Script = 'deva' | 'gujr' | 'guru' | 'taml' | 'telu' | 'latin';
const SCRIPTS: [Script, RegExp][] = [
  ['deva', /[ऀ-ॿ]/g],
  ['gujr', /[઀-૿]/g],
  ['guru', /[਀-੿]/g],
  ['taml', /[஀-௿]/g],
  ['telu', /[ఀ-౿]/g],
  ['latin', /[a-z]/gi],
];
const LANG_NAME: Record<TurnRequest['lang'], string> = {
  hi: 'Hindi, in Devanagari script',
  en: 'English',
  mr: 'Marathi, in Devanagari script',
  gu: 'Gujarati, in Gujarati script',
  pa: 'Punjabi, in Gurmukhi script',
  ta: 'Tamil, in Tamil script',
  te: 'Telugu, in Telugu script',
};
const LANG_SCRIPT: Record<TurnRequest['lang'], Script> = { hi: 'deva', en: 'latin', mr: 'deva', gu: 'gujr', pa: 'guru', ta: 'taml', te: 'telu' };
const ROMAN_NAME: Partial<Record<TurnRequest['lang'], string>> = { mr: 'Marathi', gu: 'Gujarati', pa: 'Punjabi' };

function scriptCounts(text: string): { best: Script | null; counts: Record<Script, number>; total: number } {
  const counts = { deva: 0, gujr: 0, guru: 0, taml: 0, telu: 0, latin: 0 };
  let best: Script | null = null;
  let total = 0;
  for (const [s, re] of SCRIPTS) {
    counts[s] = (text.match(re) ?? []).length;
    total += counts[s];
    if (counts[s] > (best ? counts[best] : 0)) best = s;
  }
  return { best, counts, total };
}

/** True when under half the letters of `text` are in the script the reply should use. */
export function wrongScript(text: string, script: Script): boolean {
  const { counts, total } = scriptCounts(text);
  return total >= 4 && counts[script] < total / 2;
}

/** The language and script to reply in, from her latest words alone; the pill only breaks ties. */
export function replyLanguage(text: string, lang: TurnRequest['lang']): { label: string; script: Script } {
  const { best } = scriptCounts(text);
  switch (best) {
    case 'gujr':
      return { label: LANG_NAME.gu, script: 'gujr' };
    case 'guru':
      return { label: LANG_NAME.pa, script: 'guru' };
    case 'taml':
      return { label: LANG_NAME.ta, script: 'taml' };
    case 'telu':
      return { label: LANG_NAME.te, script: 'telu' };
    case 'deva':
      return { label: lang === 'mr' ? LANG_NAME.mr : 'Hindi in Devanagari script (Marathi in Devanagari if her words are Marathi)', script: 'deva' };
    case 'latin': {
      const words = text.toLowerCase().match(/[a-z']+/g) ?? [];
      const indic = words.filter((w) => ROMAN_INDIC.has(w)).length;
      const eng = words.filter((w) => ENGLISH.has(w)).length;
      if (eng > indic && (eng >= 2 || lang === 'en')) return { label: 'English', script: 'latin' };
      if (indic === 0 && eng === 0 && lang === 'en') return { label: 'English', script: 'latin' };
      const named = ROMAN_NAME[lang];
      if (indic > eng || named) {
        const which = named
          ? `${named} typed in Latin letters (Hindi, Gujarati, Marathi or Punjabi in Latin letters if her words are that instead)`
          : 'Hinglish, that is Hindi typed in Latin letters, like "Ek jar ki laagat ₹30 hai, daam ₹40 rakhiye." (Marathi, Gujarati or Punjabi in Latin letters if her words are that instead)';
        return { label: `${which}. Latin letters only. Never English, never Devanagari.`, script: 'latin' };
      }
      return {
        label:
          'Latin letters only. If her words are English, English. If they are Hindi, Marathi, Gujarati or Punjabi typed in Latin letters, that same language in Latin letters, never English.',
        script: 'latin',
      };
    }
    default:
      return { label: LANG_NAME[lang], script: LANG_SCRIPT[lang] };
  }
}

export function replyIn(text: string, lang: TurnRequest['lang']): string {
  return replyLanguage(text, lang).label;
}

// --------------------------------------------------------------- the state block
export function stateBlock(state: State, ctx: Ctx): string {
  const month = monthTotals(state, ctx.today);
  const orders = state.orders
    .filter((o) => o.status === 'open' || balanceOf(o) > 0)
    .slice(-30)
    .map((o) => ({
      id: o.id,
      customer: o.customer,
      item: o.item,
      qty: o.qty,
      due: o.due,
      due_label: formatDay(o.due, ctx.lang, ctx.today),
      ...(o.time ? { time: o.time, time_label: formatTime(o.time, ctx.lang), hours: o.hours ?? 1 } : {}),
      total: o.total,
      paid: o.paid,
      balance: balanceOf(o),
      ...(o.status !== 'open' ? { status: o.status } : {}),
    }));
  const block = {
    today: `${ctx.today} (${weekdayKey(ctx.today)})`,
    time: ctx.now,
    profile: state.profile,
    items: state.items.map((i) => {
      const p = isCosted(i) && i.sheet ? profitAt(i.unitCost ?? 0, i.price, i.sheet.units, i.sheet.hours) : null;
      return {
        name: i.name,
        unit: i.unit,
        price: i.price,
        ...(i.unitCost !== undefined ? { cost: i.unitCost } : {}),
        ...(p && i.sheet ? { saved_per_unit: p.profitPerUnit, earns_per_hour: p.perHour, batch_units: i.sheet.units, batch_hours: i.sheet.hours } : {}),
        ...(i.sheet && !i.sheet.lines.length ? { hours: i.sheet.hours } : {}),
      };
    }),
    orders,
    month: { came_in: month.in, spent: month.out, still_owed_to_her: month.pending },
    insights: insights(state, ctx.today),
    can_undo: !!ctx.undoState,
  };
  return JSON.stringify(block);
}

// ------------------------------------------------------------------- the model
let client: Anthropic | null = null;
function getClient(): Anthropic {
  client ??= new Anthropic({ maxRetries: 0, timeout: MODEL_TIMEOUT_MS });
  return client;
}

const TOOL_DEFS = toolDefinitions();

export type ToolCall = { name: string; input: unknown; result: Record<string, unknown> };
export type TurnTrace = {
  brain: 'claude' | 'demo';
  fellBack: boolean;
  guardReplaced: boolean;
  calls: ToolCall[];
  say: string;
  chips: Chip[];
  state: State;
  wrote: boolean;
  modelCalls: number;
  error?: string;
};

type Emit = (e: TurnEvent) => void;

function demoTurn(req: TurnRequest, emit: Emit, fellBack: boolean, error?: string): TurnTrace {
  const t = brainTurn(req, emit);
  const calls: ToolCall[] = t.plan.kind === 'tool' ? [{ name: t.plan.tool, input: t.plan.input, result: {} }] : [];
  return { brain: 'demo', fellBack, guardReplaced: false, calls, say: t.say, chips: [], state: t.state, wrote: t.wrote, modelCalls: 0, error };
}

/** Runs one validated turn. Never throws: a model failure falls back to the rule parser. */
export async function runTurn(req: TurnRequest, emit: Emit, opts: { model?: string; forceDemo?: boolean } = {}): Promise<TurnTrace> {
  if (opts.forceDemo || !hasKey()) return demoTurn(req, emit, false);

  const ctx: Ctx = { today: req.today, now: req.now, lang: req.lang, undoState: req.undoState };
  const model = opts.model || process.env.SAATHI_MODEL?.trim() || DEFAULT_MODEL;
  const block = stateBlock(req.state, ctx);
  const history = priorHistory(req);
  while (history.length && history[0].role !== 'user') history.shift();

  const want = replyLanguage(req.text, req.lang);
  const replyTag = `<reply_in>${want.label}</reply_in>`;
  const messages: Anthropic.MessageParam[] = [
    ...history.map((m) => ({ role: m.role, content: m.text })),
    { role: 'user', content: `<state>${block}</state>\n\n${req.text}\n\n${replyTag}` },
  ];
  let languageRetries = 0;
  const callModel = async () => {
    const send = () =>
      getClient().messages.create(
        {
          model,
          max_tokens: 1024,
          thinking: { type: 'disabled' },
          output_config: { effort: 'low' },
          system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
          tools: TOOL_DEFS,
          messages,
        },
        { timeout: MODEL_TIMEOUT_MS, maxRetries: 0 },
      );
    try {
      return await send();
    } catch (e) {
      // One immediate second try for a dropped connection only; timeouts and API errors go to the rule parser.
      if (e instanceof Anthropic.APIConnectionError && !(e instanceof Anthropic.APIConnectionTimeoutError)) return await send();
      throw e;
    }
  };

  let state = req.state;
  const calls: ToolCall[] = [];
  const facts: string[] = [block, req.text, ...history.map((m) => m.text)];
  let lastCard: Card | undefined;
  let lastChips: Chip[] = [];
  let say = '';
  let asked: { question: string; options: string[] } | undefined;
  let modelCalls = 0;
  let error: string | undefined;

  try {
    for (; modelCalls < MAX_MODEL_CALLS; ) {
      modelCalls++;
      const res = await callModel();
      const text = res.content
        .filter((b): b is Anthropic.TextBlock => b.type === 'text')
        .map((b) => b.text)
        .join(' ')
        .trim();

      if (res.stop_reason === 'refusal') throw new Error('refusal');
      if (res.stop_reason !== 'tool_use') {
        // end_turn, or a reply cut at max_tokens: either way the text is the reply.
        say = text;
        // A reply in the wrong script is sent back once to be said again in hers.
        if (text && res.stop_reason === 'end_turn' && wrongScript(text, want.script) && languageRetries < 1 && modelCalls < MAX_MODEL_CALLS) {
          languageRetries++;
          messages.push({ role: 'assistant', content: text });
          messages.push({ role: 'user', content: `Say exactly that again in this language and script, changing nothing else. ${replyTag}` });
          continue;
        }
        break;
      }
      const uses = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use');
      if (!uses.length) {
        say = text;
        break;
      }
      messages.push({ role: 'assistant', content: res.content });
      const results: Anthropic.ToolResultBlockParam[] = [];
      for (const use of uses) {
        if (isToolName(use.name)) emit({ type: 'doing', tool: use.name });
        let out = runTool(use.name, state, use.input, ctx);
        if (out.ask) {
          // The question and its options must be in her language too. Saved names stay as saved.
          const saved = new Set([...state.orders.map((o) => o.customer.trim()), ...state.items.flatMap((i) => [i.name, i.unit])]);
          const off = (o: string) => !saved.has(o.trim()) && wrongScript(o, want.script);
          if (wrongScript(out.ask.question, want.script) || out.ask.options.some(off)) {
            if (languageRetries < 1) {
              // Hand it back once instead of showing it.
              languageRetries++;
              out = { state, result: { error: `The question or an option is in the wrong language. Call ask again with the question and every option written in: ${want.label}` } };
            } else {
              out.ask.options = out.ask.options.filter((o) => !off(o));
            }
          }
        }
        state = out.state;
        calls.push({ name: use.name, input: use.input, result: out.result });
        const json = JSON.stringify(out.result);
        facts.push(json);
        if (out.card && isToolName(use.name)) {
          lastCard = out.card;
          lastChips = out.chips ?? [];
          emit({ type: 'card', card: out.card, tool: use.name });
        }
        if (out.ask) asked = out.ask;
        results.push({ type: 'tool_result', tool_use_id: use.id, content: json, ...(out.result.error !== undefined ? { is_error: true } : {}) });
      }
      if (asked) break;
      // The reminder rides with the tool results, where the reply is about to be written.
      messages.push({ role: 'user', content: [...results, { type: 'text', text: replyTag }] });
    }
  } catch (e) {
    error = e instanceof Anthropic.APIError ? `api ${e.status ?? ''} ${e.name}` : e instanceof Error ? e.message : 'unknown';
    console.error(`[saathi] model call failed (${error}); using the rule parser`);
    // Nothing has run yet: let the rule parser take the whole turn.
    if (!calls.length) return demoTurn(req, emit, true, error);
    say = '';
  }

  // She asked to see something and the model answered from the state block without a card:
  // show is read-only, so put the card on screen anyway when the rule parser reads it as a view.
  if (!calls.length && !asked && !error) {
    try {
      const p = plan(req);
      if (p.kind === 'tool' && p.tool === 'show') {
        emit({ type: 'doing', tool: 'show' });
        const out = runTool('show', state, p.input, ctx);
        calls.push({ name: 'show', input: p.input, result: out.result });
        facts.push(JSON.stringify(out.result));
        if (out.card) {
          lastCard = out.card;
          lastChips = out.chips ?? [];
          emit({ type: 'card', card: out.card, tool: 'show' });
        }
      }
    } catch {
      /* the reply stands on its own */
    }
  }

  const fallback = () =>
    lastCard ? fallbackLine(lastCard, req.lang, { today: req.today }) : line(error ? 'retry' : 'unsure', req.lang);

  let guardReplaced = false;
  let chips: Chip[];
  if (asked) {
    say = asked.question || fallback();
    chips = asked.options.map((label) => ({ label }));
  } else {
    if (!say) say = fallback();
    else {
      const g = guardSay(say, facts, fallback, !lastCard);
      if (g.replaced) {
        console.warn(`[saathi] guard replaced a reply; numbers not in the facts: ${g.missing.join(', ')}. It was: ${say}`);
        guardReplaced = true;
        say = g.say;
      }
    }
    chips = lastChips;
    // A reply with no card still gets something to tap: the fix for whatever her numbers flag.
    if (!chips.length && state.profile) {
      chips = insights(state, req.today)
        .map((i) => ('item' in i ? chip('raise_price', req.lang, i.item) : chip('reminder', req.lang, i.customer)))
        .filter((c, k, list) => list.findIndex((x) => x.say === c.say) === k);
      if (!chips.length) chips = [chip('today', req.lang), chip('month_account', req.lang)];
    }
  }
  chips = chips.slice(0, asked ? 4 : 3);

  const wrote = state !== req.state;
  emit({ type: 'say', text: say });
  emit({ type: 'chips', chips });
  emit({ type: 'state', state, wrote });
  return { brain: 'claude', fellBack: false, guardReplaced, calls, say, chips, state, wrote, modelCalls, error };
}

export type { ToolName };
