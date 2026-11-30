# Guide for agents and reviewers reading this repository

Saathi is a voice-first business assistant for women in India who earn from a skill at home. Live at https://saathi-iota-ten.vercel.app. Start with `README.md`, then `docs/ARCHITECTURE.md`.

## Where things are

| To understand | Read |
| --- | --- |
| The data model and the browser/server contract | `shared/types.ts` |
| What the assistant can do | `server/tools.ts` (fourteen tools) |
| How a turn runs and how replies are checked | `server/agent.ts` |
| Her personality and rules | `server/prompt.ts` |
| Behaviour with no API key | `server/brain.ts`, `shared/lines.ts` |
| Voice in and out | `web/src/voice.ts`, `server/listen.ts`, `server/speak.ts` |
| Wispr Flow handling | `web/src/App.tsx` (the hidden field, burst detection, countdown) |
| The screen | `web/src/App.tsx`, `web/src/cards.tsx`, `web/src/Wave.tsx`, `web/src/History.tsx` |
| Evidence that it works | `tests/*.test.ts` (116 unit tests), `tests/evals.ts` (real-model eval) |

## Commands

```
npm install
npm test            # unit tests, no keys needed
npm run typecheck
npm run build       # web app to web/dist
npm run dev         # web on 5173, API on 8080
npm run eval        # real model; needs ANTHROPIC_API_KEY
docker compose up --build
```

## Invariants to keep when changing code

- The model never does arithmetic or date maths. Add or extend a tool instead.
- A tool never throws. It returns `{ error }` for the model to relay and leaves state unchanged.
- The server stores nothing. State arrives in the request and returns in the `state` event.
- Relative imports in `shared/`, `server/`, `api/` and `tests/` end in `.js`, so the same files run under tsx, Vite, vitest and Vercel.
- Every user-facing string lives in `shared/strings.ts` (interface) or `shared/lines.ts` (fallback replies), in all seven languages.
- The app must start and be usable with no environment variables set.
