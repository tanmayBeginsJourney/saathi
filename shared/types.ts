// The contract between browser and server. Both sides import from here.

export type Lang = 'hi' | 'en' | 'mr' | 'gu' | 'pa' | 'ta' | 'te';
export const LANGS: Lang[] = ['hi', 'en', 'mr', 'gu', 'pa', 'ta', 'te'];

export type Profile = {
  name: string;
  town: string;
  work: string;
  kind: 'goods' | 'service';
  upi?: string;
  hourlyRate?: number;
};

export type CostLine = { label: string; amount: number; packing?: boolean };

export type Item = {
  id: string;
  name: string;
  unit: string;
  price: number;
  unitCost?: number;
  sheet?: { units: number; hours: number; marginPct: number; lines: CostLine[] };
};

export type Order = {
  id: number;
  customer: string;
  item: string;
  qty: number;
  due: string; // YYYY-MM-DD
  time?: string; // HH:MM, set for appointments
  hours?: number; // appointment length
  total: number;
  paid: number;
  status: 'open' | 'delivered' | 'cancelled';
  note?: string;
};

export type Entry = {
  id: string;
  date: string; // YYYY-MM-DD
  kind: 'in' | 'out';
  amount: number;
  note: string;
  orderId?: number;
};

export type State = {
  profile: Profile | null;
  items: Item[];
  orders: Order[];
  ledger: Entry[];
  nextOrderId: number;
};

export const EMPTY_STATE: State = { profile: null, items: [], orders: [], ledger: [], nextOrderId: 1 };

export type Insight =
  | { type: 'below_cost'; item: string; price: number; unitCost: number }
  | { type: 'low_hourly'; item: string; perHour: number }
  | { type: 'old_balance'; customer: string; amount: number; days: number }
  | { type: 'due_today_unpaid'; customer: string; amount: number };

export type Card =
  | { kind: 'price'; item: Item; profitPerUnit: number; batchProfit: number; perHour: number }
  | {
      kind: 'service_price';
      item: Item;
      material: number;
      travel: number;
      hours: number;
      hourlyRate: number;
      difficulty: 'simple' | 'medium' | 'heavy';
      assumedRate: boolean;
    }
  | { kind: 'order'; order: Order; balance: number }
  | { kind: 'payment'; customer: string; amount: number; balance: number }
  | {
      kind: 'today';
      date: string;
      due: Order[];
      upcoming: Order[];
      month: { in: number; out: number; pending: number };
    }
  | { kind: 'ledger'; month: string; in: number; out: number; saved: number; pending: number; entries: Entry[] }
  | { kind: 'catalog'; items: Item[] }
  | { kind: 'customers'; rows: { name: string; orders: number; paid: number; balance: number }[] }
  | {
      kind: 'poster';
      variant: 'product' | 'rate_card';
      title: string;
      lines: string[];
      lineEn?: string;
      price?: number;
      unit?: string;
      items?: Item[];
    }
  | { kind: 'message'; to: string; text: string }
  | { kind: 'links'; query: string; youtube: string; images: string };

export type CardOf<K extends Card['kind']> = Extract<Card, { kind: K }>;

// Tapping a chip sends `say ?? label` as her next message.
export type Chip = { label: string; say?: string };

export type TurnRequest = {
  text: string;
  via: 'voice' | 'chip' | 'typed';
  history: { role: 'user' | 'assistant'; text: string }[]; // last 12, text only
  state: State;
  undoState?: State; // state before the last turn that wrote
  photo?: Photo; // a picture she attached before speaking; the model sees it this turn
  lang: Lang;
  today: string; // browser-local YYYY-MM-DD
  now: string; // browser-local HH:MM
};

// A downscaled JPEG, base64 without the data: prefix. Longest side 1024 px.
export type Photo = { mime: 'image/jpeg' | 'image/png' | 'image/webp'; data: string };

// POST /api/poster-image: returns { mime, data } for the poster's photo area, or 204 when no image key is set.
export type PosterImageRequest = { item: string; work?: string; photo?: Photo };

// Names of the tools. `doing` events and `did` keys use these.
export type ToolName =
  | 'save_profile'
  | 'price_batch'
  | 'price_service'
  | 'set_price'
  | 'add_order'
  | 'record_payment'
  | 'update_order'
  | 'show'
  | 'make_poster'
  | 'draft_message'
  | 'find_tutorial'
  | 'ask'
  | 'undo'
  | 'calculate';

// POST /api/turn answers with application/x-ndjson, one TurnEvent per line.
export type TurnEvent =
  | { type: 'doing'; tool: ToolName }
  | { type: 'card'; card: Card; tool: ToolName } // UI label for what was done: strings `did.<tool>`
  | { type: 'say'; text: string }
  | { type: 'chips'; chips: Chip[] }
  | { type: 'state'; state: State; wrote: boolean }
  | { type: 'error'; code: 'model' | 'bad_request' };

// GET /api/health
// `ears`: the server can turn a recording into words, so the mic works in any browser.
export type Health = { ok: true; brain: 'claude' | 'demo'; ears?: boolean };
