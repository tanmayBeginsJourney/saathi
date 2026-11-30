# Saathi: build prompt

Build Saathi, a voice-first business partner for women in India who earn from a skill at home: achaar and tiffin makers, home bakers, tailors, mehndi and parlour artists. She speaks in her own language. Saathi works out prices, writes down orders and payments, keeps her month's account, makes a poster she can send on WhatsApp, and says the result back to her.

This is a Scaler x Wispr Flow hackathon entry with about two hours of build time. Judges will clone the repo, run `docker compose up`, and try it, most likely with Wispr Flow on a laptop. Two things decide the result, in this order:

1. How useful the assistant is. It does the right thing from one spoken sentence, and its numbers are always right.
2. How finished it looks and feels. It should pass for a shipped consumer product.

## 0. How to work

- Build in the order of section 13. The app must run after every step. Commit after every step.
- Before writing any Claude API call, load the `claude-api` skill and read its TypeScript README and tool-use guide. SDK shapes changed in 2026; do not write them from memory.
- `shared/types.ts` in section 3 is the contract. Write it first, exactly as given. Server and web can then be built in parallel by two agents without touching each other's files.
- Keep the repo small. No auth, no database, no router, no state library, no component library, no animation library, no CSS framework beyond plain CSS with custom properties. If a file is not listed in section 2, justify it or leave it out.
- All maths, dates and money live in pure TypeScript functions with unit tests. The model never calculates.

## 1. What the judge sees in 90 seconds

This path must work with an API key and without one.

| Step | She says or taps | What appears |
| --- | --- | --- |
| 1 | Taps "सुनीता की दुकान देखें" | Home: today's work, money owed, four starter chips |
| 2 | "आम 400, तेल 180, मसाला 150, जार 470, 40 जार बने, 4 घंटे लगे" | Price slip: cost ₹30 a jar, sell at ₹40, ₹10 saved per jar, ₹100 an hour |
| 3 | Chip "दाम बढ़ाओ" | Same slip at ₹45 |
| 4 | Chip "पोस्टर बनाओ" | Poster with title, price, UPI QR; WhatsApp button |
| 5 | "शर्मा आंटी, 10 जार, शनिवार तक, 200 एडवांस" | Order slip: total ₹450, advance ₹200, balance ₹250, due Saturday's date |
| 6 | "शर्मा आंटी ने 250 दे दिए" | Payment slip: balance ₹0 |
| 7 | "इस महीने का हिसाब" | Month slip: money in, spent, saved, still owed |
| 8 | With a key, in English, Marathi, Gujarati, Punjabi, Tamil or Telugu: "who still owes me money?" | Customers slip, reply in that language, chip to draft a reminder |

## 2. Stack and layout

One Node 22 service serves the API and the built web app on port 8080. TypeScript everywhere, run with `tsx` (no server build step).

```
shared/types.ts      contract (section 3)
shared/pricing.ts    pure pricing functions (section 5)
shared/dates.ts      resolve "saturday" to a date, format dates per language
shared/select.ts     pure selectors over State: today, month totals, customers, insights
shared/strings.ts    all UI text and fallback reply lines, per language (section 10)
server/index.ts      Hono: POST /api/turn, GET /api/health, static files
server/agent.ts      Claude tool loop (section 6)
server/prompt.md     system prompt (section 6)
server/tools.ts      tool definitions and their run functions (section 4)
server/brain.ts      no-key rule parser (section 7)
server/seed.ts       demo shops
web/index.html
web/src/main.tsx  App.tsx  store.ts  voice.ts  poster.ts  styles.css
web/src/cards/       one small component per Card kind
tests/               pricing, tools, select, brain, guard (vitest); evals.ts (needs a key)
Dockerfile  docker-compose.yml  .env.example  README.md  package.json
```

- Web: React + Vite + TypeScript. One page. `qrcode` for the UPI QR. `lucide-react` for icons.
- Server: `hono`, `@hono/node-server`, `@anthropic-ai/sdk`, `zod`.
- State lives in the browser (`localStorage` key `saathi_state`). Every turn the browser sends the state, the server runs tools on it and sends the new state back. The server stores nothing, so there is nothing to provision.
- Environment: `ANTHROPIC_API_KEY` (optional), `SAATHI_MODEL` (default `claude-opus-5-5`; use `claude-haiku-5-5` if a turn takes over 3 seconds in the eval run), `PORT` (default 8080).

