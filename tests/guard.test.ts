import { describe, expect, it } from 'vitest';
import type { TurnEvent } from '../shared/types.js';
import { seedShop } from '../shared/seed.js';
import { guardSay, numbersIn, parseTurnRequest, replyLanguage, runTurn, stateBlock, unknownNumbers, wrongScript } from '../server/agent.js';

const TODAY = '2026-11-30';
const facts = ['{"price":40,"cost_per_unit":30,"saved_per_unit":10,"per_hour":100}', 'आम 400, तेल 180'];
const fallback = () => 'FALLBACK';

describe('the number guard', () => {
  it('passes a reply whose numbers all come from the facts', () => {
    const g = guardSay('एक जार की लागत ₹30, दाम ₹40 रखिए। घंटे के ₹100।', facts, fallback);
    expect(g).toMatchObject({ replaced: false, say: 'एक जार की लागत ₹30, दाम ₹40 रखिए। घंटे के ₹100।' });
  });
  it('replaces a reply with a number absent from the facts', () => {
    const g = guardSay('दाम ₹40 रखिए, महीने में ₹12000 बचेंगे।', facts, fallback);
    expect(g.replaced).toBe(true);
    expect(g.say).toBe('FALLBACK');
    expect(g.missing).toEqual([12000]);
  });
  it('reads digits in Indian scripts and thousands commas', () => {
    expect(numbersIn('₹१,२०० और ₹1,200 और ૪૦ ਅਤੇ 30.5')).toEqual([1200, 1200, 40, 30.5]);
    expect(unknownNumbers('₹४० रखिए', facts)).toEqual([]);
  });
  it('counts numbers she spoke as words', () => {
    expect(unknownNumbers('तेल ₹250 लिखा', ['ढाई सौ का तेल'])).toEqual([]);
    expect(unknownNumbers('तेल ₹2500 लिखा', ['ढाई सौ का तेल'])).toEqual([2500]);
  });
  it('lets a reply with no numbers through', () => {
    expect(guardSay('पोस्टर तैयार है।', [], fallback).replaced).toBe(false);
  });
});

describe('the reply language', () => {
  it('follows the script of her latest words, whatever the pill says', () => {
    expect(replyLanguage('શર્મા આંટીએ 200 રૂપિયા આપ્યા', 'hi')).toMatchObject({ script: 'gujr', label: 'Gujarati, in Gujarati script' });
    expect(replyLanguage('ਗੁਪਤਾ ਜੀ ਨੇ 200 ਰੁਪਏ ਦੇ ਦਿੱਤੇ', 'ta').script).toBe('guru');
    expect(replyLanguage('லட்சுமி அக்காவுக்கு 6 ஜார்', 'hi').script).toBe('taml');
    expect(replyLanguage('గుప్తా గారు 200 ఇచ్చారు', 'hi').script).toBe('telu');
    expect(replyLanguage('गुप्ता जींनी २०० रुपये दिले', 'mr').label).toContain('Marathi');
    expect(replyLanguage('250', 'ta').script).toBe('taml');
  });
  it('tells English from an Indian language typed in Latin letters', () => {
    expect(replyLanguage('who still owes me money?', 'hi').label).toBe('English');
    expect(replyLanguage('Mrs Verma wants 5 jars by Friday', 'hi').label).toBe('English');
    expect(replyLanguage("Today's work", 'en').label).toBe('English');
    for (const [text, lang] of [
      ['aam 400, tel 180, 40 jar bane, 4 ghante lage', 'hi'],
      ['mala 20 jar cha order aala, Joshi kaku, parva paryant', 'mr'],
      ['mala 20 jar cha order aala, Joshi kaku, parva paryant', 'hi'],
      ['Rekhaben ne kale 4 jar joiye chhe', 'gu'],
      ['Gupta ji ne 200 rupaye de ditte', 'pa'],
    ] as const) {
      const r = replyLanguage(text, lang);
      expect(r.script).toBe('latin');
      expect(r.label).toContain('Never English');
    }
    expect(replyLanguage('mala 20 jar cha order aala', 'mr').label).toContain('Marathi');
  });
  it('spots a reply in the wrong script', () => {
    expect(wrongScript('गुप्ता जी या वर्मा जी?', 'gujr')).toBe(true);
    expect(wrongScript('ગુપ્તા જી કે વર્મા જી?', 'gujr')).toBe(false);
    expect(wrongScript('आम का अचार નો ઓર્ડર લખી લીધો છે, કુલ ₹160 બાકી છે.', 'gujr')).toBe(false);
    expect(wrongScript('Order likh liya, baaki ₹200 hai.', 'latin')).toBe(false);
    expect(wrongScript('₹200', 'gujr')).toBe(false);
  });
});

describe('the turn', () => {
  const body = { text: 'इस महीने का हिसाब', via: 'typed', history: [], state: seedShop('sunita', TODAY), lang: 'hi', today: TODAY, now: '10:00' };

  it('validates the request', () => {
    expect(parseTurnRequest(body)).not.toBeNull();
    expect(parseTurnRequest({ ...body, text: '   ' })).toBeNull();
    expect(parseTurnRequest({ ...body, today: 'monday' })).toBeNull();
    expect(parseTurnRequest({ ...body, state: { profile: null } })).toBeNull();
    expect(parseTurnRequest(null)).toBeNull();
    expect(parseTurnRequest({ ...body, undoState: null })?.undoState).toBeUndefined();
  });

  it('puts the facts the model needs in the state block', () => {
    const block = JSON.parse(stateBlock(seedShop('sunita', TODAY), { today: TODAY, now: '10:00', lang: 'hi' }));
    expect(block.today).toBe('2026-11-30 (mon)');
    expect(block.items[0]).toMatchObject({ name: 'आम का अचार', unit: 'जार', price: 40, cost: 30 });
    expect(block.orders).toHaveLength(3);
    expect(block.month).toEqual({ came_in: 320, spent: 1200, still_owed_to_her: 400 });
    expect(block.can_undo).toBe(false);
  });

  it('answers through the rule parser in the order doing, card, say, chips, state', async () => {
    const req = parseTurnRequest(body);
    if (!req) throw new Error('bad fixture');
    const events: TurnEvent[] = [];
    const trace = await runTurn(req, (e) => events.push(e), { forceDemo: true });
    expect(trace.brain).toBe('demo');
    expect(events.map((e) => e.type)).toEqual(['doing', 'card', 'say', 'chips', 'state']);
    expect(events[1]).toMatchObject({ tool: 'show', card: { kind: 'ledger' } });
  });
});
