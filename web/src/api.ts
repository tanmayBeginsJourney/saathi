import type { Health, TurnEvent, TurnRequest } from '../../shared/types.js';

/** Null when the server cannot be reached. */
export async function getHealth(): Promise<Health | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3000);
  try {
    const res = await fetch('/api/health', { signal: ctrl.signal, cache: 'no-store' });
    if (!res.ok) return null;
    const body = (await res.json()) as Health;
    return body && body.ok ? body : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

const IDLE_MS = 45000;

/** Streams one turn. Calls `onEvent` for each line as it arrives; rejects when the server cannot be reached or goes quiet. */
export async function postTurn(req: TurnRequest, onEvent: (event: TurnEvent) => void): Promise<void> {
  const ctrl = new AbortController();
  let timer = setTimeout(() => ctrl.abort(), IDLE_MS);
  const alive = () => {
    clearTimeout(timer);
    timer = setTimeout(() => ctrl.abort(), IDLE_MS);
  };
  const feed = (line: string) => {
    const text = line.trim();
    if (!text) return;
    let event: TurnEvent;
    try {
      event = JSON.parse(text) as TurnEvent;
    } catch {
      return;
    }
    if (event && typeof event.type === 'string') onEvent(event);
  };
  try {
    const res = await fetch('/api/turn', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(req),
      signal: ctrl.signal,
    });
    if (!res.ok || !res.body) throw new Error(`turn ${res.status}`);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      alive();
      buffer += decoder.decode(value, { stream: true });
      let cut: number;
      while ((cut = buffer.indexOf('\n')) >= 0) {
        feed(buffer.slice(0, cut));
        buffer = buffer.slice(cut + 1);
      }
    }
    feed(buffer + decoder.decode());
  } finally {
    clearTimeout(timer);
  }
}