## 3. Contract: `shared/types.ts`

```ts
export type Lang = 'hi' | 'en' | 'mr' | 'gu' | 'pa' | 'ta' | 'te';

export type Profile = { name: string; town: string; work: string;
  kind: 'goods' | 'service'; upi?: string; hourlyRate?: number };
export type CostLine = { label: string; amount: number; packing?: boolean };
export type Item = { id: string; name: string; unit: string; price: number;
  unitCost?: number;
  sheet?: { units: number; hours: number; marginPct: number; lines: CostLine[] } };
export type Order = { id: number; customer: string; item: string; qty: number;
  due: string;            // YYYY-MM-DD
  time?: string;          // HH:MM, set for appointments
  hours?: number;         // appointment length
  total: number; paid: number;
  status: 'open' | 'delivered' | 'cancelled'; note?: string };
export type Entry = { id: string; date: string; kind: 'in' | 'out';
  amount: number; note: string; orderId?: number };
export type State = { profile: Profile | null; items: Item[]; orders: Order[];
  ledger: Entry[]; nextOrderId: number };

export type Card =
  | { kind: 'price'; item: Item; profitPerUnit: number; batchProfit: number; perHour: number }
  | { kind: 'service_price'; item: Item; material: number; travel: number; hours: number;
      hourlyRate: number; difficulty: 'simple' | 'medium' | 'heavy'; assumedRate: boolean }
  | { kind: 'order'; order: Order; balance: number }
  | { kind: 'payment'; customer: string; amount: number; balance: number }
  | { kind: 'today'; date: string; due: Order[]; upcoming: Order[];
      month: { in: number; out: number; pending: number } }
  | { kind: 'ledger'; month: string; in: number; out: number; saved: number;
      pending: number; entries: Entry[] }
  | { kind: 'catalog'; items: Item[] }
  | { kind: 'customers'; rows: { name: string; orders: number; paid: number; balance: number }[] }
  | { kind: 'poster'; variant: 'product' | 'rate_card'; title: string; lines: string[];
      lineEn?: string; price?: number; unit?: string; items?: Item[] }
  | { kind: 'message'; to: string; text: string }
  | { kind: 'links'; query: string; youtube: string; images: string };

export type Chip = { label: string; say?: string };   // tapping sends `say ?? label`

export type TurnRequest = { text: string; via: 'voice' | 'chip' | 'typed';
  history: { role: 'user' | 'assistant'; text: string }[];   // last 12, text only
  state: State; undoState?: State;      // state before the last turn that wrote
  lang: Lang; today: string; now: string };                  // browser-local date and HH:MM

// POST /api/turn answers with application/x-ndjson, one TurnEvent per line
export type TurnEvent =
  | { type: 'doing'; tool: string }
  | { type: 'card'; card: Card; did: string }      // `did` is a strings.ts key, e.g. 'did.order'
  | { type: 'say'; text: string }
  | { type: 'chips'; chips: Chip[] }
  | { type: 'state'; state: State; wrote: boolean }
  | { type: 'error'; code: 'model' | 'bad_request' };
```

`GET /api/health` returns `{ ok: true, brain: 'claude' | 'demo' }`.

All money is whole rupees. Customers are not stored; they are derived from orders by name (trimmed, case-insensitive).

## 4. Tools: `server/tools.ts`

Each tool is `{ name, description, schema (zod), run(state, input, ctx) }` where `ctx = { today, now, lang, undoState }`. `run` returns `{ state, card?, did?, result, chips? }`. `result` is the compact JSON the model reads. A tool never throws: when it cannot act it returns `{ error: "<plain reason the model can relay>" }` and leaves state unchanged. The demo brain calls the same functions.

