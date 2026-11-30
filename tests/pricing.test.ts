import { describe, expect, it } from 'vitest';
import { costPlus, timeBased } from '../shared/pricing.js';

const lines = (oil = 180) => [{ amount: 400 }, { amount: oil }, { amount: 150 }, { amount: 470 }];

describe('costPlus', () => {
  it('prices the demo batch', () => {
    const c = costPlus({ lines: lines(), units: 40, hours: 4 });
    expect(c).toMatchObject({ unitCost: 30, price: 40, profitPerUnit: 10, batchProfit: 400, perHour: 100 });
  });
  it('keeps the price at 40 when oil costs 200', () => {
    const c = costPlus({ lines: lines(200), units: 40, hours: 4 });
    expect(c.unitCost).toBe(30.5);
    expect(c.price).toBe(40);
  });
  it('moves to 45 at margin 40', () => {
    expect(costPlus({ lines: lines(), units: 40, hours: 4, marginPct: 40 }).price).toBe(45);
  });
  it('is not pushed up a step by float noise', () => {
    // 10 x 1.1 is 11.000000000000002 in floats; the price must stay 15, and 100 x 1.1 must stay 110.
    expect(costPlus({ lines: [{ amount: 100 }], units: 10, hours: 1, marginPct: 10 }).price).toBe(15);
    expect(costPlus({ lines: [{ amount: 1000 }], units: 10, hours: 1, marginPct: 10 }).price).toBe(110);
  });
});

describe('timeBased', () => {
  it('prices heavy bridal work at her rate', () => {
    expect(timeBased({ material: 150, travel: 50, hours: 4, hourlyRate: 150, difficulty: 'heavy' })).toBe(1100);
  });
  it('prices the same job at the assumed rate of 60', () => {
    expect(timeBased({ material: 150, travel: 50, hours: 4, hourlyRate: 60, difficulty: 'heavy' })).toBe(560);
  });
});
