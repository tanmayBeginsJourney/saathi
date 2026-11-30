# साथी Saathi

**A business partner she talks to.** Saathi is a voice-first assistant for women in India who earn from a skill at home: pickles, tiffin, baking, tailoring, mehndi, parlour work. She says what she spent, who ordered and who paid, in her own language. Saathi works out the price, writes the order, keeps the month's account, makes a poster for WhatsApp, and says the answer back.

**Try it: https://saathi-iota-ten.vercel.app**

Built for *India Runs on Voice*, the Scaler x Wispr Flow hackathon (small business track).

| Home | Listening | An order, written down | A poster to send |
| --- | --- | --- | --- |
| ![Home screen](docs/screens/home.png) | ![Listening](docs/screens/listening.png) | ![Order card](docs/screens/order.png) | ![Poster](docs/screens/poster.png) |

## What it does

| She says | Saathi does |
| --- | --- |
| "आम 400, तेल 180, मसाला 150, जार 470, 40 जार बने" | Works out cost per jar and a selling price |
| "10 jars cost me 80, what do I charge to make 200?" | Answers ₹28, the exact price that earns it |
| "शर्मा आंटी, 10 जार, शनिवार तक, 200 एडवांस" | Writes the order, the due date and the balance |
| "शर्मा आंटी ने 250 दे दिए" | Records the payment against what she owed |
| *attaches a photo* "इसका पोस्टर बनाओ" | Makes a poster with the price and a UPI code, with a clean product photo |
| "शनिवार शाम 5 बजे, पूजा की दुल्हन मेहंदी" | Books the appointment, or refuses and says why if it clashes |
| "who still owes me money?" | Lists balances and offers to draft the reminder |
| "आज बहुत काम था" | Answers like a person, then mentions tomorrow's order |

It understands and speaks Hindi, Hinglish, English, Marathi, Gujarati, Punjabi, Tamil and Telugu, and replies in the language and script of her last message.

## Speaking to it

- **Wispr Flow.** A hidden text field always has focus, so the Flow hotkey works anywhere on the page. Dictated words appear under Saathi's line with a "Wispr Flow" tag and send themselves after about a second; any key press stops that. A web page cannot detect or trigger Flow, so the mic is always available too.
- **The mic.** Tap it, or hold the space bar. It records until she pauses for two seconds, and the server writes it down (`POST /api/listen`). This works in any browser and on phones. A soft tone, a short buzz on Android and a slow ring around the button show that it is listening.
- **A photo, then words.** Tap the camera, pick a picture, then say what to do with it. The model sees the photo that turn, so it can name the product or read a written order.
- **Replies are spoken** in an ElevenLabs voice. Text is made speakable first, so "₹1,200" is read as "1200 रुपये".

## How it stays correct

The model decides what to do; code does the sums.

- **Fourteen tools** (`server/tools.ts`) hold all pricing, dates, orders, payments and ledger logic as pure functions. The model never adds, multiplies or resolves "Saturday" itself. A `calculate` tool covers every other what-if.
- **A number guard** (`server/agent.ts`) checks each reply. A rupee figure that did not come from a tool result, her shop's state or her own words sends the reply back to be rewritten.
- **A sum check.** If she gave numbers and asked for a figure and the model answers without working it out, it is sent back once to do the sum.
- **No claimed saves.** The prompt forbids saying something is noted unless a tool saved it that turn. Clashing appointments and overpayments are refused by the tool, not the model.
- **Undo.** Every turn that writes keeps the previous state, restored by one tap or by saying it was wrong.

## Run it

Docker, no setup and no keys:

```
docker compose up --build
```

Open http://localhost:8080. Without keys Saathi runs in **demo mode**: a rule parser that understands the example phrases in Hindi and English, with no model, voice or generated images.

For the full product, copy `.env.example` to `.env` and set what you have:

| Variable | Gives you | Without it |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Open conversation in eight languages, photo understanding (Claude Haiku 5.5) | Demo mode |
| `ELEVENLABS_API_KEY` | Saathi's voice, and a mic that works in every browser | Browser speech synthesis and recognition |
| `OPENROUTER_API_KEY` or `GEMINI_API_KEY` | A generated or cleaned-up product photo on posters | Her own photo, or a brand texture panel |

