// Saathi's ears: a short recording in, her words out, through ElevenLabs speech-to-text.
// Used when the browser has no speech recognition of its own, or it fails. No key: 204.
import type { Lang } from '../shared/types.js';

const STT_URL = 'https://api.elevenlabs.io/v1/speech-to-text';
const MODEL = () => process.env.ELEVENLABS_STT_MODEL?.trim() || 'scribe_v1';
const CODE: Record<Lang, string> = { hi: 'hin', en: 'eng', mr: 'mar', gu: 'guj', pa: 'pan', ta: 'tam', te: 'tel' };
const MAX_BYTES = 4 * 1024 * 1024;

export const hasEars = () => Boolean(process.env.ELEVENLABS_API_KEY?.trim());

/** Returns what was said, '' when nothing was heard, or null when it could not be transcribed. Never throws. */
export async function transcribe(audio: Blob, lang: Lang | undefined): Promise<string | null> {
  const key = process.env.ELEVENLABS_API_KEY?.trim();
  if (!key || audio.size === 0 || audio.size > MAX_BYTES) return null;
  const form = new FormData();
  form.append('model_id', MODEL());
  form.append('file', audio, 'speech');
  form.append('tag_audio_events', 'false');
  // English and Hinglish are left for the model to detect; a chosen Indian language is a strong hint.
  if (lang && lang !== 'en' && lang !== 'hi') form.append('language_code', CODE[lang]);
  try {
    const res = await fetch(STT_URL, { method: 'POST', headers: { 'xi-api-key': key }, body: form, signal: AbortSignal.timeout(20_000) });
    if (!res.ok) {
      console.warn(`listen: ${res.status} ${(await res.text()).slice(0, 200)}`);
      return null;
    }
    const body = (await res.json()) as { text?: string };
    return (body.text ?? '').replace(/\s+/g, ' ').trim();
  } catch (err) {
    console.warn(`listen: ${(err as Error).message}`);
    return null;
  }
}
