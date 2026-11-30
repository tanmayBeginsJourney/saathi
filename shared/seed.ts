// Demo shops. Dates are relative to the day it loads. Names, items and units come in the
// app's language, so an English or Tamil screen never shows Hindi shop data; amounts are identical.
import type { Lang, State } from './types.js';
import { addDays, resolveDay } from './dates.js';

export function itemId(name: string): string {
  return name.trim().toLocaleLowerCase().replace(/\s+/g, '-');
}

type SunitaWords = {
  name: string;
  town: string;
  item: string;
  unit: string;
  lines: [mango: string, oil: string, spices: string, jars: string];
  customers: [meena: string, gupta: string, verma: string];
};
type RitaWords = {
  name: string;
  town: string;
  work: string;
  items: [threading: string, eyebrows: string, facial: string, bridal: string];
  customer: string;
};

// शर्मा आंटी / Sharma aunty is deliberately not a seeded customer: the demo script adds her order by voice.
const SUNITA: Record<Lang, SunitaWords> = {
  hi: { name: 'सुनीता', town: 'करनाल', item: 'आम का अचार', unit: 'जार', lines: ['आम', 'तेल', 'मसाला', 'जार'], customers: ['मीना', 'गुप्ता जी', 'वर्मा जी'] },
  en: { name: 'Sunita', town: 'Karnal', item: 'Mango pickle', unit: 'jar', lines: ['Mango', 'Oil', 'Spices', 'Jars'], customers: ['Meena', 'Gupta ji', 'Verma ji'] },
  mr: { name: 'सुनीता', town: 'करनाल', item: 'कैरीचं लोणचं', unit: 'जार', lines: ['कैरी', 'तेल', 'मसाला', 'जार'], customers: ['मीना', 'गुप्ता जी', 'वर्मा जी'] },
  gu: { name: 'સુનીતા', town: 'કરનાલ', item: 'કેરીનું અથાણું', unit: 'જાર', lines: ['કેરી', 'તેલ', 'મસાલો', 'જાર'], customers: ['મીના', 'ગુપ્તા જી', 'વર્મા જી'] },
  pa: { name: 'ਸੁਨੀਤਾ', town: 'ਕਰਨਾਲ', item: 'ਅੰਬ ਦਾ ਅਚਾਰ', unit: 'ਜਾਰ', lines: ['ਅੰਬ', 'ਤੇਲ', 'ਮਸਾਲਾ', 'ਜਾਰ'], customers: ['ਮੀਨਾ', 'ਗੁਪਤਾ ਜੀ', 'ਵਰਮਾ ਜੀ'] },
  ta: { name: 'சுனிதா', town: 'கர்னால்', item: 'மாங்காய் ஊறுகாய்', unit: 'ஜார்', lines: ['மாங்காய்', 'எண்ணெய்', 'மசாலா', 'ஜார்'], customers: ['மீனா', 'குப்தா ஜி', 'வர்மா ஜி'] },
  te: { name: 'సునీత', town: 'కర్నాల్', item: 'మామిడి ఊరగాయ', unit: 'జార్', lines: ['మామిడి', 'నూనె', 'మసాలా', 'జార్లు'], customers: ['మీనా', 'గుప్తా గారు', 'వర్మా గారు'] },
};

