import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from '../server/app.js';
import { parseSpeakRequest, speakable } from '../server/speak.js';
import { seedShop } from '../shared/seed.js';
import { allLines, indianNumber, line } from '../shared/lines.js';
import { LANGS, type Lang, type TurnRequest } from '../shared/types.js';
import { brainTurn } from '../server/brain.js';
import { parseTurnRequest, runTurn } from '../server/agent.js';

describe('speakable', () => {
  it('says rupees in the language of the reply', () => {
    expect(speakable('₹1,200 बाकी हैं।', 'hi')).toBe('1200 रुपये बाकी हैं।');
    expect(speakable('Balance ₹1,200.', 'en')).toBe('Balance 1200 rupees.');
    expect(speakable('કુલ ₹1,200 બાકી છે.', 'gu')).toBe('કુલ 1200 રૂપિયા બાકી છે.');
    expect(speakable('ਹੁਣ ₹200 ਬਾਕੀ ਹਨ।', 'pa')).toBe('ਹੁਣ 200 ਰੁਪਏ ਬਾਕੀ ਹਨ।');
    expect(speakable('மொத்தம் ₹240.', 'ta')).toBe('மொத்தம் 240 ரூபாய்.');
    expect(speakable('మొత్తం ₹240.', 'te')).toBe('మొత్తం 240 రూపాయలు.');
    expect(speakable('एकूण ₹२०० बाकी.', 'mr')).toBe('एकूण 200 रुपये बाकी.');
  });
  it('follows the script of the text, not only the app language', () => {
    expect(speakable('Sharma aunty ke ₹200 aa gaye, ₹1 baaki hai.', 'hi')).toBe('Sharma aunty ke 200 rupaye aa gaye, 1 rupaya baaki hai.');
    expect(speakable('गुप्ता जी के ₹200 मिल गए।', 'en')).toBe('गुप्ता जी के 200 रुपये मिल गए।');
    expect(speakable('You are owed ₹400 in all.', 'hi')).toBe('You are owed 400 rupees in all.');
  });
  it('reads Indian grouping, Rs and /- as one amount', () => {
    expect(speakable('Total ₹1,20,000', 'en')).toBe('Total 120000 rupees');
    expect(speakable('Rs. 250/- only', 'en')).toBe('250 rupees only');
    expect(speakable('कुल 250/- दीजिए', 'hi')).toBe('कुल 250 रुपये दीजिए');
  });
  it('expands the signs that have a spoken form', () => {
    expect(speakable('10 × ₹40', 'hi')).toBe('10 गुणा 40 रुपये');
    expect(speakable('10 x 40 jars, 30% saved, tea & snacks', 'en')).toBe('10 times 40 jars, 30 percent saved, tea and snacks');
  });
  it('strips markdown, emoji, brackets and stray punctuation', () => {
    expect(speakable('**Done!** The poster is ready 🙂', 'en')).toBe('Done. The poster is ready');
    expect(speakable('- आम: ₹400\n- तेल: ₹180', 'hi')).toBe('आम, 400 रुपये. तेल, 180 रुपये');
    expect(speakable('दोपहर 2:30 बजे "कविता" का काम है (फेशियल).', 'hi')).toBe('दोपहर 2:30 बजे कविता का काम है, फेशियल.');
    expect(speakable('See [the video](https://example.com/x) — now', 'en')).toBe('See the video, now');
    expect(speakable('# Title\n> quote | a/b = c @ d … `code`', 'en')).not.toMatch(/[#>|=@`*_…\\/]/);
  });
  it('returns nothing for nothing', () => {
    expect(speakable('  🙂 ** ', 'hi')).toBe('');
  });
});

describe('POST /api/speak', () => {
  const saved = process.env.ELEVENLABS_API_KEY;
  afterEach(() => {
    if (saved === undefined) delete process.env.ELEVENLABS_API_KEY;
    else process.env.ELEVENLABS_API_KEY = saved;
    vi.unstubAllGlobals();
  });
  const post = (body: unknown) =>
    app.fetch(new Request('http://x/api/speak', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));

  it('answers 204 without a key, so the browser uses its own voice', async () => {
    delete process.env.ELEVENLABS_API_KEY;
    const res = await post({ text: 'नमस्ते', lang: 'hi' });
    expect(res.status).toBe(204);
  });
  it('rejects a request with no text', async () => {
    expect((await post({ lang: 'hi' })).status).toBe(400);
    expect(parseSpeakRequest({ text: 'hello', lang: 'xx' })).toEqual({ text: 'hello', lang: 'hi' });
  });
  it('streams the audio through, sends speakable text, and reuses an identical clip', async () => {
    process.env.ELEVENLABS_API_KEY = 'test-key';
    const sent: { text: string; language_code?: string; model_id: string }[] = [];
    const fetchMock = vi.fn(async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(String(init.body)));
      return new Response(new Uint8Array([73, 68, 51, 4, 0, 0]), { status: 200, headers: { 'Content-Type': 'audio/mpeg' } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const first = await post({ text: 'कुल ₹1,200 बाकी हैं। **ठीक**', lang: 'hi' });
    expect(first.status).toBe(200);
    expect(first.headers.get('Content-Type')).toBe('audio/mpeg');
    expect(new Uint8Array(await first.arrayBuffer()).length).toBe(6);
    expect(sent[0].text).toBe('कुल 1200 रुपये बाकी हैं। ठीक');
    expect(sent[0].language_code).toBe('hi');
    await new Promise((r) => setTimeout(r, 20));
    const second = await post({ text: 'कुल ₹1,200 बाकी हैं। **ठीक**', lang: 'hi' });
    expect(second.status).toBe(200);
    expect(second.headers.get('X-Saathi-Voice')).toBe('cache');
    expect(new Uint8Array(await second.arrayBuffer()).length).toBe(6);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it('answers 204 when the voice service refuses', async () => {
    process.env.ELEVENLABS_API_KEY = 'test-key';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('{"detail":{"status":"quota_exceeded"}}', { status: 401 })),
    );
    const res = await post({ text: 'यह नहीं चलेगा', lang: 'hi' });
    expect(res.status).toBe(204);
  });
});

describe('a photo with her words, and the poster photo route', () => {
  const TODAY = '2026-11-30';
  const body = { text: 'इसका पोस्टर बनाओ', via: 'voice', history: [], state: seedShop('sunita', TODAY), lang: 'hi', today: TODAY, now: '10:00' };
  it('accepts a photo, and drops one that is not valid instead of refusing the turn', () => {
    expect(parseTurnRequest({ ...body, photo: { mime: 'image/jpeg', data: 'A'.repeat(64) } })?.photo).toEqual({ mime: 'image/jpeg', data: 'A'.repeat(64) });
    expect(parseTurnRequest({ ...body, photo: { mime: 'image/gif', data: 'A'.repeat(64) } })).toMatchObject({ text: body.text, photo: undefined });
    expect(parseTurnRequest({ ...body, photo: { mime: 'image/jpeg', data: 'A'.repeat(2_500_001) } })?.photo).toBeUndefined();
    expect(parseTurnRequest({ ...body, photo: { mime: 'image/jpeg', data: 'data:image/jpeg;base64,AAAA' } })?.photo).toBeUndefined();
    expect(parseTurnRequest(body)?.photo).toBeUndefined();
  });
  it('ignores the photo in no-key mode', async () => {
    const req = parseTurnRequest({ ...body, photo: { mime: 'image/jpeg', data: 'A'.repeat(64) } })!;
    const t = await runTurn(req, () => {}, { forceDemo: true });
    expect(t.calls[0]).toMatchObject({ name: 'make_poster' });
  });
  it('answers 204 for a poster photo when no image key is set, and 400 for a bad request', async () => {
    const keys = { o: process.env.OPENROUTER_API_KEY, g: process.env.GEMINI_API_KEY };
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const post = (b: unknown) => app.fetch(new Request('http://x/api/poster-image', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }));
    try {
      expect((await post({ item: 'आम का अचार', work: 'अचार' })).status).toBe(204);
      expect((await post({ work: 'अचार' })).status).toBe(400);
      expect((await post({ item: 'x', photo: { mime: 'text/html', data: 'AAAA' } })).status).toBe(400);
    } finally {
      if (keys.o !== undefined) process.env.OPENROUTER_API_KEY = keys.o;
      if (keys.g !== undefined) process.env.GEMINI_API_KEY = keys.g;
    }
  });
});

describe('the demo shop in every language', () => {
  const TODAY = '2026-11-30';
  const SCRIPT: Record<Lang, RegExp> = { hi: /[ऀ-ॿ]/, mr: /[ऀ-ॿ]/, en: /[a-z]/i, gu: /[઀-૿]/, pa: /[਀-੿]/, ta: /[஀-௿]/, te: /[ఀ-౿]/ };
  const INDIC = /[ऀ-ॿ઀-૿਀-੿஀-௿ఀ-౿]/;
  it('keeps Hindi as the default', () => {
    expect(seedShop('sunita', TODAY)).toEqual(seedShop('sunita', TODAY, 'hi'));
    expect(seedShop('sunita', TODAY).profile?.name).toBe('सुनीता');
  });
  it('gives the English shop English names, with nothing left in another script', () => {
    const s = seedShop('sunita', TODAY, 'en');
    expect(s.profile).toMatchObject({ name: 'Sunita', town: 'Karnal', work: 'Mango pickle' });
    expect(s.items[0]).toMatchObject({ name: 'Mango pickle', unit: 'jar' });
    expect(s.orders.map((o) => o.customer)).toEqual(['Meena', 'Gupta ji', 'Verma ji']);
    const r = seedShop('rita', TODAY, 'en');
    expect(r.items.map((i) => i.name)).toEqual(['Threading', 'Eyebrows', 'Facial', 'Bridal mehndi']);
    expect(r.orders[0].customer).toBe('Kavita');
    expect(JSON.stringify([s, r])).not.toMatch(INDIC);
  });
  it('uses the script of each language and the same amounts', () => {
    const keep = /^\d{4}-\d{2}-\d{2}$|^\d{2}:\d{2}$|^(open|in|out|goods|service)$|@upi$/;
    const shape = (x: unknown) => JSON.stringify(x, (_k, v) => (typeof v === 'string' && !keep.test(v) ? '' : v));
    for (const which of ['sunita', 'rita'] as const) {
      const base = seedShop(which, TODAY);
      for (const lang of LANGS) {
        const s = seedShop(which, TODAY, lang);
        expect(shape(s), `${which} ${lang}`).toBe(shape(base));
        for (const text of [s.profile!.name, s.profile!.town, s.profile!.work, ...s.items.map((i) => i.name), ...s.orders.map((o) => o.customer)]) {
          expect(text, `${which} ${lang}`).toMatch(SCRIPT[lang]);
        }
      }
    }
  });
});

describe('fallback lines', () => {
  const SCRIPT: Record<Lang, RegExp> = { hi: /[ऀ-ॿ]/g, mr: /[ऀ-ॿ]/g, en: /[a-z]/gi, gu: /[઀-૿]/g, pa: /[਀-੿]/g, ta: /[஀-௿]/g, te: /[ఀ-౿]/g };
  it('exist in all seven languages, each in its own script', () => {
    for (const lang of LANGS) {
      for (const key of ['retry', 'unsure', 'first', 'hello', 'thanks', 'tired', 'ok', 'poster', 'customers_none', 'err_bad_day', 'err_no_undo'] as const) {
        const text = line(key, lang);
        const letters = (text.match(/\p{L}/gu) ?? []).length;
        expect((text.match(SCRIPT[lang]) ?? []).length, `${lang} ${key}: ${text}`).toBeGreaterThan(letters / 2);
      }
    }
  });
  it('write amounts with Indian digit grouping', () => {
    expect(indianNumber(1200)).toBe('1,200');
    expect(indianNumber(120000)).toBe('1,20,000');
    expect(indianNumber(12345678)).toBe('1,23,45,678');
    expect(indianNumber(999)).toBe('999');
    expect(line('customers', 'en', { name: 'Gupta ji', balance: 1200, total: 125000 })).toBe('Gupta ji owes ₹1,200. ₹1,25,000 is owed to you in all.');
  });
  it('pick a variant from her words, the same one for the same words', () => {
    const picked = new Set(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map((s) => line('unsure', 'hi', {}, s)));
    expect(picked.size).toBeGreaterThan(1);
    expect(line('unsure', 'hi', {}, 'same')).toBe(line('unsure', 'hi', {}, 'same'));
    expect(allLines('unsure').length).toBeGreaterThanOrEqual(14);
  });
});

describe('the rule parser, spoken to kindly', () => {
  const TODAY = '2026-11-30';
  const turn = (text: string, lang: Lang = 'hi', history: TurnRequest['history'] = []) =>
    brainTurn({ text, via: 'voice', history, state: seedShop('sunita', TODAY, lang), lang, today: TODAY, now: '10:00' }, () => {});
  it('answers small talk instead of saying it did not understand', () => {
    expect(allLines('hello')).toContain(turn('नमस्ते').say);
    expect(allLines('thanks')).toContain(turn('धन्यवाद').say);
    expect(allLines('whoami')).toContain(turn('tum kaun ho?').say);
    expect(allLines('tired')).toContain(turn('aaj bahut kaam tha').say);
    const en = turn('thank you so much', 'en').say;
    expect(allLines('thanks')).toContain(en);
    expect(en).not.toMatch(/[ऀ-ॿ]/);
  });
  it('suggests two things to say when it cannot follow', () => {
    for (const lang of LANGS) {
      const t = turn('qwerty zxcvb plugh', lang);
      expect(allLines('unsure')).toContain(t.say);
      expect((t.say.match(/"/g) ?? []).length).toBe(4);
    }
  });
  it('answers a Tamil speaker in Tamil', () => {
    const t = turn('இந்த மாத கணக்கு', 'ta');
    expect(t.plan).toMatchObject({ kind: 'tool', tool: 'show' });
    expect(t.say).toMatch(/[஀-௿]/);
    expect(t.say).not.toMatch(/[ऀ-ॿ]/);
  });
  it('does not answer the same words the same way every time', () => {
    const said = new Set<string>();
    const history: TurnRequest['history'] = [];
    for (let i = 0; i < 4; i++) {
      const t = turn('qwerty zxcvb plugh', 'hi', [...history]);
      said.add(t.say);
      history.push({ role: 'user', text: 'qwerty zxcvb plugh' }, { role: 'assistant', text: t.say });
    }
    expect(said.size).toBeGreaterThan(1);
  });
});