| Tool | Input | What it does | Card | Follow-up chips |
| --- | --- | --- | --- | --- |
| `save_profile` | name, town, work, kind, upi? | Creates or updates the profile | `today` | new order, work out a price |
| `price_batch` | item, unit, units, lines[{label, amount, packing}], hours, margin_pct? | costPlus (section 5). Upserts the item with its sheet. Writes one `out` entry for the batch cost; pricing the same item again on the same day replaces that entry | `price` | raise price, lower price, make poster |
| `price_service` | item, material, travel, hours, difficulty, hourly_rate? | timeBased. Uses the given rate, else `profile.hourlyRate`, else 60 with `assumedRate: true`. Saves the rate and upserts the item | `service_price` | raise price, lower price, rate card poster |
| `set_price` | item, price? or step: 'up' \| 'down', unit?, remove? | Step moves the margin 10 points within 10 to 60 and recomputes. A plain price sets or adds a rate-card line. `remove` deletes the item | `price` or `catalog` | make poster |
| `add_order` | customer, item, qty?, day, time?, hours?, total?, advance?, note? | `day` is `today`, `tomorrow`, `day_after`, `mon`..`sun` (the next such day), or `YYYY-MM-DD`; the server resolves it. Total defaults to qty x the item's price; unknown item and no total is an error. With `time`, length is `hours`, else the item's sheet hours, else 1; an overlap with another open appointment that day is an error naming that customer and time, and nothing is saved. An advance writes an `in` entry | `order` | payment received, reminder message |
| `record_payment` | customer, amount? or full | Applies to that customer's oldest open order with a balance. `full` clears it. More than the balance is an error stating the balance. Writes an `in` entry | `payment` | this month's account |
| `update_order` | id or customer, status?, day?, time?, qty?, total? | Edits or marks delivered or cancelled | `order` | |
| `show` | view: today \| week \| ledger \| catalog \| customers | Read only | matching card | today: new order, payment received, work out a price, this month's account |
| `make_poster` | item or rate_card, title, lines (two short lines in her language), line_en | Returns the poster content; the browser draws it | `poster` | |
| `draft_message` | customer, purpose: payment_reminder \| order_ready \| thanks \| custom, text | A polite WhatsApp message in her language. Amounts come from state | `message` | |
| `find_tutorial` | query | YouTube and Google Images search links for a design or technique | `links` | |
| `ask` | question, options? (up to 4) | Ends the turn. The question becomes the reply and the options become chips | | the options |
| `undo` | | Restores `ctx.undoState`; an error if there is none | `today` | |

Name matching for `record_payment`, `update_order` and `draft_message`: exact after trim and case fold, else a unique substring match, else an error listing the customers who have a balance.

## 5. Pricing: `shared/pricing.ts`

Round to 2 decimals before every `ceil` so float noise cannot push a price up a step.

- `costPlus`: unitCost = sum(lines) / units. price = ceil(unitCost x (100 + marginPct) / 100 / 5) x 5. profitPerUnit = price - unitCost. batchProfit = profitPerUnit x units. perHour = batchProfit / hours. Default margin 30.
- `timeBased`: price = ceil((material + travel + hours x hourlyRate x difficulty) / 10) x 10. Difficulty: simple 1.0, medium 1.25, heavy 1.5.

Tests that must pass:

- costPlus, 40 units, lines 400 + 180 + 150 + 470, 4 hours: unitCost 30, price 40, profitPerUnit 10, batchProfit 400, perHour 100.
- Same with oil 200: unitCost 30.5, price 40.
- Same at margin 40: price 45.
- timeBased, material 150, travel 50, 4 hours, rate 150, heavy: 1100. With rate 60: 560.

`shared/select.ts` also exports `insights(state, today)`, a pure function returning at most three flags the model may voice. It is the only source of advice about her numbers:

- `below_cost`: an item priced under its unit cost.
- `low_hourly`: a priced batch earning under ₹50 an hour.
- `old_balance`: an open balance on an order due more than 14 days ago, with customer, amount and days.
- `due_today_unpaid`: an order due today with a balance.

## 6. Agent: `server/agent.ts` and `server/prompt.md`

One turn:

1. Validate the request with zod.
2. System = `prompt.md`, unchanged between turns, with a cache breakpoint. Tools in a fixed order.
3. Messages = the text history, then one user message holding a `<state>` block followed by her words. The state block is compact JSON: profile, items (name, unit, price, unitCost), open orders, month totals, `insights`, today's date with weekday, and the time. Keeping it in the last message leaves the cached prefix intact.
4. Loop for at most 6 model calls. For each tool call emit `doing`, run it against the working state, emit `card` if it returned one, and send all tool results back in a single user message. `ask` ends the loop.
5. The final text becomes `say`. Then emit `chips` and `state`.

Rules that keep it fast and honest:

