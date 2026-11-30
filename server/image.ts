// Poster photo from an image model. Optional: needs OPENROUTER_API_KEY or GEMINI_API_KEY.
// With her photo it cleans it up as a product shot; without one it makes a plain product photo from the item's name.

const MODEL = () => process.env.SAATHI_IMAGE_MODEL?.trim() || 'gemini-nano-banana-2.1';
const GEMINI = (model: string) => `https://generativelanguage.googleapis.com/v1/models/${model}:generateContent`;
const OPENROUTER = 'https://openrouter.ai/api/v1/chat/completions';

export const hasImageKey = () => Boolean(process.env.OPENROUTER_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim());

export type PosterImageRequest = { item: string; work?: string; photo?: { mime: string; data: string } };
export type PosterImage = { mime: string; data: string };

function prompt(req: PosterImageRequest): string {
  const subject = `"${req.item}"${req.work ? ` (a home business in India: ${req.work})` : ''}`;
  const look =
    'Square-on product photograph, natural daylight from a window, clean warm off-white backdrop, ' +
    'soft real shadow, appetising and honest, no text, no labels, no logos, no hands, no props that are not part of the product. ' +
    'Portrait framing with the product filling most of the frame.';
  return req.photo
    ? `This is a phone photo of ${subject}. Keep the exact same product, its real colours, shape and container. ` +
        `Remove the cluttered background and relight it as a clean product photo. ${look}`
    : `A photo of homemade ${subject} as it is really sold in India. ${look}`;
}

async function viaOpenRouter(key: string, req: PosterImageRequest): Promise<PosterImage | null> {
  const content: unknown[] = [{ type: 'text', text: prompt(req) }];
  if (req.photo) content.push({ type: 'image_url', image_url: { url: `data:${req.photo.mime};base64,${req.photo.data}` } });
  const res = await fetch(OPENROUTER, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({ model: `google/${MODEL()}`, modalities: ['image', 'text'], messages: [{ role: 'user', content }] }),
    signal: AbortSignal.timeout(50_000),
  });
  if (!res.ok) {
    console.warn(`poster image (openrouter): ${res.status} ${(await res.text()).slice(0, 200)}`);
    return null;
  }
  const body = (await res.json()) as { choices?: { message?: { images?: { image_url?: { url?: string } }[] } }[] };
  const url = body.choices?.[0]?.message?.images?.[0]?.image_url?.url ?? '';
  const m = /^data:([^;]+);base64,(.+)$/s.exec(url);
  return m ? { mime: m[1], data: m[2] } : null;
}

async function viaGemini(key: string, req: PosterImageRequest): Promise<PosterImage | null> {
  const parts: unknown[] = [{ text: prompt(req) }];
  if (req.photo) parts.push({ inline_data: { mime_type: req.photo.mime, data: req.photo.data } });
  const res = await fetch(GEMINI(MODEL()), {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts }] }),
    signal: AbortSignal.timeout(50_000),
  });
  if (!res.ok) {
    console.warn(`poster image (gemini): ${res.status} ${(await res.text()).slice(0, 200)}`);
    return null;
  }
  const body = (await res.json()) as {
    candidates?: { content?: { parts?: { inlineData?: { mimeType: string; data: string } }[] } }[];
  };
  for (const part of body.candidates?.[0]?.content?.parts ?? []) {
    if (part.inlineData?.data) return { mime: part.inlineData.mimeType, data: part.inlineData.data };
  }
  return null;
}

/** Returns the image, or null when there is no key, the model declines, or the call fails. Never throws. */
export async function posterImage(req: PosterImageRequest): Promise<PosterImage | null> {
  if (!req.item?.trim()) return null;
  const openrouter = process.env.OPENROUTER_API_KEY?.trim();
  const gemini = process.env.GEMINI_API_KEY?.trim();
  try {
    if (openrouter) return await viaOpenRouter(openrouter, req);
    if (gemini) return await viaGemini(gemini, req);
    return null;
  } catch (err) {
    console.warn(`poster image: ${(err as Error).message}`);
    return null;
  }
}
