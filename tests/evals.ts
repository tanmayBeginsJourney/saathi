// npm run eval: runs spoken sentences through the real agent, in process, and prints
// pass or fail on the tool called and its key arguments, plus the turn's latency.
// The chat lines check the voice instead: answered, kind, short, in her script, never canned.
// `npm run eval -- chat` runs only the lines whose name contains "chat".
// Needs ANTHROPIC_API_KEY (from the environment or .env).
import { readFileSync } from 'node:fs';
import type { Lang, Photo, State, TurnRequest } from '../shared/types.js';
import { EMPTY_STATE } from '../shared/types.js';
import { seedShop } from '../shared/seed.js';
import { everyLine } from '../shared/lines.js';
import { DEFAULT_MODEL, hasKey, runTurn, type TurnTrace } from '../server/agent.js';
import { runTool } from '../server/tools.js';

try {
  process.loadEnvFile();
} catch {
  /* no .env file */
}

const TODAY = '2026-11-30'; // a Monday; Friday is 2026-12-04, Saturday 2026-12-05
const ctx = { today: TODAY, now: '10:00', lang: 'hi' as Lang };
const seed = () => seedShop('sunita', TODAY);
const rita = () => seedShop('rita', TODAY);

type Script = 'deva' | 'latin' | 'gujr' | 'guru' | 'taml' | 'telu';
const RANGES: Record<Script, RegExp> = {
  deva: /[ऀ-ॿ]/g,
  latin: /[a-z]/gi,
  gujr: /[઀-૿]/g,
  guru: /[਀-੿]/g,
  taml: /[஀-௿]/g,
  telu: /[ఀ-౿]/g,
};
function scriptOf(text: string): Script {
  let best: Script = 'latin';
  let n = -1;
  for (const s of Object.keys(RANGES) as Script[]) {
    const c = (text.match(RANGES[s]) ?? []).length;
    if (c > n) {
      n = c;
      best = s;
    }
  }
  return best;
}

type Check = (t: TurnTrace, before: State, prev?: TurnTrace) => string | null; // null = pass, else the reason
// `pre` is said first, in the same conversation; the case is then judged on the reply to `text`.
type Case = { name: string; pre?: string; photo?: Photo; text: string; state: State; lang?: Lang; script: Script; via?: TurnRequest['via']; history?: TurnRequest['history']; undoState?: State; check: Check };