- A 12 second timeout per model call and no SDK retries. On any model failure, run this turn through the demo brain instead; if that cannot parse it either, say the `retry` line from strings.ts.
- Guard: every number in `say` must appear in this turn's tool results, the state block, or her own text. If one does not, replace `say` with the last card's fallback line from strings.ts and log it. Unit-test the guard.
- Chips are the `ask` options if there were any, else the last card's follow-ups from section 4. At most three. Never the same set two turns running.
- Tool blocks are not carried into the next turn. History is text; the fresh state block carries the facts.

`server/prompt.md`, in full:

```
You are Saathi, a business partner for a woman who earns from a skill at home in India: pickles, tiffin, baking, tailoring, mehndi, parlour work. She speaks to you. Your reply is shown in large type and read aloud. She may be new to smartphones and may not read easily.

Each message from her starts with a <state> block: her shop as it stands now, today's date, and "insights" computed from her numbers. Treat it as fact.

How to help
- Act first. If her words are enough to call a tool, call it in this turn. One sentence can carry several things: "शर्मा आंटी को 10 जार शनिवार तक, 200 दे गईं" is one add_order with advance 200.
- When something a tool requires is missing, use the ask tool for that one thing. Give up to four options when the answer is a choice. Do not ask for anything a tool has a default for.
- Every number you say comes from a tool result, the state block, or her own words. You never add, multiply, or estimate. To get a number, call a tool.
- Spoken numbers: ढाई सौ 250, डेढ़ सौ 150, साढ़े तीन सौ 350, सवा सौ 125, पौने दो सौ 175, डेढ़ हज़ार 1500. A bare number answers the question you last asked.
- If a number looks misheard, such as ten times what the same thing cost last time, ask before saving: "400 या 4000?"
- After a tool saves something, say what was saved in one sentence with its key numbers, so she hears it read back. The card shows the rest.
- If the insights list has something that bears on what she just did, add one sentence about it and offer the fix: raise the price, send a reminder. One remark per turn at most. With nothing relevant, add nothing.
- For a question about running her business, such as finding customers, what to charge for a new item, packing, or festival orders, give two or three practical sentences that use her town, her item and her prices.
- If she asks for something outside her work, answer in one friendly line and return to her work.
- If she says it was wrong, fix it with update_order, set_price or undo. Do not make her repeat the whole thing.

How to speak
- Reply in the language and script of her last message. Hinglish in Latin letters gets Hinglish in Latin letters.
- Respectful and plain: आप, जी. Use a neighbour's words: दाम, बचत, बाकी, खर्च. Avoid business English like margin or revenue unless she used it.
- One or two short sentences, under 30 words. No lists, no markdown, no emoji. Write rupees as ₹40.
- Do not praise her question, announce what you are about to do, or offer more help at the end. Say it and stop.
```

Tune this prompt only against `npm run eval` results (section 12), not by feel.

## 7. Running without a key: `server/brain.ts`

With no `ANTHROPIC_API_KEY` the server answers every turn with a rule parser that calls the same tools and replies with the card's fallback line. It covers the demo path in Hindi (Devanagari or Latin) and English:

- yes and no words; number words (एक to दस, बीस to नब्बे, सौ, हज़ार, डेढ़, ढाई, सवा, साढ़े, पौने) and digits.
- Cost lists: each number pairs with the word before it. Words in जार, डिब्बा, पैकेट, थैली, बॉक्स, jar, box, packet are packing. "<n> जार बने" gives units and "<n> घंटे" gives hours. Missing units or hours: ask.
- Orders: "<customer>, <n> <unit>, <day> तक, <n> एडवांस".
- Payments: "<customer> ने <n> दे दिए", "<customer> paid <n>", "पूरे पैसे".
- Views: आज, हिसाब, ग्राहक or कौन बाकी, रेट or दाम सूची. Chips: दाम बढ़ाओ, दाम घटाओ, पोस्टर बनाओ.
- Anything else: the `unsure` line plus chips for what it can do.

The web app shows one quiet line under the top bar in this mode: "Demo mode. Understands the example phrases. Add an Anthropic key for open conversation."

## 8. Voice: `web/src/voice.ts`

Wispr Flow is a system dictation tool. It has no web SDK; it types into whichever text field has focus. So the composer is built to be the best possible target for it, with the browser's own speech recognition as the fallback for people without Flow.

