// STUB: the server agent replaces the bodies. Keep these exported signatures.
import type { CardOf, Insight, Order, State } from './types.js';

export function balanceOf(order: Order): number { throw new Error('stub'); }
/** `days` = how far ahead `upcoming` looks (default 7). */
export function todayCard(state: State, today: string, days?: number): CardOf<'today'> { throw new Error('stub'); }
export function ledgerCard(state: State, today: string): CardOf<'ledger'> { throw new Error('stub'); }
export function customersCard(state: State): CardOf<'customers'> { throw new Error('stub'); }
export function catalogCard(state: State): CardOf<'catalog'> { throw new Error('stub'); }
export function insights(state: State, today: string): Insight[] { throw new Error('stub'); }
