// Demo shops. Dates are relative to the day it loads.
import type { State } from './types.js';
import { addDays, resolveDay } from './dates.js';

export function itemId(name: string): string {
  return name.trim().toLocaleLowerCase().replace(/\s+/g, '-');
}

export function seedShop(which: 'sunita' | 'rita', today: string): State {
  if (which === 'rita') {
    const friday = resolveDay('fri', today) ?? addDays(today, 3);
    const rate = (name: string, price: number, hours?: number) => ({
      id: itemId(name),
      name,
      unit: '',
      price,
      ...(hours ? { sheet: { units: 1, hours, marginPct: 0, lines: [] } } : {}),
    });
    return {
      profile: { name: 'रीता', town: 'पानीपत', work: 'मेहंदी और पार्लर', kind: 'service', upi: 'rita@upi' },
      items: [rate('थ्रेडिंग', 30), rate('आइब्रो', 30), rate('फेशियल', 300), rate('दुल्हन मेहंदी', 2000, 4)],
      orders: [
        { id: 1, customer: 'कविता', item: 'फेशियल', qty: 1, due: friday, time: '14:00', hours: 1, total: 300, paid: 0, status: 'open' },
      ],
      ledger: [],
      nextOrderId: 2,
    };
  }

  const saturday = resolveDay('sat', today) ?? addDays(today, 5);
  // Three days ago, but never before the 1st, so this month's figures always include the batch.
  const threeAgo = addDays(today, -3);
  const batchDay = threeAgo.slice(0, 7) === today.slice(0, 7) ? threeAgo : `${today.slice(0, 7)}-01`;
  const name = 'आम का अचार';
  return {
    profile: { name: 'सुनीता', town: 'करनाल', work: name, kind: 'goods', upi: 'sunita@upi' },
    items: [
      {
        id: itemId(name),
        name,
        unit: 'जार',
        price: 40,
        unitCost: 30,
        sheet: {
          units: 40,
          hours: 4,
          marginPct: 30,
          lines: [
            { label: 'आम', amount: 400 },
            { label: 'तेल', amount: 180 },
            { label: 'मसाला', amount: 150 },
            { label: 'जार', amount: 470, packing: true },
          ],
        },
      },
    ],
    orders: [
      { id: 1, customer: 'मीना', item: name, qty: 3, due: today, total: 120, paid: 120, status: 'open' },
      { id: 2, customer: 'गुप्ता जी', item: name, qty: 5, due: addDays(today, 1), total: 200, paid: 0, status: 'open' },
      // Not शर्मा आंटी: the demo script adds her order by voice, and two open orders would muddle the balance.
      { id: 3, customer: 'वर्मा जी', item: name, qty: 10, due: saturday, total: 400, paid: 200, status: 'open' },
    ],
    ledger: [
      { id: `out:${itemId(name)}:${batchDay}`, date: batchDay, kind: 'out', amount: 1200, note: `${name} · 40 जार` },
      { id: 'e2', date: today, kind: 'in', amount: 120, note: `मीना · ${name}`, orderId: 1 },
      { id: 'e3', date: today, kind: 'in', amount: 200, note: `वर्मा जी · ${name}`, orderId: 3 },
    ],
    nextOrderId: 4,
  };
}