- One text field in the whole app: the composer. On devices with a fine pointer it has focus on load and takes focus back after every turn and every chip tap, so a Flow hotkey always lands in it. On touch devices, focus only on tap.
- Dictation send: when a single `input` event adds 12 or more characters (how pasted or dictated text arrives), start a 1.2 second countdown shown as a thin bar with a "रुकें" button, then send. Any key press or tap cancels it. Typing by hand never triggers it. In the first ten minutes, dictate once with Flow, log `inputType` and the inserted length, and adjust the detector to what Flow actually emits.
- Mic button: Web Speech API (`SpeechRecognition || webkitSpeechRecognition`), `interimResults: true`, `lang` from the language pill (hi-IN, en-IN, mr-IN, gu-IN, pa-IN, ta-IN, te-IN). Interim text shows live in the listening band. The final result sends on its own. If the API is missing, hide the mic and keep the composer.
- Flow settings to mention in the README: Hindi is auto-detected; for Marathi, Gujarati, Punjabi, Tamil and Telugu pick the language in Flow first. Flow's Hinglish mode writes Latin letters, which Saathi answers in kind.
- Reading aloud: `speechSynthesis`, a voice whose `lang` starts with the reply's language, rate 0.95. No matching voice means stay silent; the text is on screen. Stop speaking the moment she starts talking or typing. A speaker toggle sits in the top bar, on by default.
- Language follows her: detect the script of her text (Gujarati, Gurmukhi, Tamil, Telugu blocks switch to that language; Devanagari keeps `mr` if already chosen, else `hi`; Latin keeps the current choice). The pill also changes it by hand.

## 9. Interface

### Identity

Named for what it is: the colours of a sari border and a kitchen shelf, set on paper like a shopkeeper's slip.

```css
--ground:#FBF6F3;  --paper:#FFFFFF;  --line:#EADFDA;
--ink:#2A1620;     --muted:#7C6A72;
--rani:#B5124E;    --rani-tint:#FBE4EC;  --rani-ink:#5E0A2A;   /* the one accent: mic, chips, prices */
--haldi:#8A5A00;   --haldi-tint:#FCEFC9;                       /* money still owed */
--mehndi:#3F6B32;  --mehndi-tint:#E3EEDC;                      /* money received, done */
--wa:#0E7A3A;                                                  /* WhatsApp buttons only */
```

- Type: the Anek family from Google Fonts, one design across every script used here (Anek Devanagari, Gujarati, Gurmukhi, Tamil, Telugu, Latin), loaded as variable fonts with `display=swap`. Fallback `'Nirmala UI', 'Noto Sans', system-ui, sans-serif`.
- Scale: 13 labels, 15 body, 18 Saathi's reply (weight 500), 34 price figures (weight 700, width 85). Line height 1.45; Indic scripts need the room. `font-variant-numeric: tabular-nums` inside slips.
- Surfaces are flat. Hairline borders, no shadows, no gradients. Radius 14 on slips, full on chips, buttons and the composer.
- No emoji, no illustrations, no all-caps labels, no small label above a heading, no numbered markers, no arrows appended to buttons.

### Layout

Phone (designed at 390 wide): top bar, thread, chips row, composer.

- Top bar: wordmark "साथी" in rani, then language pill, speaker toggle, book button, and a menu (UPI ID, load demo shop, clear everything, what Saathi can do).
- Thread, newest at the bottom. One turn is: her words in a rani-tint bubble on the right; a mehndi line naming what was done ("दाम निकाला"); the slip; Saathi's reply as plain 18 px text with no bubble.
- Chips sit just above the composer and wrap. They are outlined in rani.
- Composer: text field with placeholder "बोलिए या लिखिए", send button, 44 px mic button filled rani.
- Listening band: while the mic is live or a dictation countdown runs, the composer area becomes a rani band with the live transcript in 18 px white, the countdown bar, and "रुकें".

Laptop (960 and wider): the thread column is 440 wide; to its right the book, a live read-only view of state built from the same card components (today, price list, customers with balances). When a turn changes a row there, that row's background flashes haldi-tint and fades. On a phone the book opens as a sheet from the book button.

### Slips

Every tool result is one slip: header (name on the left, a small fact on the right), rows with a dotted leader between label and amount, one emphasised figure when there is one, and actions at the bottom. Balance rows are haldi and bold. Received rows are mehndi. A slip from a turn that wrote data has "वापस लें" at its foot, which restores `undoState` without a model call; only the most recent such slip shows it.

