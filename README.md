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

**Wispr Flow.** The message box keeps focus, so hold your Flow hotkey and speak. The text lands in the box and sends itself after about a second; press any key to stop it and edit. Flow detects Hindi on its own. For Marathi, Gujarati, Punjabi, Tamil or Telugu, choose the language in Flow first. Flow's Hinglish mode writes Hindi in Latin letters, and Saathi answers the same way.

**Without Flow.** Tap the mic, or hold the space bar while the box is empty. This uses the browser's speech recognition and works in Chrome and Edge.

Saathi reads its replies aloud when the browser has a voice for that language. The speaker button in the top bar turns this off.

Languages: Hindi, Hinglish, English, Marathi, Gujarati, Punjabi, Tamil, Telugu.

## What is real

| Part | Status |
| --- | --- |
| Pricing, orders, payments, appointments, ledger | Real. Pure functions with tests. Stored in your browser only. |
| Conversation with a key | Claude calls tools; it never does the arithmetic. A check rejects any reply containing a number that did not come from a tool. |
| Conversation without a key | A rule parser that understands the example phrases above, in Hindi and English. |
| Poster | Drawn in the browser. Shared through the system share sheet, or downloaded. |
| WhatsApp | Opens WhatsApp with the message ready. Saathi does not send anything itself. |
| UPI IDs in the demo shops | Made up. Set your own in the menu. |

## How it works

One Node service. The browser holds the shop's state and sends it with each message; the server runs the model and tools on it and streams back what it did, one event per line; nothing is stored on the server.

```
shared/    types (the contract), pricing, dates, selectors, text, demo shops
server/    app.ts (routes), agent.ts (Claude tool loop), tools.ts, brain.ts (no-key parser), prompt.ts
web/src/   App, store, voice (Flow, mic, speech), kolam (the mark), poster, cards/
api/       entry points for Vercel
tests/     unit tests, and evals.ts for the real model
```

## Tests

```
npm test          # pricing, tools, selectors, parser, number guard
npm run eval      # needs a key: runs spoken sentences in eight languages through the real model
```
