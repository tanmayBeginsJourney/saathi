// The Hono app: POST /api/turn, POST /api/speak, POST /api/poster-image and GET /api/health. Stateless, no filesystem reads,
// so the same export runs under Node (server/index.ts) and Vercel.
import { Hono } from 'hono';
import type { Health, PosterImageRequest, TurnEvent } from '../shared/types.js';
import { z } from 'zod';
import { hasKey, parseTurnRequest, photoSchema, runTurn } from './agent.js';
import { hasImageKey, posterImage } from './image.js';
import { hasEars, transcribe } from './listen.js';
import { parseSpeakRequest, speakResponse } from './speak.js';
import { LANGS, type Lang } from '../shared/types.js';

const NDJSON = {
  'Content-Type': 'application/x-ndjson; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Accel-Buffering': 'no',
};

export const app = new Hono();

app.get('/api/health', (c) => {
  const body: Health = { ok: true, brain: hasKey() ? 'claude' : 'demo', ears: hasEars() };
  return c.json(body, 200, { 'Cache-Control': 'no-store' });
});

app.post('/api/turn', async (c) => {
  let raw: unknown = null;
  try {
    raw = await c.req.json();
  } catch {
    raw = null;
  }
  const req = parseTurnRequest(raw);
  const enc = new TextEncoder();
  const lineOf = (e: TurnEvent) => enc.encode(JSON.stringify(e) + '\n');
  if (!req) return new Response(lineOf({ type: 'error', code: 'bad_request' }), { status: 400, headers: NDJSON });

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let open = true;
      const emit = (e: TurnEvent) => {
        if (!open) return;
        try {
          controller.enqueue(lineOf(e));
        } catch {
          open = false; // the browser went away
        }
      };
      try {
        await runTurn(req, emit);
      } catch (e) {
        console.error('[saathi] turn failed', e instanceof Error ? e.message : e);
        emit({ type: 'error', code: 'model' });
      }
      if (open) {
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      }
    },
  });
  return new Response(stream, { status: 200, headers: NDJSON });
});

// Saathi's ears: the recording as the request body (?lang=hi), JSON { text } out. 204 means "no ears here, use the browser's".
app.post('/api/listen', async (c) => {
  const none = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  if (!hasEars()) return none();
  const q = c.req.query('lang');
  const lang = (LANGS as string[]).includes(q ?? '') ? (q as Lang) : undefined;
  let audio: Blob;
  try {
    audio = await c.req.blob();
  } catch {
    return c.json({ error: 'bad_request' }, 400, { 'Cache-Control': 'no-store' });
  }
  const text = await transcribe(audio, lang);
  if (text === null) return c.json({ error: 'failed' }, 502, { 'Cache-Control': 'no-store' });
  return c.json({ text }, 200, { 'Cache-Control': 'no-store' });
});

// Saathi's voice: JSON { text, lang } in, audio/mpeg out. 204 means "no voice here, use your own".
app.post('/api/speak', async (c) => {
  let raw: unknown = null;
  try {
    raw = await c.req.json();
  } catch {
    raw = null;
  }
  const req = parseSpeakRequest(raw);
  if (!req) return c.json({ error: 'bad_request' }, 400, { 'Cache-Control': 'no-store' });
  return speakResponse(req);
});

const posterImageSchema = z.object({
  item: z.string().trim().min(1).max(120),
  work: z.string().trim().max(200).optional(),
  photo: photoSchema.optional(),
});

// A photo for the poster: JSON PosterImageRequest in, JSON { mime, data } out. 204 means "no picture, draw the poster without one".
app.post('/api/poster-image', async (c) => {
  let raw: unknown = null;
  try {
    raw = await c.req.json();
  } catch {
    raw = null;
  }
  const parsed = posterImageSchema.safeParse(raw);
  if (!parsed.success) return c.json({ error: 'bad_request' }, 400, { 'Cache-Control': 'no-store' });
  const none = () => new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  if (!hasImageKey()) return none();
  try {
    const req: PosterImageRequest = parsed.data;
    const image = await posterImage(req);
    return image ? c.json({ mime: image.mime, data: image.data }, 200, { 'Cache-Control': 'no-store' }) : none();
  } catch (e) {
    console.error('[saathi] poster image failed', e instanceof Error ? e.message : e);
    return none();
  }
});

export default app;
