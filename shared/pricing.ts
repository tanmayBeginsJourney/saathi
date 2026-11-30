// Pure pricing maths. The model never calculates; it calls a tool that calls these.
import type { CostLine } from './types.js';

/** Round to 2 decimals so float noise cannot push a ceil up a step. */
export function r2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

export const DEFAULT_MARGIN = 30;
export const MIN_MARGIN = 10;
export const MAX_MARGIN = 60;
export const DEFAULT_HOURLY_RATE = 60;
export const DIFFICULTY = { simple: 1, medium: 1.25, heavy: 1.5 } as const;
export type Difficulty = keyof typeof DIFFICULTY;

export type CostPlus = {
  batchCost: number;
  unitCost: number;
  price: number;
  profitPerUnit: number;
  batchProfit: number;
  perHour: number;
  marginPct: number;
};

export function priceFromCost(unitCost: number, marginPct: number): number {
  return Math.ceil(r2((unitCost * (100 + marginPct)) / 100) / 5) * 5;
}

/** Profit figures for a unit cost and a selling price. */
export function profitAt(unitCost: number, price: number, units: number, hours: number) {
  const profitPerUnit = r2(price - unitCost);
  const batchProfit = r2(profitPerUnit * units);
  const perHour = hours > 0 ? r2(batchProfit / hours) : 0;
  return { profitPerUnit, batchProfit, perHour };
}

export function costPlus(input: {
  lines: Pick<CostLine, 'amount'>[];
  units: number;
  hours: number;
  marginPct?: number;
}): CostPlus {
  const marginPct = input.marginPct ?? DEFAULT_MARGIN;
  const batchCost = r2(input.lines.reduce((s, l) => s + l.amount, 0));
  const unitCost = input.units > 0 ? r2(batchCost / input.units) : 0;
  const price = priceFromCost(unitCost, marginPct);
  return { batchCost, unitCost, price, marginPct, ...profitAt(unitCost, price, input.units, input.hours) };
}

export function timeBased(input: {
  material: number;
  travel: number;
  hours: number;
  hourlyRate: number;
  difficulty: Difficulty;
}): number {
  const raw = input.material + input.travel + input.hours * input.hourlyRate * DIFFICULTY[input.difficulty];
  return Math.ceil(r2(raw) / 10) * 10;
}
