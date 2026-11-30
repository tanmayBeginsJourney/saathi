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
// Low keeps a turn near two seconds. SAATHI_EFFORT=medium trades latency for a little more care.
const effort = () => (['low', 'medium', 'high'] as const).find((e) => e === process.env.SAATHI_EFFORT?.trim()) ?? 'low';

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

// A picture she attached: base64 without the data: prefix, capped at about 2.5 MB of text.
export const photoSchema = z.object({
  mime: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  data: z
    .string()
    .min(16)
    .max(2_500_000)
    .regex(/^[A-Za-z0-9+/]+=*$/),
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
  // A photo that is not valid is dropped, not a reason to refuse her words.
  photo: photoSchema
    .nullish()
    .catch(undefined)
    .transform((p) => p ?? undefined),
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

// A number is "money" when a rupee sign or word sits next to it. Those are never let through unchecked.
const MONEY_BEFORE = /(?:₹|\brs\.?|\binr|रु\.?)\s*$/i;
const MONEY_AFTER = /^\s*(?:\/-|रुपय|रुपए|रुपये|रुपया|रु(?![ऀ-ॿ])|rupee|rupay|rupaiy|rs\b|રૂપિયા|ਰੁਪ|ரூபா|రూపా)/i;

/** The numbers in `say` written as money: "₹250", "250 रुपये", "Rs 250". */
export function moneyNumbers(say: string): number[] {
  const t = asciiDigits(say).replace(/(\d),(?=\d{2,3}(\D|$))/g, '$1');
  const out: number[] = [];
  for (const m of t.matchAll(/\d+(?:\.\d+)?/g)) {
    const at = m.index ?? 0;
    if (MONEY_BEFORE.test(t.slice(Math.max(0, at - 5), at)) || MONEY_AFTER.test(t.slice(at + m[0].length, at + m[0].length + 14))) out.push(Number(m[0]));
  }
  return out;
}

/**
 * Plain restatements she can check with her own eyes: how many orders, items and customers
 * there are, and the clock. They are true by construction, so the guard treats them as facts.
 */
export function plainFacts(state: State, ctx: Pick<Ctx, 'today' | 'now'>): string {
  const open = state.orders.filter((o) => o.status === 'open');
  const owing = new Set(state.orders.filter((o) => balanceOf(o) > 0).map((o) => o.customer));
  const counts = [
    state.orders.length,
    open.length,
    open.filter((o) => o.due === ctx.today).length,
    open.filter((o) => o.due > ctx.today).length,
    owing.size,
    new Set(state.orders.map((o) => o.customer)).size,
    state.items.length,
  ];
  return `counts ${counts.join(' ')} clock ${ctx.now.replace(':', ' ')} ${Number(ctx.now.split(':')[0]) % 12 || 12}`;
}

/**
 * The last line of defence, after the model has had one chance to say it again: sentences
 * carrying a number absent from the facts are dropped, and if nothing is left the card's
 * fallback line is used. `keepRest` false replaces the whole reply at once.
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

// With thinking off, the model now and then writes its planning into the reply. She must never hear that.
const NOTES =
  /\b(she(?:'s| is) (?:asking|saying|telling)|the user|her (?:state block|latest message)|i (?:should|need to|must|can mention|will (?:reply|answer|call))|no tools? (?:is |are )?needed|reply in (?:hinglish|hindi|english|marathi|gujarati|punjabi|tamil|telugu)|my (?:earlier |own )?(?:notes|reasoning|instructions)|i (?:won'?t|will not|am not going to|'m not going to) (?:repeat|reproduce|share|be sharing)|sorry about that|i'?ll keep to|said_before|reply_in|<\/?reminder|under \d+ words|two short sentences|tool call|state block|price_batch|price_service|set_price|add_order|record_payment|update_order|make_poster|draft_message|find_tutorial|save_profile|target_profit)\b/i;

const SUM_CUE = /कित|kitn|how much|how many|what if|percent|परसेंट|प्रतिशत|%|छूट|discount|எவ்வளவு|ఎంత|કેટલ|किती|ਕਿੰਨ/i;

/** True when she asked for a figure and gave the numbers to work it out from. */
export function asksForASum(text: string): boolean {
  return SUM_CUE.test(text) && numbersIn(text).length >= 2;
}

/** True when the reply reads like notes to self rather than words for her. */
export function looksLikeNotes(say: string): boolean {
  return NOTES.test(say);
}

/** Typography only: a spoken reply is one paragraph with no markdown and no exclamation marks. */
export function tidy(say: string, script: Script): string {
  return say
    .replace(/\s*\n+\s*/g, ' ')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s*!+/g, script === 'deva' || script === 'guru' ? '।' : '.')
    .replace(/([।.?])[।.]+/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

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
  /** How the reply was shaped after the model wrote it: for the eval's rigidity count. */
  guardRewrites: number;
  languageRetries: number;
  serverShow: boolean;
  error?: string;
};

type Emit = (e: TurnEvent) => void;

function demoTurn(req: TurnRequest, emit: Emit, fellBack: boolean, error?: string): TurnTrace {
  const t = brainTurn(req, emit);
  const calls: ToolCall[] = t.plan.kind === 'tool' ? [{ name: t.plan.tool, input: t.plan.input, result: {} }] : [];
  return { brain: 'demo', fellBack, guardReplaced: false, calls, say: t.say, chips: [], state: t.state, wrote: t.wrote, modelCalls: 0, guardRewrites: 0, languageRetries: 0, serverShow: false, error };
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
  // Her last few replies from Saathi, so this one does not open or run the same way.
  const recent = [...new Set(history.filter((m) => m.role === 'assistant' && m.text.trim().split(/\s+/).length >= 3).map((m) => m.text.trim()))].slice(-3);
  const saidBefore = recent.length ? `<said_before>\n${recent.map((t) => `- ${t}`).join('\n')}\n</said_before>` : '<said_before>nothing yet</said_before>';
  // Said last, where the reply is about to be written: the few habits that make her sound like a person.
  const reminder = `<reminder>Spoken aloud: at most two short sentences, under 30 words; a third only for advice or an explanation she asked for. Begin differently from every line in said_before, with a different sentence shape, and not with her name. For a greeting, thanks, small talk, a joke or a feeling: no rupee figures, and at most one passing mention of her work, often none.</reminder>`;
  const closing = `${saidBefore}\n${reminder}\n${replyTag}`;
  const messages: Anthropic.MessageParam[] = [
    ...history.map((m) => ({ role: m.role, content: m.text })),
    {
      role: 'user',
      content: req.photo
        ? [
            { type: 'text', text: `<state>${block}</state>\n\nShe attached this photo, then spoke:` },
            { type: 'image', source: { type: 'base64', media_type: req.photo.mime, data: req.photo.data } },
            { type: 'text', text: `${req.text}\n\n${closing}` },
          ]
        : `<state>${block}</state>\n\n${req.text}\n\n${closing}`,
    },
  ];
  let languageRetries = 0;
  const callModel = async (talkOnly = false) => {
    const send = () =>
      getClient().messages.create(
        {
          model,
          max_tokens: 1024,
          thinking: { type: 'disabled' },
          output_config: { effort: effort() },
          system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
          tools: TOOL_DEFS,
          ...(talkOnly ? { tool_choice: { type: 'none' as const } } : {}),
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
  const facts: string[] = [block, plainFacts(req.state, ctx), req.text, ...history.map((m) => m.text)];
  let lastCard: Card | undefined;
  let lastChips: Chip[] = [];
  let say = '';
  let asked: { question: string; options: string[] } | undefined;
  let modelCalls = 0;
  let error: string | undefined;
  let serverShow = false;
  let guardRewrites = 0;
  let lastStop: string | null = null;
  let sumRetried = false;

  try {
    for (; modelCalls < MAX_MODEL_CALLS; ) {
      modelCalls++;
      const res = await callModel();
      const text = res.content
        .filter((b): b is Anthropic.TextBlock => b.type === 'text')
        .map((b) => b.text)
        .join(' ')
        .trim();

      lastStop = res.stop_reason;
      if (res.stop_reason === 'refusal') throw new Error('refusal');
      if (res.stop_reason !== 'tool_use') {
        // end_turn, or a reply cut at max_tokens: either way the text is the reply.
        say = text;
        // A reply in the wrong script is sent back once to be said again in hers.
        if (text && res.stop_reason === 'end_turn' && languageRetries < 1 && modelCalls < MAX_MODEL_CALLS) {
          const notes = looksLikeNotes(text);
          // U+FFFD is a letter the model garbled; the sentence is said again rather than spoken broken.
          // She asked for a figure and the model answered without working it out: send it back to do the sum.
          if (!notes && !calls.length && !sumRetried && asksForASum(req.text)) {
            sumRetried = true;
            messages.push({ role: 'assistant', content: text });
            messages.push({
              role: 'user',
              content: `She gave you the numbers and asked for a figure. Work it out now with calculate (or price_batch with target_profit when she wants a price that earns a set amount), then tell her the answer as a number in the first sentence. Do not ask her anything. ${replyTag}`,
            });
            continue;
          }
          if (notes || text.includes('\uFFFD') || wrongScript(text, want.script)) {
            languageRetries++;
            messages.push({ role: 'assistant', content: text });
            messages.push({
              role: 'user',
              content: notes
                ? `That contained notes to yourself, which she would hear read aloud. Write only the words Saathi says to her about what she asked: no apology, no mention of this correction, nothing else. ${replyTag}`
                : `Say exactly that again in this language and script, changing nothing else. ${replyTag}`,
            });
            continue;
          }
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
      messages.push({ role: 'user', content: [...results, { type: 'text', text: closing }] });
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
      // Only a short, plain request to see something; a longer sentence that merely mentions the week or the account is talk.
      if (p.kind === 'tool' && p.tool === 'show' && !req.photo && req.text.trim().split(/\s+/).length <= 7) {
        serverShow = true;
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
    lastCard ? fallbackLine(lastCard, req.lang, { today: req.today, seed: req.text }) : line(error ? 'retry' : 'unsure', req.lang, {}, req.text);

  let guardReplaced = false;
  let chips: Chip[];
  if (asked) {
    say = asked.question || fallback();
    chips = asked.options.map((label) => ({ label }));
  } else {
    if (!say) say = fallback();
    else {
      // In plain conversation, with no tool called, a number that is not written as money is
      // general knowledge (a year, a quantity in a recipe) and is hers to hear. Money is always checked.
      if (!calls.length) {
        const money = new Set(moneyNumbers(say));
        const free = unknownNumbers(say, facts).filter((n) => !money.has(n));
        if (free.length) facts.push(free.join(' '));
      }
      let missing = unknownNumbers(say, facts);
      // A number that is in no tool result, not in her shop and not in her words: hand the reply
      // back once to be said again without it, in the same voice, rather than swapping in a canned line.
      if (missing.length && !error && lastStop === 'end_turn') {
        guardRewrites++;
        console.warn(`[saathi] guard asked for a rewrite; numbers not in the facts: ${missing.join(', ')}. It was: ${say}`);
        try {
          messages.push({ role: 'assistant', content: say });
          messages.push({
            role: 'user',
            content: `A check on your last reply: the figures ${missing.join(', ')} are not in her records, a tool result or her own words. If any of them is about her shop, her money, her orders or her customers, say the reply again in the same warm voice without that figure, keeping everything else, and do not work out any figure yourself. If they are only general knowledge that has nothing to do with her shop (a year in history, a quantity in a recipe, an age), repeat your reply exactly as it was. Reply with the wording only.\n${replyTag}`,
          });
          modelCalls++;
          const res = await callModel(true);
          const again = res.content
            .filter((b): b is Anthropic.TextBlock => b.type === 'text')
            .map((b) => b.text)
            .join(' ')
            .trim();
          if (again && !wrongScript(again, want.script)) {
            say = again;
            missing = unknownNumbers(say, facts);
            // General knowledge she asked for (a year, a quantity in a recipe): no tool ran, the model
            // kept it on a second look, and it is not written as money. That may stand.
            if (missing.length && !calls.length && !moneyNumbers(say).some((n) => missing.includes(n))) missing = [];
          }
        } catch (e) {
          console.error('[saathi] guard rewrite failed', e instanceof Error ? e.message : e);
        }
      }
      if (missing.length) {
        const g = guardSay(say, facts, fallback, true);
        console.warn(`[saathi] guard cut a reply; numbers not in the facts: ${g.missing.join(', ')}. It was: ${say}`);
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

  // Notes that survived the second try are never spoken.
  if (!asked && looksLikeNotes(say)) {
    console.warn(`[saathi] reply read like notes and was replaced. It was: ${say}`);
    guardReplaced = true;
    say = fallback();
  }
  say = tidy(say, want.script);
  const wrote = state !== req.state;
  emit({ type: 'say', text: say });
  emit({ type: 'chips', chips });
  emit({ type: 'state', state, wrote });
  return { brain: 'claude', fellBack: false, guardReplaced, calls, say, chips, state, wrote, modelCalls, guardRewrites, languageRetries, serverShow, error };
}

export type { ToolName };
