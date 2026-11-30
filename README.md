# साथी Saathi

Saathi is a business partner you talk to, for women in India who earn from a skill at home: pickles, tiffin, baking, tailoring, mehndi, parlour work. She says what she spent, who ordered and who paid. Saathi works out the price, writes the order, keeps the month's account, and makes a poster for WhatsApp.

Built for the Scaler x Wispr Flow hackathon, small business track.

## Run it

Docker, no setup:

```
docker compose up --build
```

Open http://localhost:8080. It starts without any key or `.env` file, in demo mode (see "What is real").

For open conversation in any of the seven languages, give it an Anthropic key:

```
cp .env.example .env      # then set ANTHROPIC_API_KEY
docker compose up --build
```

Without Docker (Node 22 or newer):

```
npm install
npm run dev               # http://localhost:5173
```

## Try this

Tap "सुनीता की दुकान देखें" to load a filled shop, then say or type:

| Say | Saathi does |
| --- | --- |
| आम 400, तेल 180, मसाला 150, जार 470, 40 जार बने, 4 घंटे लगे | Works out cost per jar and a selling price |
| दाम बढ़ाओ | Raises the price one step |
| पोस्टर बनाओ | Makes a poster with the price and a UPI code |
| शर्मा आंटी, 10 जार, शनिवार तक, 200 एडवांस | Writes the order and the balance |
| शर्मा आंटी ने 250 दे दिए | Records the payment |
| इस महीने का हिसाब | Shows money in, spent, saved and still owed |

With a key, also try: "who still owes me money?", "गुप्ता जी को याद दिलाने का मैसेज बनाओ", "ब्लाउज़ के गले का नया डिज़ाइन दिखाओ", or switch the demo shop to Rita (mehndi and parlour) and say "शनिवार शाम 5 बजे, पूजा की दुल्हन मेहंदी, 500 एडवांस".

## Speaking to it

**Wispr Flow.** There is no visible text box, but a hidden one always has focus, so hold your Flow hotkey and speak. Your words appear under Saathi's line with a "Wispr Flow" tag and send themselves after about a second; press any key to stop and edit. A web page cannot detect or trigger Flow, so the mic button is always there as well. Flow detects Hindi on its own. For Marathi, Gujarati, Punjabi, Tamil or Telugu, choose the language in Flow first. Flow's Hinglish mode writes Hindi in Latin letters, and Saathi answers the same way.

**Without Flow.** Tap the mic, or hold the space bar. With `ELEVENLABS_API_KEY` set, the mic records until you pause for two seconds and the server writes it down (`POST /api/listen`), which works in any browser and on phones. Without the key it falls back to the browser's own speech recognition (Chrome and Edge). A soft tone, and a short buzz on phones, mark the mic opening and closing.

**With a photo.** Tap the camera, pick a picture, then say what to do with it ("make a poster of this", "write this order down"). The model sees the photo that turn.

Saathi reads its replies aloud. With `ELEVENLABS_API_KEY` set, the voice comes from ElevenLabs through `POST /api/speak` (JSON `{ text, lang }` in, `audio/mpeg` out, streamed; the text is first made speakable, so "₹1,200" is said as "1200 रुपये"). Defaults: model `eleven_v4_turbo`, the low-latency model that covers all seven languages, and the voice Muskaan, a warm Hindi voice from the ElevenLabs library; change them with `ELEVENLABS_MODEL` and `ELEVENLABS_VOICE_ID`. Without the key the route answers 204 and the browser's own voice is used. The switch in the panel's settings turns speech off.

Languages: Hindi, Hinglish, English, Marathi, Gujarati, Punjabi, Tamil, Telugu.

## What is real

| Part | Status |
| --- | --- |
| Pricing, orders, payments, appointments, ledger | Real. Pure functions with tests. Stored in your browser only. |
| Conversation with a key | Claude calls tools; it never does the arithmetic. She can also just talk: small talk, a tired remark or a general question gets a real answer. A check sends back any reply with a number about her shop that did not come from a tool, her records or her own words, to be said again without it. |
| Conversation without a key | A rule parser that understands the example phrases above, in Hindi and English, and answers in the app's language (all seven), with a few wordings per line so it does not repeat itself. |
| Voice | ElevenLabs when `ELEVENLABS_API_KEY` is set; otherwise the browser's speech synthesis. |
| Demo shops | Sunita's and Rita's shops load in the app's language: names, items and units are in that script, amounts are the same. |
| Poster | Drawn in the browser. Shared through the system share sheet, or downloaded. |
| Poster photo | With `OPENROUTER_API_KEY` or `GEMINI_API_KEY` set, `POST /api/poster-image` asks an image model (`SAATHI_IMAGE_MODEL`) for a clean product photo, from her own photo when she attached one. Without a key it answers 204 and the poster has no photo. |
| Photos | She can attach a photo and then speak ("इसका पोस्टर बनाओ", "ये ऑर्डर लिख लो"). With an Anthropic key Claude sees the photo; without one it is ignored. |
| WhatsApp | Opens WhatsApp with the message ready. Saathi does not send anything itself. |
| UPI IDs in the demo shops | Made up. Set your own in the menu. |

## How it works

One Node service. The browser holds the shop's state and sends it with each message; the server runs the model and tools on it and streams back what it did, one event per line; nothing is stored on the server.

```
shared/    types (the contract), pricing, dates, selectors, text, demo shops
server/    app.ts (routes), agent.ts (Claude tool loop), tools.ts, brain.ts (no-key parser), prompt.ts, speak.ts (voice), listen.ts (speech to text), image.ts (poster photo)
web/src/   App, store, voice (Flow, mic, speech), Wave, History (past work and settings), poster, cards
api/       entry points for Vercel
tests/     unit tests, and evals.ts for the real model
```

## Tests

```
npm test          # pricing, tools, selectors, parser, number guard, speakable text, demo shops
npm run eval      # needs a key: runs spoken sentences in eight languages through the real model
npm run eval -- chat   # only the conversation lines: small talk, off-topic, tired, thanks
```