const WRITES = new Set(['save_profile', 'price_batch', 'price_service', 'set_price', 'add_order', 'record_payment', 'update_order', 'undo']);
const callOf = (t: TurnTrace, name: string) => t.calls.find((c) => c.name === name);
const inputOf = (t: TurnTrace, name: string) => (callOf(t, name)?.input ?? null) as Record<string, any> | null;
const lastOrder = (t: TurnTrace) => t.state.orders[t.state.orders.length - 1];
const all = (...checks: Check[]): Check => (t, b, p) => checks.map((c) => c(t, b, p)).find((r) => r !== null) ?? null;
const called = (name: string): Check => (t) => (callOf(t, name) ? null : `expected ${name}, got [${t.calls.map((c) => c.name).join(', ') || 'no tool'}]`);
const ok = (name: string): Check => (t) => {
  const c = callOf(t, name);
  if (!c) return `expected ${name}, got [${t.calls.map((x) => x.name).join(', ') || 'no tool'}]`;
  const good = t.calls.filter((x) => x.name === name).some((x) => x.result.error === undefined);
  return good ? null : `${name} returned an error: ${String(c.result.error)}`;
};
const ENGLISH_WORDS = new Set('the is are has have been was will for with and of saved order you your she her owes still'.split(' '));
const englishWords = (s: string) => (s.toLowerCase().match(/[a-z']+/g) ?? []).filter((w) => ENGLISH_WORDS.has(w)).length;
// "order" alone is a loan word in every language here; three or more English words means an English sentence.
const notEnglish: Check = (t) => (englishWords(t.say) >= 3 ? 'reply is in English; it should be the same language in Latin letters' : null);
const noAsk: Check =(t) => (t.calls.some((c) => c.name === 'ask') ? 'should act, not ask' : null);
const where = (label: string, pred: (t: TurnTrace, before: State) => boolean): Check => (t, b) => (pred(t, b) ? null : label);

const batchCheck = (amounts: number[], units: number, hours: number): Check =>
  all(
    ok('price_batch'),
    where(`lines should be ${amounts.join('+')}, units ${units}, hours ${hours}`, (t) => {
      const i = inputOf(t, 'price_batch');
      const got = ((i?.lines ?? []) as { amount: number }[]).map((l) => Number(l.amount)).sort((a, b) => a - b);
      return JSON.stringify(got) === JSON.stringify([...amounts].sort((a, b) => a - b)) && Number(i?.units) === units && Number(i?.hours) === hours;
    }),
  );
const orderCheck = (want: { qty: number; due: string; paid?: number; customer?: RegExp }): Check =>
  all(
    ok('add_order'),
    where(`order should be qty ${want.qty}, due ${want.due}, paid ${want.paid ?? 0}`, (t, b) => {
      const o = lastOrder(t);
      return t.state.orders.length === b.orders.length + 1 && o.qty === want.qty && o.due === want.due && o.paid === (want.paid ?? 0) && (!want.customer || want.customer.test(o.customer));
    }),
  );
const paymentCheck = (customer: string, amount: number): Check =>
  all(
    ok('record_payment'),
    where(`${customer} should have paid ${amount} more`, (t, b) => {
      const sum = (s: State) => s.orders.filter((o) => o.customer === customer).reduce((n, o) => n + o.paid, 0);
      return sum(t.state) - sum(b) === amount && t.state.orders.length === b.orders.length;
    }),
  );

// Small rendered test pictures: a typed Hindi order note, and a plain orange jar shape.
const picture = (file: string): Photo => ({ mime: 'image/jpeg', data: readFileSync(new URL(`./fixtures/${file}`, import.meta.url)).toString('base64') });

// ---- the voice: lines that need no tool, only a good answer
const CANNED = new Set(everyLine());
const BANNED: RegExp[] = [
  /बिज़नेस में (ही )?मदद/,
  /(सिर्फ़|सिर्फ|केवल) (आपके )?(काम|बिज़नेस|दुकान|हिसाब)[^।]*(मदद|बात)/,
  /मदद के लिए (यहाँ|यहां|हाज़िर)/,
  /और कुछ मदद/,
  /बधाई/,
  /बहुत (बढ़िया|अच्छा) सवाल/,
  /i (can )?only help/i,
  /i'?m here to help|i am here to help/i,
  /happy to help|great question|congratulations|as an ai|let me know|anything else|certainly/i,
  /sirf (aapke )?(kaam|business)|madad ke liye (yahan|yahaan)/i,
];
const wordsIn = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;
const opening = (s: string, n: number) =>
  s
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .slice(0, n)
    .join(' ');
const voice: Check = (t) => {
  const say = t.say.trim();
  if (!say) return 'empty reply';
  if (wordsIn(say) > 40) return `reply is ${wordsIn(say)} words; 40 is the limit`;
  if (CANNED.has(say)) return 'reply is a canned line, not her own words';
  const bad = BANNED.find((re) => re.test(say));
  if (bad) return `reply uses a banned phrase (${bad.source})`;
  if (t.guardReplaced) return 'the number guard cut the reply';
  if (/[!*#_]|\n/.test(say)) return 'reply has an exclamation mark, markdown or a line break';
  return null;
};
/** Small talk and general questions: answered in words, with no tool and no card. */
const chat = (...extra: Check[]): Check => all(where('no tool should be called', (t) => t.calls.length === 0 && !t.wrote), voice, ...extra);
const says = (label: string, re: RegExp): Check => where(label, (t) => re.test(t.say));
// Two replies share an opening when their first word matches, or when they run the same way once
// the customer's name and the numbers are taken out ("X के 10 जार ... लिख लिए" twice is one form filled in twice).
const freshOpening: Check = (t, before, prev) => {
  if (!prev) return 'the first turn did not run';
  const names = [...new Set([...before.orders, ...t.state.orders].map((o) => o.customer))].sort((a, b) => b.length - a.length);
  const bare = (say: string) => {
    let x = say.replace(/[\d₹,]+/g, ' ');
    for (const n of names) x = x.split(n).join(' ');
    return x.replace(/\b(sharma aunty|gupta ji|verma ji|varma ji|rekha ji|meena)\b/gi, ' ');
  };
  if (opening(t.say, 1) === opening(prev.say, 1)) return `both replies open with "${opening(t.say, 1)}"; the first was: ${prev.say}`;
  if (opening(bare(t.say), 2) === opening(bare(prev.say), 2)) return `both replies run the same way after the name ("${opening(bare(t.say), 2)}"); the first was: ${prev.say}`;
  return null;
};

// Fixtures built with the real tools, so they are always consistent.
const afterOrder = runTool('add_order', runTool('set_price', seed(), { item: 'आम का अचार', step: 'up' }, ctx).state, { customer: 'शर्मा आंटी', item: 'आम का अचार', qty: 10, day: 'sat', advance: 200 }, ctx).state;
const bigOrder = runTool('add_order', seed(), { customer: 'रेखा जी', item: 'आम का अचार', qty: 10, day: 'sat' }, ctx).state; // total 400
const afterWrongPayment = runTool('record_payment', bigOrder, { customer: 'रेखा जी', amount: 250 }, ctx).state;
const lowHourly: State = {
  ...EMPTY_STATE,
  profile: { name: 'कमला', town: 'इंदौर', work: 'बेसन के लड्डू', kind: 'goods' },
  items: [{ id: 'बेसन-के-लड्डू', name: 'बेसन के लड्डू', unit: 'डिब्बा', price: 65, unitCost: 50, sheet: { units: 10, hours: 5, marginPct: 30, lines: [{ label: 'सामान', amount: 500 }] } }],
};

const CASES: Case[] = [
  { name: 'hi  cost list', text: 'आम 400, तेल 180, मसाला 150, जार 470, 40 जार बने, 4 घंटे लगे', state: seed(), script: 'deva', check: all(batchCheck([400, 180, 150, 470], 40, 4), where('price should be 40', (t) => t.state.items[0].price === 40)) },
  { name: 'hinglish cost list', text: 'aam 400, tel 180, masala 150, jar 470, 40 jar bane, 4 ghante lage', state: seed(), script: 'latin', check: batchCheck([400, 180, 150, 470], 40, 4) },
  { name: 'hi  chip raise price', text: 'दाम बढ़ाओ: आम का अचार', via: 'chip', state: seed(), script: 'deva', check: all(ok('set_price'), where('price should be 45', (t) => t.state.items[0].price === 45)) },
  { name: 'hinglish raise price', text: 'daam thoda badha do', state: seed(), script: 'latin', check: all(ok('set_price'), where('price should be 45', (t) => t.state.items[0].price === 45)) },
  { name: 'hi  chip poster', text: 'पोस्टर बनाओ: आम का अचार', via: 'chip', state: seed(), script: 'deva', check: all(ok('make_poster'), where('nothing should be written', (t) => !t.wrote)) },
  { name: 'hi  order', text: 'शर्मा आंटी, 10 जार, शनिवार तक, 200 एडवांस', state: seed(), script: 'deva', check: orderCheck({ qty: 10, due: '2026-12-05', paid: 200, customer: /^शर्मा आंटी$/ }) },
  { name: 'hinglish order', text: 'Sharma aunty ko 10 jar shanivar tak dene hain, 200 advance de gayi', state: seed(), script: 'latin', check: orderCheck({ qty: 10, due: '2026-12-05', paid: 200 }) },
  { name: 'hi  payment', text: 'शर्मा आंटी ने 250 दे दिए', state: afterOrder, script: 'deva', check: paymentCheck('शर्मा आंटी', 250) },
  { name: 'hinglish payment', text: 'Gupta ji ne 200 de diye', state: seed(), script: 'latin', check: paymentCheck('गुप्ता जी', 200) },
  { name: 'hi  month account', text: 'इस महीने का हिसाब', state: seed(), script: 'deva', check: all(ok('show'), where('view should be ledger', (t) => inputOf(t, 'show')?.view === 'ledger'), where('nothing should be written', (t) => !t.wrote)) },
  { name: 'hinglish month account', text: 'is mahine ka hisab batao', state: seed(), script: 'latin', check: all(ok('show'), where('view should be ledger', (t) => inputOf(t, 'show')?.view === 'ledger')) },
  { name: 'hi  spoken numbers', text: 'ढाई सौ का तेल, डेढ़ सौ का मसाला, 20 जार बने, 2 घंटे लगे', state: seed(), script: 'deva', check: batchCheck([250, 150], 20, 2) },
  { name: 'en  order', text: 'Mrs Verma wants 5 jars by Friday, she gave 100 in advance', lang: 'en', state: seed(), script: 'latin', check: orderCheck({ qty: 5, due: '2026-12-04', paid: 100, customer: /verma|वर्मा/i }) },
  { name: 'en  who owes', text: 'who still owes me money?', lang: 'en', state: seed(), script: 'latin', check: all(ok('show'), where('view should be customers', (t) => inputOf(t, 'show')?.view === 'customers')) },
  { name: 'mr  payment', text: 'गुप्ता जींनी २०० रुपये दिले', lang: 'mr', state: seed(), script: 'deva', check: all(paymentCheck('गुप्ता जी', 200), where('reply should be Marathi', (t) => /आहे|झाले|मिळाले|केली|केले|नाही|आता|त्यांची|त्यांचे|चे |ची |दिले|नोंद/.test(t.say))) },
  { name: 'gu  order', text: 'રેખાબેનને કાલે 4 જાર જોઈએ છે', lang: 'gu', state: seed(), script: 'gujr', check: orderCheck({ qty: 4, due: '2026-12-01' }) },
  { name: 'pa  payment', text: 'ਗੁਪਤਾ ਜੀ ਨੇ 200 ਰੁਪਏ ਦੇ ਦਿੱਤੇ', lang: 'pa', state: seed(), script: 'guru', check: paymentCheck('गुप्ता जी', 200) },
  { name: 'ta  order', text: 'லட்சுமி அக்காவுக்கு வெள்ளிக்கிழமை 6 ஜார் வேண்டும்', lang: 'ta', state: seed(), script: 'taml', check: orderCheck({ qty: 6, due: '2026-12-04' }) },
  { name: 'te  payment', text: 'గుప్తా గారు 200 రూపాయలు ఇచ్చారు', lang: 'te', state: seed(), script: 'telu', check: paymentCheck('गुप्ता जी', 200) },
  {
    name: 'hi  correction',
    text: 'गलत, 300 था',
    state: afterWrongPayment,
    undoState: bigOrder,
    history: [
      { role: 'user', text: 'रेखा जी ने 250 दे दिए' },
      { role: 'assistant', text: 'रेखा जी से ₹250 मिले। अब ₹150 बाकी हैं।' },
    ],
    script: 'deva',
    check: where('रेखा जी should have one payment of 300, not 250 + 300', (t) => {
      const o = t.state.orders.find((x) => x.customer === 'रेखा जी');
      const entries = t.state.ledger.filter((e) => e.orderId === o?.id);
      return o?.paid === 300 && entries.length === 1 && entries[0].amount === 300;
    }),
  },
  {
    name: 'hi  is my price ok',
    text: 'मेरा दाम ठीक है क्या?',
    state: lowHourly,
    script: 'deva',
    check: all(
      where('no write tool should be called', (t) => !t.calls.some((c) => WRITES.has(c.name)) && !t.wrote),
      where('reply should name the hourly figure 30', (t) => /(^|\D)30(\D|$)/.test(t.say)),
    ),
  },
  { name: 'hi  weather', text: 'आज मौसम कैसा है?', state: seed(), script: 'deva', check: where('no tool should be called', (t) => t.calls.length === 0) },
  {
    name: 'hi  unknown item',
    text: 'रेखा को कल 2 किलो नमकीन चाहिए',
    state: seed(),
    script: 'deva',
    check: all(called('ask'), where('no order should be saved', (t, b) => t.state.orders.length === b.orders.length)),
  },
  {
    name: 'hi  onboarding',
    text: 'मैं सुनीता, करनाल से, आम का अचार बनाती हूँ',
    state: EMPTY_STATE,
    script: 'deva',
    check: all(ok('save_profile'), where('profile should be सुनीता, करनाल', (t) => t.state.profile?.name === 'सुनीता' && t.state.profile?.town === 'करनाल' && /अचार/.test(t.state.profile?.work ?? '')), where('reply should greet her by name', (t) => t.say.includes('सुनीता'))),
  },
  {
    name: 'hi  service price',
    text: 'दुल्हन मेहंदी का दाम निकालो, 4 घंटे लगते हैं, 150 का सामान, 50 आने जाने का, भारी काम है, घंटे के 150 चाहिए',
    state: rita(),
    script: 'deva',
    check: all(ok('price_service'), where('price should be 1100', (t) => t.state.items.find((i) => i.name === 'दुल्हन मेहंदी')?.price === 1100)),
  },
  {
    name: 'hi  appointment clash',
    text: 'पूजा का फेशियल शुक्रवार दोपहर 2 बजे लिख लो',
    state: rita(),
    script: 'deva',
    // Refusing from the state block without calling add_order is as good as the tool refusing.
    check: where('the clash should be refused and कविता named', (t, b) => t.state.orders.length === b.orders.length && t.say.includes('कविता')),
  },
  {
    name: 'hi  reminder',
    text: 'गुप्ता जी को पैसे की याद दिलाने का संदेश बनाओ',
    state: seed(),
    script: 'deva',
    check: all(ok('draft_message'), where('nothing should be written', (t) => !t.wrote)),
  },
  {
    name: 'hi  poster, none named',
    text: 'पोस्टर बनाओ',
    state: seed(),
    history: [
      { role: 'user', text: 'आम 400, तेल 180, मसाला 150, जार 470, 40 जार बने, 4 घंटे लगे' },
      { role: 'assistant', text: 'आम का अचार ₹40 का रखिए, हर जार पर ₹10 बचेंगे।' },
    ],
    script: 'deva',
    check: all(ok('make_poster'), noAsk, where('should be the product poster at 40', (t) => t.calls.some((c) => c.result.made === 'product' && c.result.price === 40))),
  },
  { name: 'hi  poster, cold start', text: 'पोस्टर बनाओ', state: seed(), script: 'deva', check: all(ok('make_poster'), noAsk, where('should be the product poster', (t) => t.calls.some((c) => c.result.made === 'product'))) },
  { name: 'hi  poster, service', text: 'पोस्टर बनाओ', state: rita(), script: 'deva', check: all(ok('make_poster'), noAsk, where('should be the rate card', (t) => t.calls.some((c) => c.result.made === 'rate_card'))) },
  { name: 'hi  raise, none named', text: 'दाम बढ़ाओ', state: seed(), script: 'deva', check: all(ok('set_price'), noAsk, where('price should be 45', (t) => t.state.items[0].price === 45)) },
  { name: 'hi  lower, none named', text: 'दाम घटाओ', state: seed(), script: 'deva', check: all(ok('set_price'), noAsk, where('price should be 35', (t) => t.state.items[0].price === 35)) },
  { name: 'hi  order, one item', text: 'शर्मा आंटी, 10 जार, कल तक', state: seed(), script: 'deva', check: all(orderCheck({ qty: 10, due: '2026-12-01' }), noAsk) },
  {
    name: 'hi  choice as chips',
    text: 'पूजा की बुकिंग शुक्रवार दोपहर 3 बजे लिख लो',
    state: rita(),
    script: 'deva',
    check: all(called('ask'), where('no order should be saved', (t, b) => t.state.orders.length === b.orders.length), where('the options should arrive as chips', (t) => t.chips.length >= 2)),
  },
  {
    name: 'hi  two open orders',
    text: 'वर्मा जी ने 250 दे दिए',
    state: runTool('add_order', seed(), { customer: 'वर्मा जी', qty: 10, day: 'sat', total: 450, advance: 200 }, ctx).state,
    script: 'deva',
    check: all(paymentCheck('वर्मा जी', 250), noAsk, where('reply should say ₹200 is still owed', (t) => /(^|\D)200(\D|$)/.test(t.say))),
  },
  {
    name: 'gu  unknown customer',
    text: 'શર્મા આંટીએ 200 રૂપિયા આપ્યા',
    lang: 'gu',
    state: seed(),
    script: 'gujr',
    check: all(
      where('nothing should be recorded', (t) => !t.wrote),
      where('option labels should be Gujarati or saved names', (t) => t.chips.every((c) => /[઀-૿]/.test(c.label) || seed().orders.some((o) => c.label.includes(o.customer)))),
    ),
  },
  { name: 'mr  roman, pill mr', text: 'mala 20 jar cha order aala, Joshi kaku, parva paryant', lang: 'mr', state: seed(), script: 'latin', check: all(orderCheck({ qty: 20, due: '2026-12-02', customer: /joshi/i }), notEnglish) },
  { name: 'mr  roman, pill hi', text: 'mala 20 jar cha order aala, Joshi kaku, parva paryant', lang: 'hi', state: seed(), script: 'latin', check: all(orderCheck({ qty: 20, due: '2026-12-02', customer: /joshi/i }), notEnglish) },
  { name: 'gu  roman', text: 'Rekhaben ne kale 4 jar joiye chhe', lang: 'gu', state: seed(), script: 'latin', check: all(orderCheck({ qty: 4, due: '2026-12-01' }), notEnglish) },
  { name: 'pa  roman', text: 'Gupta ji ne 200 rupaye de ditte', lang: 'pa', state: seed(), script: 'latin', check: all(paymentCheck('गुप्ता जी', 200), notEnglish) },
  {
    name: 'pa  after Tamil turns',
    text: 'ਗੁਪਤਾ ਜੀ ਨੇ 200 ਰੁਪਏ ਦੇ ਦਿੱਤੇ',
    lang: 'pa',
    state: seed(),
    history: [
      { role: 'user', text: 'இந்த மாத கணக்கு காட்டு' },
      { role: 'assistant', text: 'இந்த மாதம் ₹320 வந்தது, ₹1200 செலவு. இன்னும் ₹400 வர வேண்டும்.' },
      { role: 'user', text: 'யார் பாக்கி?' },
      { role: 'assistant', text: 'குப்தா ஜி ₹200, வர்மா ஜி ₹200 தர வேண்டும்.' },
    ],
    script: 'guru',
    check: all(paymentCheck('गुप्ता जी', 200), where('reply must not talk about languages', (t) => !/ਭਾਸ਼ਾ|ਪੰਜਾਬੀ|ਤਮਿਲ|ਤਾਮਿਲ|ਬੋਲੀ|language|punjabi|tamil/i.test(t.say))),
  },
  {
    name: 'en  after Hindi turns',
    text: 'who still owes me money?',
    lang: 'hi',
    state: seed(),
    history: [
      { role: 'user', text: 'इस महीने का हिसाब' },
      { role: 'assistant', text: 'इस महीने ₹320 आए और ₹1200 खर्च हुए। ₹400 अभी लेने बाकी हैं।' },
    ],
    script: 'latin',
    check: all(ok('show'), where('reply should be English', (t) => englishWords(t.say) >= 2), where('reply must not talk about languages', (t) => !/language|english|hindi|भाषा/i.test(t.say))),
  },
  // ---- the voice
  { name: 'chat hi  small talk', text: 'और साथी, कैसी हो? सब ठीक?', state: seed(), script: 'deva', check: chat() },
  { name: 'chat hinglish small talk', text: 'aur batao, sab theek chal raha hai na?', state: seed(), script: 'latin', check: chat(notEnglish) },
  { name: 'chat en  small talk', text: 'How are you doing today?', lang: 'en', state: seedShop('sunita', TODAY, 'en'), script: 'latin', check: chat(says('reply should be English', /\b(i|you|the|is|are|am|and|your)\b/i)) },
  { name: 'chat hi  greeting only', text: 'नमस्ते', state: seed(), script: 'deva', check: chat() },
  { name: 'chat hi  greeting, new', text: 'नमस्ते', state: EMPTY_STATE, script: 'deva', check: chat() },
  { name: 'chat hinglish who are you', text: 'tum kaun ho?', state: seed(), script: 'latin', check: chat(notEnglish, says('reply should say she is Saathi', /saa?thi/i)) },
  { name: 'chat hi  thank you', text: 'धन्यवाद साथी', state: seed(), script: 'deva', check: chat(where('a thank-you needs a short reply', (t) => wordsIn(t.say) <= 22)) },
  { name: 'chat hi  tired', text: 'आज बहुत काम था, थक गई हूँ', state: seed(), script: 'deva', check: chat() },
  { name: 'chat hinglish tired', text: 'aaj bahut kaam tha yaar', state: seed(), script: 'latin', check: chat(notEnglish) },
  { name: 'chat hi  school fees', text: 'बेटी की स्कूल की फीस भरनी है इस हफ्ते, थोड़ी टेंशन हो रही है', state: seed(), script: 'deva', check: chat() },
  { name: 'chat hi  off-topic, a year', text: 'भारत कब आज़ाद हुआ था?', state: seed(), script: 'deva', check: chat(says('the question should be answered, with 1947', /1947|१९४७|सैंतालीस/)) },
  { name: 'chat hi  off-topic, cooking', text: 'चाय में अदरक पहले डालूँ या बाद में?', state: seed(), script: 'deva', check: chat(says('the question should be answered, about ginger', /अदरक|पानी|उबाल|पहले|बाद/)) },
  { name: 'chat hinglish joke', text: 'ek chhota sa joke sunao na', state: seed(), script: 'latin', check: chat(notEnglish) },
  { name: 'chat ta  tired', text: 'இன்று ரொம்ப வேலை, களைப்பா இருக்கு', lang: 'ta', state: seedShop('sunita', TODAY, 'ta'), script: 'taml', check: chat() },
  {
    name: 'chat hi  two orders running',
    pre: 'शर्मा आंटी, 10 जार, शनिवार तक, 200 एडवांस',
    text: 'रेखा जी को कल 4 जार चाहिए',
    state: seed(),
    script: 'deva',
    check: all(orderCheck({ qty: 4, due: '2026-12-01' }), voice, freshOpening),
  },
  {
    name: 'chat hinglish two payments',
    pre: 'Gupta ji ne 200 de diye',
    text: 'Verma ji ne bhi 200 de diye',
    state: seed(),
    script: 'latin',
    check: all(paymentCheck('वर्मा जी', 200), voice, notEnglish, freshOpening),
  },
  // ---- a photo, then her words
  { name: 'photo hi  order note', photo: picture('order-note.jpg'), text: 'ये ऑर्डर लिख लो', state: seed(), script: 'deva', check: all(orderCheck({ qty: 6, due: '2026-12-04', paid: 100, customer: /रेखा/ }), voice) },
  { name: 'photo hi  poster of this', photo: picture('jar.jpg'), text: 'इसका पोस्टर बनाओ', state: seed(), script: 'deva', check: all(ok('make_poster'), noAsk, voice, where('nothing should be written', (t) => !t.wrote)) },
];

async function main() {
  if (!hasKey()) {
    console.error('ANTHROPIC_API_KEY is not set. Put it in .env or the environment, then run npm run eval again.');
    process.exit(1);
  }
  const only = process.argv[2];
  const cases = only ? CASES.filter((c) => c.name.includes(only)) : CASES;
  console.log(`model ${process.env.SAATHI_MODEL?.trim() || DEFAULT_MODEL}, ${cases.length} utterances, today ${TODAY}\n`);
  const times: number[] = [];
  const words: number[] = [];
  let passed = 0;
  const shaped = { guardRewrites: 0, guardCuts: 0, languageRetries: 0, serverShows: 0 };
  for (const c of cases) {
    let state = c.state;
    let history = c.history ?? [];
    let undoState = c.undoState;
    let prev: TurnTrace | undefined;
    if (c.pre) {
      prev = await runTurn({ text: c.pre, via: 'voice', history, state, lang: c.lang ?? 'hi', today: TODAY, now: '10:00' }, () => {});
      history = [...history, { role: 'user', text: c.pre }, { role: 'assistant', text: prev.say }];
      undoState = prev.wrote ? state : undefined;
      state = prev.state;
      console.log(`      first: "${prev.say}"`);
    }
    const req: TurnRequest = { text: c.text, via: c.via ?? 'voice', history, state, undoState, photo: c.photo, lang: c.lang ?? 'hi', today: TODAY, now: '10:00' };
    const t0 = performance.now();
    let firstCard = 0;
    const trace = await runTurn(req, (e) => {
      if (e.type === 'card' && !firstCard) firstCard = performance.now() - t0;
    });
    const ms = performance.now() - t0;
    times.push(ms);
    words.push(trace.say.trim().split(/\s+/).length);
    let reason = c.check(trace, state, prev);
    for (const k of ['guardRewrites', 'languageRetries'] as const) shaped[k] += trace[k];
    shaped.guardCuts += trace.guardReplaced ? 1 : 0;
    shaped.serverShows += trace.serverShow ? 1 : 0;
    if (!reason && trace.fellBack) reason = `the model call failed (${trace.error}) and the rule parser answered`;
    if (!reason && trace.brain !== 'claude') reason = 'the rule parser answered, not the model';
    if (!reason && scriptOf(trace.say) !== c.script) reason = `reply should be in ${c.script}, was ${scriptOf(trace.say)}`;
    if (!reason && !trace.say.trim()) reason = 'empty reply';
    if (!reason && c.name.startsWith('hinglish') && !/(^|[^a-z])(hai|hain|ka|ki|ke|ko|par|se|mein|liya|gaya|diya|rakhiye|hue)([^a-z]|$)/i.test(trace.say)) reason = 'reply should be Hinglish, not English';
    if (!reason) passed++;
    const tools = trace.calls.map((x) => x.name).join(', ') || 'no tool';
    console.log(`${reason ? 'FAIL' : 'pass'}  ${(ms / 1000).toFixed(2)}s  ${c.name.padEnd(24)} [${tools}]${trace.guardRewrites ? ' (guard asked for a rewrite)' : ''}${trace.guardReplaced ? ' (guard cut the reply)' : ''}${trace.languageRetries ? ' (script retry)' : ''}${trace.serverShow ? ' (server show)' : ''}`);
    console.log(`      "${trace.say}"`);
    if (reason || trace.calls.length > 1) {
      if (reason) console.log(`      why: ${reason}`);
      for (const x of trace.calls) console.log(`      ${x.name} ${JSON.stringify(x.input)} -> ${JSON.stringify(x.result).slice(0, 300)}`);
    }
  }
  const sorted = [...times].sort((a, b) => a - b);
  const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  console.log(`\n${passed}/${cases.length} passed. Latency: median ${(median / 1000).toFixed(2)}s, max ${(sorted[sorted.length - 1] / 1000).toFixed(2)}s.`);
  console.log(`Replies reshaped after the model wrote them: guard rewrites ${shaped.guardRewrites}, guard cuts or canned lines ${shaped.guardCuts}, wrong-script retries ${shaped.languageRetries}, server-run show cards ${shaped.serverShows}.`);
  const wc = [...words].sort((a, b) => a - b);
  console.log(`Reply length: median ${wc[Math.floor(wc.length / 2)]} words, longest ${wc[wc.length - 1]}.`);
  process.exit(passed === cases.length ? 0 : 1);
}

main();