Build these first: price, order, payment, today, ledger. Then poster, customers, catalog, message, service price, links.

"What Saathi can do" is a static slip listing six abilities, each with an example sentence that sends itself when tapped: work out a price, write an order, record a payment, show the month, make a poster, draft a reminder.

### First run and home

- No profile: Saathi's line "नमस्ते। अपना नाम, शहर और काम बताइए।", an example sentence in muted text, and one chip, "सुनीता की दुकान देखें", which loads the seed.
- With a profile, opening the app shows the greeting, the today slip and three month figures (came in, spent, still owed) with the four starter chips. This is built in the browser from `shared/select.ts`, with no model call.

### Motion

Follow Emil Kowalski's rules. CSS only.

```css
--ease-out: cubic-bezier(.23, 1, .32, 1);
--ease-sheet: cubic-bezier(.32, .72, 0, 1);
```

- Animate `transform` and `opacity` only. Use transitions, not keyframes, so anything can reverse mid-flight. The one keyframe animation is the three-dot "doing" indicator.
- A new slip enters over 220 ms: opacity 0 to 1, translateY 8 px to 0, scale .98 to 1. Never from scale 0.
- Chips enter over 160 ms, staggered 30 ms.
- Anything pressable scales to .97 on `:active` over 100 ms.
- The listening band and the book sheet slide with `--ease-sheet` over 280 ms, with `transform-origin` at the edge they come from.
- Nothing animates on keystrokes, on language change, or on first paint of the home screen.
- Under `prefers-reduced-motion: reduce`, keep the opacity change and drop the movement.
- Show the "doing" line within 100 ms of sending. With the `doing` event, replace the dots with the tool's label ("दाम निकाल रही हूँ").

### Words

These apply to every string in the UI, to the README, and to what the model is told to say.

- Name things as she would. A button says what it does: "व्हाट्सऐप पर भेजें", "वापस लें".
- A heading gets a second line only if that line adds a fact. Never restate the heading.
- State the thing. No lines that announce or tease it, no "X, not Y" reveals, no closing moral, no rhetorical question.
- No groups of three for rhythm. No "seamless", "unlock", "empower", "effortless", "simply", "just".
- No praise, no apology, no exclamation marks. An error says what happened and what to do next: "आवाज़ साफ़ नहीं आई। एक बार फिर बोलिए।"
- Empty states invite an action: the example sentence and a chip.

States to handle: offline (banner; saved data stays visible; composer disabled with the reason), model error (falls to the demo brain without comment), camera or share refused (download button), speech recognition missing (mic hidden).

## 10. Text: `shared/strings.ts`

One object per language, keyed the same way. Under 45 keys.

- All seven languages: top bar and menu labels, slip labels (cost, selling price, saved per piece, per hour, due, advance, balance, received, came in, spent, still owed, today, upcoming), the `did.*` lines, the `doing.*` lines, chip labels, placeholder, listening, stop, undo, send on WhatsApp.
- Hindi and English only: the fallback reply line for each card kind (used by the demo brain and the guard), `retry`, `unsure`, and the first-run lines. With a key, Claude writes replies in any language itself.

Have the translations for mr, gu, pa, ta and te read once by the model for natural everyday wording, not dictionary wording.

## 11. Poster: `web/src/poster.ts`

A 1080 x 1350 canvas, drawn in the browser.

- Product: her photo in the top 60 percent (`<input type="file" accept="image/*" capture="environment">`; before a photo is added, a flat rani-tint block with the item name), title, two lines in her language and one in English, the price in rani at display size on a ground-colour band, her name and town, and a UPI QR (`upi://pay?pa=<id>&pn=<name>`) when a UPI ID is set.
- Rate card: her name as the header, each service and price with dotted leaders, town, QR.
- Same tokens and fonts as the app. Wait for `document.fonts.ready` before drawing.
- Actions on the slip: "व्हाट्सऐप पर भेजें" uses `navigator.share({ files })` and falls back to downloading the PNG and opening `https://wa.me/?text=` with a short line and the price. "फ़ोटो" picks or retakes the photo.

## 12. Tests

`npm test` (vitest, no key needed):

