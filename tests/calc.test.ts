import { describe, expect, it } from 'vitest';
import { evaluate, runTool } from '../server/tools.js';
import { EMPTY_STATE } from '../shared/types.js';

describe('calculate', () => {
  it('does sums with brackets, percent and symbols', () => {
    expect(evaluate('(80 + 200) / 10')).toBe(28);
    expect(evaluate('45 × 25 - 1,200')).toBe(-75);
    expect(evaluate('450 - 450 * 10%')).toBe(405);
    expect(evaluate('₹1,200 / 40')).toBe(30);
  });
  it('refuses anything that is not arithmetic', () => {
    expect(evaluate('process.exit()')).toBeNull();
    expect(evaluate('2 +')).toBeNull();
    expect(evaluate('')).toBeNull();
  });
});

describe('price_batch with a profit target', () => {
  it('sets the price that earns the target, without hours', () => {
    const ctx = { today: '2026-11-30', now: '10:00', lang: 'en' as const };
    const out = runTool('price_batch', EMPTY_STATE, { item: 'pickle', unit: 'jar', units: 10, lines: [{ label: 'total', amount: 80 }], target_profit: 200 }, ctx as never);
    const r = out.result as Record<string, unknown>;
    expect(r.price).toBe(28);
    expect(r.batch_saving).toBe(200);
    expect(r.target_met).toBe(true);
    expect('per_hour' in r).toBe(false);
  });
});