const RITA: Record<Lang, RitaWords> = {
  hi: { name: 'रीता', town: 'पानीपत', work: 'मेहंदी और पार्लर', items: ['थ्रेडिंग', 'आइब्रो', 'फेशियल', 'दुल्हन मेहंदी'], customer: 'कविता' },
  en: { name: 'Rita', town: 'Panipat', work: 'Mehndi and parlour', items: ['Threading', 'Eyebrows', 'Facial', 'Bridal mehndi'], customer: 'Kavita' },
  mr: { name: 'रीता', town: 'पानिपत', work: 'मेहंदी आणि पार्लर', items: ['थ्रेडिंग', 'आयब्रो', 'फेशियल', 'नवरीची मेहंदी'], customer: 'कविता' },
  gu: { name: 'રીતા', town: 'પાણીપત', work: 'મહેંદી અને પાર્લર', items: ['થ્રેડિંગ', 'આઇબ્રો', 'ફેશિયલ', 'દુલ્હન મહેંદી'], customer: 'કવિતા' },
  pa: { name: 'ਰੀਤਾ', town: 'ਪਾਣੀਪਤ', work: 'ਮਹਿੰਦੀ ਅਤੇ ਪਾਰਲਰ', items: ['ਥ੍ਰੈਡਿੰਗ', 'ਆਈਬ੍ਰੋ', 'ਫੇਸ਼ੀਅਲ', 'ਦੁਲਹਨ ਮਹਿੰਦੀ'], customer: 'ਕਵਿਤਾ' },
  ta: { name: 'ரீட்டா', town: 'பானிபட்', work: 'மெஹந்தி மற்றும் பார்லர்', items: ['த்ரெடிங்', 'புருவம்', 'ஃபேஷியல்', 'மணப்பெண் மெஹந்தி'], customer: 'கவிதா' },
  te: { name: 'రీటా', town: 'పానిపట్', work: 'మెహందీ మరియు పార్లర్', items: ['థ్రెడింగ్', 'ఐబ్రోస్', 'ఫేషియల్', 'పెళ్లికూతురు మెహందీ'], customer: 'కవిత' },
};

/** A filled demo shop. `lang` picks the script of its names, items and units; Hindi when omitted. */
export function seedShop(which: 'sunita' | 'rita', today: string, lang: Lang = 'hi'): State {
  if (which === 'rita') {
    const w = RITA[lang] ?? RITA.hi;
    const friday = resolveDay('fri', today) ?? addDays(today, 3);
    const rate = (name: string, price: number, hours?: number) => ({
      id: itemId(name),
      name,
      unit: '',
      price,
      ...(hours ? { sheet: { units: 1, hours, marginPct: 0, lines: [] } } : {}),
    });
    const [threading, eyebrows, facial, bridal] = w.items;
    return {
      profile: { name: w.name, town: w.town, work: w.work, kind: 'service', upi: 'rita@upi' },
      items: [rate(threading, 30), rate(eyebrows, 30), rate(facial, 300), rate(bridal, 2000, 4)],
      orders: [{ id: 1, customer: w.customer, item: facial, qty: 1, due: friday, time: '14:00', hours: 1, total: 300, paid: 0, status: 'open' }],
      ledger: [],
      nextOrderId: 2,
    };
  }

  const w = SUNITA[lang] ?? SUNITA.hi;
  const saturday = resolveDay('sat', today) ?? addDays(today, 5);
  // Three days ago, but never before the 1st, so this month's figures always include the batch.
  const threeAgo = addDays(today, -3);
  const batchDay = threeAgo.slice(0, 7) === today.slice(0, 7) ? threeAgo : `${today.slice(0, 7)}-01`;
  const name = w.item;
  const [meena, gupta, verma] = w.customers;
  const [mango, oil, spices, jars] = w.lines;
  return {
    profile: { name: w.name, town: w.town, work: name, kind: 'goods', upi: 'sunita@upi' },
    items: [
      {
        id: itemId(name),
        name,
        unit: w.unit,
        price: 40,
        unitCost: 30,
        sheet: {
          units: 40,
          hours: 4,
          marginPct: 30,
          lines: [
            { label: mango, amount: 400 },
            { label: oil, amount: 180 },
            { label: spices, amount: 150 },
            { label: jars, amount: 470, packing: true },
          ],
        },
      },
    ],
    orders: [
      { id: 1, customer: meena, item: name, qty: 3, due: today, total: 120, paid: 120, status: 'open' },
      { id: 2, customer: gupta, item: name, qty: 5, due: addDays(today, 1), total: 200, paid: 0, status: 'open' },
      { id: 3, customer: verma, item: name, qty: 10, due: saturday, total: 400, paid: 200, status: 'open' },
    ],
    ledger: [
      { id: `out:${itemId(name)}:${batchDay}`, date: batchDay, kind: 'out', amount: 1200, note: `${name} · 40 ${w.unit}` },
      { id: 'e2', date: today, kind: 'in', amount: 120, note: `${meena} · ${name}`, orderId: 1 },
      { id: 'e3', date: today, kind: 'in', amount: 200, note: `${verma} · ${name}`, orderId: 3 },
    ],
    nextOrderId: 4,
  };
}