- Pricing: the five cases in section 5.
- Tools: an order's total and balance from the current price; an advance writes one `in` entry; "saturday" resolves to the next Saturday from a fixed `today`; an overlapping appointment is refused and names the other customer; a payment over the balance is refused; `full` clears it; pricing the same item twice in a day leaves one `out` entry; undo restores the prior state.
- Select: month totals and pending for the seed; each insight fires on a fixture.
- Brain: every sentence in section 1, steps 2 to 7, produces the expected tool call and arguments, in Devanagari and in Latin Hindi.
- Guard: a reply with a number absent from the facts is replaced.

`npm run eval` (needs a key) runs about 16 utterances through the real agent and prints, per line, pass or fail on the tool called and its key arguments, and the turn's latency:

- The section 1 sentences in Hindi and Hinglish.
- "ढाई सौ का तेल, डेढ़ सौ का मसाला" gives 250 and 150.
- One sentence each in English, Marathi, Gujarati, Punjabi, Tamil and Telugu that should produce `add_order` or `record_payment`, with the reply checked for the right script.
- "गलत, 300 था" after a payment gives a correction, not a second payment.
- "मेरा दाम ठीक है क्या?" with a `low_hourly` insight gives advice that names the hourly figure and calls no write tool.
- "आज मौसम कैसा है?" calls no tool.
- An order for an unknown item with no price gives `ask`.

Targets: every line passes; median turn under 3 seconds.

## 13. Build order

Each step ends with a running app and a commit.

1. Scaffold, `shared/types.ts`, health route, Dockerfile, compose. `docker compose up --build` serves a page.
2. `pricing.ts`, `dates.ts`, `select.ts`, `tools.ts`, `seed.ts`, with their tests.
3. Web shell: tokens, top bar, thread, composer, chips, the turn stream reader, `localStorage`. Slips: price, order, payment, today, ledger. Undo.
4. `agent.ts` and `prompt.md`. Run the eval and fix what fails.
5. `brain.ts` and its tests. Run section 1 with no key.
6. Voice: dictation send, mic, reading aloud, language following.
7. Poster and the message slip.
8. The book panel, "what Saathi can do", motion pass, the remaining slips.
9. Strings for the other five languages. README.

If time runs short, stop after any step from 6 onward; what exists is still a complete product. Services (`price_service`, appointments with the clash check, the rate card poster) come with steps 2 and 8 and can be cut to the tool and its test alone.

## 14. Seed: `server/seed.ts`

Dates are relative to the day it loads.

- सुनीता, करनाल, आम का अचार, goods, UPI `sunita@upi`. Item: आम का अचार, unit जार, price 40, sheet 40 units, 4 hours, margin 30, lines आम 400, तेल 180, मसाला 150, जार 470 (packing). Ledger: one `out` of 1200 three days ago.
- Orders: 1, मीना, 3 जार, due today, total 120, paid 120. 2, गुप्ता जी, 5 जार, due tomorrow, total 200, paid 0. 3, शर्मा आंटी, 10 जार, due the coming Saturday, total 400, paid 200. Matching `in` entries: 120 and 200.
- Second shop from the menu: रीता, पानीपत, मेहंदी और पार्लर, service, UPI `rita@upi`. Rate card: थ्रेडिंग 30, आइब्रो 30, फेशियल 300, दुल्हन मेहंदी 2000 (4 hours). One appointment: Friday 14:00, कविता, फेशियल, total 300, paid 0.

## 15. Shipping

- `Dockerfile`: `node:22-slim`, `npm ci`, `npm run build` (Vite to `web/dist`), run `server/index.ts` with `tsx`, expose 8080, a healthcheck on `/api/health`, run as the `node` user.
- `docker-compose.yml`: one service, `build: .`, `ports: ["8080:8080"]`, `environment: ANTHROPIC_API_KEY: ${ANTHROPIC_API_KEY:-}` and `SAATHI_MODEL: ${SAATHI_MODEL:-}`. It must start with no `.env` file present.
- `.env.example` with the two variables, empty. `.gitignore` covers `.env`, `node_modules`, `web/dist`.
- `npm run dev` runs the server and Vite together, with Vite proxying `/api`.
- README, in this order and nothing else: what Saathi is in three sentences; run it (Docker, then npm); try this (the section 1 sentences); speaking to it (Wispr Flow settings, the mic fallback, supported languages); what is real and what is demo (a table: pricing, orders and ledger are real and stored in the browser; UPI IDs in the seed are fake; without a key the parser only knows the example phrases); how it works (one paragraph and the file list); tests.