Optional overrides (`SAATHI_MODEL`, `SAATHI_EFFORT`, `ELEVENLABS_VOICE_ID`, `ELEVENLABS_MODEL`, `ELEVENLABS_STT_MODEL`, `SAATHI_IMAGE_MODEL`) are documented in `.env.example`.

Without Docker (Node 22 or newer):

```
npm install
npm run dev        # web on http://localhost:5173, API on 8080
```

## Try this

Open the panel (top right), go to settings, load Sunita's shop, then say or type:

1. `आम 400, तेल 180, मसाला 150, जार 470, 40 जार बने, 4 घंटे लगे`
2. `थोड़ा ज़्यादा रखो`
3. `इसका पोस्टर बनाओ`
4. `शर्मा आंटी, 10 जार, शनिवार तक, 200 एडवांस`
5. `शर्मा आंटी ने 250 दे दिए`
6. `who still owes me money?`
7. `इस महीने का हिसाब`

Then load Rita's parlour and try `शुक्रवार दोपहर 2 बजे नेहा की दुल्हन मेहंदी लिख लो`. It clashes with an existing booking, and Saathi says so.

## What is real

| Part | Status |
| --- | --- |
| Pricing, orders, payments, appointments, ledger | Real. Pure functions with unit tests. Stored only in the browser (`localStorage`). |
| Conversation | Claude Haiku 5.5 calling tools, with the guards above. Without a key, a rule parser for the example phrases. |
| Voice in and out | ElevenLabs speech-to-text and text-to-speech when the key is set; the browser's own otherwise. |
| Poster | Drawn in the browser on a canvas. The photo area uses her photo, a cleaned version of it, or a generated one. |
| WhatsApp | Opens WhatsApp with the poster or message ready. Saathi never sends anything by itself. |
| UPI IDs in the demo shops | Made up. Set a real one in settings. |
| Accounts, login, sync | None. One browser, one shop. |

## How it works

One stateless Node service. The browser keeps the shop's state and sends it with every message; the server runs the model and tools on it and streams back what happened, one JSON event per line.

```mermaid
flowchart LR
  A[Voice: Wispr Flow or mic] --> B[Browser: state in localStorage]
  P[Photo] --> B
  B -- "POST /api/turn (text, photo, state)" --> C[Agent loop: Claude Haiku 5.5]
  C -- tool call --> D[Tools: pricing, orders, ledger, calculate]
  D -- result --> C
  C --> G[Guards: numbers, script, sums]
  G -- "events: doing, card, say, chips, state" --> B
  B -- "/api/speak" --> V[ElevenLabs voice]
  B -- "/api/poster-image" --> I[Image model]
```

```
shared/    types.ts (the contract), pricing, dates, selectors, seed shops, text in seven languages
server/    app.ts (routes), agent.ts (model loop and guards), tools.ts, prompt.ts,
           brain.ts (no-key parser), speak.ts, listen.ts, image.ts
web/src/   App, store, voice (Flow, mic, playback), Wave, History, cards, poster
api/       Vercel entry points for the same Hono app
tests/     unit tests and evals.ts
docs/      ARCHITECTURE.md, screenshots
```

The turn lifecycle, every tool and the design decisions are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). A short map for anyone reviewing the code is in [AGENTS.md](AGENTS.md).

## Tests

```
npm test          # 116 unit tests: pricing, tools, selectors, parser, guard, speech text, calculator
npm run eval      # needs ANTHROPIC_API_KEY: 60 spoken sentences through the real model
npm run typecheck
```

The eval checks which tool was called and with what arguments, the reply's script and length, and latency, across eight languages. Last full run: 59 of 60 passing, median turn 1.8 seconds, longest 3.6. The model is not deterministic, so runs vary by a line or two.

## Known limits

- The model occasionally skips a tool call. The server guards catch the common cases, not all of them.
- Reading real handwriting from a photo is untested beyond a rendered note.
- iPhones do not let web pages vibrate, so the mic's buzz is Android only.
- A page cannot tell Wispr Flow from a large paste; both show the Flow tag.
- State lives in one browser. Clearing site data clears the shop.
