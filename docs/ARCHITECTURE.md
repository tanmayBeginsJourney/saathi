# Architecture

Saathi is one stateless Node service (Hono) and a React single-page app. This document covers how a turn runs, what each tool does, how replies are kept true, and why it is built this way.

## A turn, start to finish

1. **Her words arrive.** From Wispr Flow (text landing in a hidden, always-focused field), from the mic (recorded, then `POST /api/listen`), or typed. A photo may be attached first.
2. **The browser posts** `TurnRequest` to `/api/turn`: her text, the optional photo, the last twelve lines of conversation, the whole shop `State`, the previous state for undo, her language, and the browser's local date and time (`shared/types.ts`).
3. **The server builds the prompt** (`server/agent.ts`). The system prompt (`server/prompt.ts`) is fixed and cached. The last user message carries a `<state>` block: profile, price list, open orders, month totals, computed insights and today's date. Keeping state in the last message leaves the cached prefix untouched.
4. **The model loop** runs for at most a few calls. Each tool call is validated with zod, run against the working state, and its result returned. An `ask` call ends the turn with a question and tappable options.
5. **Guards run on the reply** before it is sent (see below).
6. **Events stream back** as newline-delimited JSON: `doing` (a tool started), `card` (a result to show), `say` (the reply), `chips` (options), `state` (the new shop). The browser applies each as it arrives.
7. **The reply is spoken.** The browser posts it to `/api/speak`, which makes it speakable and streams back audio.

If the model call fails or times out, the same turn runs through the rule parser (`server/brain.ts`), so she still gets an answer.

## Tools

All in `server/tools.ts`. Each is `{ name, description, zod schema, run(state, input, ctx) }` and returns the new state, an optional card, and a compact result for the model. A tool never throws; when it cannot act it returns a plain reason and leaves state unchanged.

| Tool | What it does |
| --- | --- |
| `save_profile` | Name, town, work, UPI ID |
| `price_batch` | Cost-plus price for a batch; or the exact price that earns a target profit; or a price she names |
| `price_service` | Time-based price for a service: material, travel, hours, difficulty, hourly rate |
| `set_price` | Raise or lower by a margin step, set a price, add or remove a rate-card line |
| `add_order` | An order or appointment; resolves day words; refuses overlapping appointments |
| `record_payment` | Applies a payment oldest order first; refuses more than is owed |
| `update_order` | Edit, deliver or cancel |
| `show` | Read-only views: today, week, ledger, price list, customers |
| `make_poster` | Poster content; the browser draws it |
| `draft_message` | A WhatsApp message (reminder, ready, thanks) |
| `find_tutorial` | Search links for a design or technique |
| `ask` | One question with up to four options; ends the turn |
| `undo` | Restores the state from before the last write |
| `calculate` | Arithmetic over an expression, for any what-if no other tool answers |

Pricing lives in `shared/pricing.ts`, dates in `shared/dates.ts`, and derived views (today, month totals, customers, insights) in `shared/select.ts`. The browser imports the same selectors to draw the home screen and history without a server call.

## Keeping replies true

The model is fast and fluent, and at low effort it sometimes cuts corners. These checks are in code, not only in the prompt.

- **Number guard.** Every rupee figure in a reply must appear in a tool result, the state block, or her own words. Otherwise the model is asked to rewrite once; if that fails, the offending sentence is dropped.
- **Sum check.** A question with two or more numbers and a "how much" cue, answered with no tool call, is sent back with an instruction to compute it.
- **Script check.** A reply in the wrong script for her message is sent back once.
- **Notes check.** Planning text or tool names leaking into a reply are detected and the reply regenerated.
- **Tool refusals.** Clashing bookings, overpayments, unknown customers and unpriced items are refused by the tool with a reason the model relays.

## The no-key parser

`server/brain.ts` is a rule parser used when `ANTHROPIC_API_KEY` is absent or the model call fails. It reads number words (ढाई सौ, डेढ़ हज़ार), cost lists, order and payment sentences, and view requests in Hindi (Devanagari and Latin) and English, then calls the same tools and answers from fixed lines in `shared/lines.ts`. It exists so `docker compose up` shows a working product with no secrets.

## Voice

- **In.** `web/src/voice.ts` records with `MediaRecorder`, measures loudness to drive the wave and detect two seconds of silence, and posts the clip to `/api/listen` (ElevenLabs speech-to-text). Without a key it uses the browser's `SpeechRecognition`.
- **Wispr Flow.** Flow types into the focused field. A single input event that adds many characters is treated as dictation: it shows live, tags itself, and auto-sends after a short countdown.
- **Out.** `/api/speak` runs `speakable()` (currency, symbols and markdown turned into words per language) and streams ElevenLabs audio. One audio element is unlocked on the first tap and reused, which is what lets replies play on phones.

## Posters and images

`web/src/poster.ts` draws a 1080 x 1350 PNG on a canvas: photo area, title, two lines, price, name and town, and a UPI QR code. `/api/poster-image` (`server/image.ts`) returns a product photo from an image model: a cleaned and relit version of her photo, or a generated one from the item's name. The poster draws immediately and swaps the photo in when it arrives.

## Decisions

- **State in the browser, stateless server.** No database or accounts to provision, the same code runs on Vercel functions and in Docker, and nothing personal is stored server-side. The cost is that a shop lives in one browser.
- **Tools over free-form answers.** A wrong price costs her money. Arithmetic and dates are deterministic and unit tested; the model's job is understanding and tone.
- **Claude Haiku 5.5 at low effort, thinking off.** Voice needs a reply in about two seconds. Accuracy is recovered with tools and guards rather than a slower model.
- **Server speech-to-text.** Browser speech recognition is missing or unreliable outside Chrome, and weak for Indian languages.
- **One screen.** A line, a wave, one card and three buttons. Everything else is reached by speaking, which suits a user who may not read easily.

## Deploying

- **Docker.** `Dockerfile` builds the web app and runs `server/index.ts`, which serves the API and static files on port 8080. `docker-compose.yml` passes the optional keys through and starts with none.
- **Vercel.** `vercel.json` builds the web app to `web/dist`; each file in `api/` exports the same Hono app as a function. Keys are set as project environment variables.
