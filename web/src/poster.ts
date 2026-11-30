// The WhatsApp poster, drawn on a 1080 x 1350 canvas to the brand's poster rules:
// flat off-white ground, her photo in a rounded frame (a glow texture when she has none),
// the item name in display size, the price in the sunrise gradient, her name and area in muted text,
// a black-on-white UPI QR, and the small mono mark bottom right.
import QRCode from 'qrcode';
import type { CardOf, Item, Lang, Profile } from '../../shared/types.js';
import { UI } from '../../shared/strings.js';

const W = 1080;
const H = 1350;
const PAD = 72;
const RADIUS = 44;

const BG = '#FAF9F6';
const TEXT = '#191919';
const MUTED = '#666666';
const LINE = '#E6E4DF';
const GRAD: [number, string][] = [
  [0, '#C9501A'],
  [0.4, '#C63F2A'],
  [0.65, '#C23A32'],
  [1, '#A8347F'],
];
const TEXTURE = '/texture-glow-landscape.jpg';

const SCRIPT: Record<Lang, string> = {
  hi: 'Noto Sans Devanagari',
  mr: 'Noto Sans Devanagari',
  en: 'Space Grotesk',
  gu: 'Noto Sans Gujarati',
  pa: 'Noto Sans Gurmukhi',
  ta: 'Noto Sans Tamil',
  te: 'Noto Sans Telugu',
};
const stack = (lang: Lang) =>
  `'Space Grotesk', '${SCRIPT[lang]}', 'Noto Sans Devanagari', 'Nirmala UI', system-ui, sans-serif`;

type Ctx = CanvasRenderingContext2D;

const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const font = (lang: Lang, size: number, weight: 400 | 500) => `${weight} ${size}px ${stack(lang)}`;

export function upiUrl(profile: Profile): string | null {
  if (!profile.upi) return null;
  return `upi://pay?pa=${encodeURIComponent(profile.upi)}&pn=${encodeURIComponent(profile.name)}&cu=INR`;
}

/** The UPI QR as an image address, black on white. Null when she has no UPI ID. */
export async function qrDataUrl(profile: Profile): Promise<string | null> {
  const url = upiUrl(profile);
  if (!url) return null;
  try {
    return await QRCode.toDataURL(url, {
      errorCorrectionLevel: 'M',
      margin: 1,
      scale: 8,
      color: { dark: '#191919', light: '#FFFFFF' },
    });
  } catch {
    return null;
  }
}

async function loadFonts(lang: Lang, sample: string): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const text = `${sample} ₹0123456789 UPI`;
  const wants: Promise<unknown>[] = [];
  for (const fam of new Set(['Space Grotesk', SCRIPT[lang], 'Noto Sans Devanagari'])) {
    for (const weight of [400, 500]) wants.push(document.fonts.load(`${weight} 48px '${fam}'`, text).catch(() => undefined));
  }
  // Offline or blocked fonts must not hold the poster back: draw with the fallback after 3 s.
  await Promise.race([Promise.all(wants), new Promise((r) => setTimeout(r, 3000))]);
}

function wrap(ctx: Ctx, text: string, maxW: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(next).width > maxW) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines);
    let last = kept[maxLines - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1);
    kept[maxLines - 1] = `${last}…`;
    return kept;
  }
  return lines;
}

/** Largest size from `max` down to `min` at which `text` fits in `maxLines` lines of `maxW`. */
function fit(ctx: Ctx, lang: Lang, text: string, weight: 400 | 500, maxW: number, max: number, min: number, maxLines = 1) {
  let size = max;
  for (; size > min; size -= 4) {
    ctx.font = font(lang, size, weight);
    const lines = wrap(ctx, text, maxW, 99);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxW)) break;
  }
  size = Math.max(size, min);
  ctx.font = font(lang, size, weight);
  return { size, lines: wrap(ctx, text, maxW, maxLines) };
}

function roundRect(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image failed'));
    img.src = src;
  });
}

/** Her photo, or the glow texture, cover-cropped into a rounded frame. */
async function drawFrame(ctx: Ctx, x: number, y: number, w: number, h: number, photo?: Blob | null) {
  let source: CanvasImageSource | null = null;
  let sw = 0;
  let sh = 0;
  if (photo) {
    try {
      const bmp = await createImageBitmap(photo);
      source = bmp;
      sw = bmp.width;
      sh = bmp.height;
    } catch {
      /* unreadable file: fall through to the texture */
    }
  }
  if (!source) {
    try {
      const img = await loadImage(TEXTURE);
      source = img;
      sw = img.naturalWidth;
      sh = img.naturalHeight;
    } catch {
      /* no texture either: a flat panel */
    }
  }
  ctx.save();
  roundRect(ctx, x, y, w, h, RADIUS);
  ctx.clip();
  if (source && sw && sh) {
    const scale = Math.max(w / sw, h / sh);
    ctx.drawImage(source, x + (w - sw * scale) / 2, y + (h - sh * scale) / 2, sw * scale, sh * scale);
  } else {
    ctx.fillStyle = '#F0EEE8';
    ctx.fillRect(x, y, w, h);
  }
  ctx.restore();
}

/** Text filled with the sunrise gradient, running top-left to bottom-right across the words. */
function gradText(ctx: Ctx, text: string, x: number, baseline: number, size: number) {
  const w = ctx.measureText(text).width;
  const g = ctx.createLinearGradient(x, baseline - size, x + w, baseline);
  for (const [at, colour] of GRAD) g.addColorStop(at, colour);
  ctx.fillStyle = g;
  ctx.fillText(text, x, baseline);
  return w;
}

/** The mono mark: two hands gripping to form the S. */
function drawMark(ctx: Ctx, x: number, y: number, size: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 72, size / 72);
  ctx.translate(-14, -14);
  ctx.lineWidth = 10.5;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = TEXT;
  ctx.stroke(new Path2D('M 76 25 L 37 25 A 12 12 0 0 0 28.51 45.49 L 42.01 58.99'));
  ctx.stroke(new Path2D('M 24 75 L 63 75 A 12 12 0 0 0 71.49 54.51 L 57.99 41.01'));
  ctx.restore();
}

const QR = 210;
const MARK = 52;
const BOTTOM = H - PAD;

/** QR tile with its caption, top-left at (x, y). Draws nothing when she has no UPI ID. */
function drawQr(ctx: Ctx, lang: Lang, profile: Profile, x: number, y: number): boolean {
  const url = upiUrl(profile);
  if (!url) return false;
  try {
    const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const quiet = 14;
    const cell = (QR - quiet * 2) / count;
    ctx.fillStyle = '#FFFFFF';
    roundRect(ctx, x, y, QR, QR, 20);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = TEXT;
    ctx.stroke();
    ctx.fillStyle = TEXT;
    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.modules.get(r, c)) ctx.fillRect(x + quiet + c * cell, y + quiet + r * cell, cell + 0.4, cell + 0.4);
      }
    }
    ctx.fillStyle = MUTED;
    ctx.textAlign = 'center';
    ctx.font = font(lang, 26, 400);
    wrap(ctx, UI[lang].scanPay, QR + 40, 2).forEach((l, i) => ctx.fillText(l, x + QR / 2, y + QR + 38 + i * 34));
    ctx.textAlign = 'left';
    return true;
  } catch {
    return false; // a poster without a QR is still a poster
  }
}

/** Her name and area bottom left, the mono mark bottom right. */
function drawSignature(ctx: Ctx, lang: Lang, profile: Profile, extra = '') {
  const who = [profile.name, profile.town, extra].filter(Boolean).join(' · ');
  ctx.textAlign = 'left';
  ctx.fillStyle = MUTED;
  const line = fit(ctx, lang, who, 400, W - PAD * 2 - MARK - 40, 38, 28);
  ctx.fillText(line.lines[0] ?? '', PAD, BOTTOM - 8);
  drawMark(ctx, W - PAD - MARK, BOTTOM - MARK, MARK);
}

async function drawProduct(ctx: Ctx, card: CardOf<'poster'>, profile: Profile, lang: Lang, photo?: Blob | null) {
  const hasQr = !!profile.upi;
  const textW = hasQr ? W - PAD * 2 - QR - 48 : W - PAD * 2;

  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const title = fit(ctx, lang, card.title, 500, W - PAD * 2, 112, 72, 2);
  const titleStep = title.size * 1.08;

  ctx.font = font(lang, 38, 400);
  const body: string[] = [];
  for (const l of card.lines.slice(0, 2)) body.push(...wrap(ctx, l, textW, 1));
  const hasPrice = typeof card.price === 'number';

  // Everything under the photo is measured first, so the frame takes what is left.
  const under =
    44 + title.lines.length * titleStep + body.length * 52 + (card.lineEn ? 48 : 0) + (hasPrice ? 150 : 0) + 110;
  const frameH = Math.max(380, BOTTOM - under - PAD);
  await drawFrame(ctx, PAD, PAD, W - PAD * 2, frameH, photo);

  let y = PAD + frameH + 44 + title.size * 0.86;
  ctx.fillStyle = TEXT;
  ctx.font = font(lang, title.size, 500);
  for (const l of title.lines) {
    ctx.fillText(l, PAD - 2, y);
    y += titleStep;
  }
  y -= titleStep - 14;
  const qrTop = y + 30;

  ctx.fillStyle = MUTED;
  ctx.font = font(lang, 38, 400);
  for (const l of body) {
    y += 52;
    ctx.fillText(l, PAD, y);
  }
  if (card.lineEn) {
    y += 48;
    const en = fit(ctx, 'en', card.lineEn, 400, textW, 34, 26);
    ctx.fillText(en.lines[0] ?? '', PAD, y);
  }
  if (hasPrice) {
    y += 142;
    ctx.font = font(lang, 136, 500);
    const w = gradText(ctx, rupees(card.price as number), PAD - 4, y, 136);
    if (card.unit) {
      ctx.fillStyle = MUTED;
      ctx.font = font(lang, 40, 400);
      ctx.fillText(` / ${card.unit}`, PAD + w, y);
    }
  }

  if (hasQr) drawQr(ctx, lang, profile, W - PAD - QR, Math.min(qrTop, BOTTOM - MARK - 28 - 72 - QR));
  drawSignature(ctx, lang, profile);
}

async function drawRateCard(ctx: Ctx, card: CardOf<'poster'>, profile: Profile, lang: Lang) {
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';

  // Her name is the header, in display size.
  ctx.fillStyle = TEXT;
  const name = fit(ctx, lang, profile.name || card.title, 500, W - PAD * 2, 124, 76);
  ctx.fillText(name.lines[0] ?? '', PAD - 2, PAD + name.size * 0.9);
  let y = PAD + name.size * 0.9 + 62;
  ctx.fillStyle = MUTED;
  const sub = fit(ctx, lang, [profile.town, card.title || profile.work].filter(Boolean).join(' · '), 400, W - PAD * 2, 40, 28);
  ctx.fillText(sub.lines[0] ?? '', PAD, y);
  y += 44;
  ctx.fillStyle = LINE;
  ctx.fillRect(PAD, y, W - PAD * 2, 2);

  const hasQr = !!profile.upi;
  const items: Item[] = (card.items ?? []).slice(0, 9);
  const listTop = y + 28;
  const listBottom = BOTTOM - MARK - 40 - (hasQr ? QR + 84 : 0) - (card.lines.length ? 60 : 0);
  const rowH = Math.min(104, (listBottom - listTop) / Math.max(items.length, 1));
  const size = Math.max(30, Math.min(48, rowH * 0.5));
  items.forEach((it, i) => {
    const base = listTop + rowH * i + rowH * 0.66;
    ctx.textAlign = 'right';
    ctx.font = font(lang, size, 500);
    const price = rupees(it.price);
    const priceW = ctx.measureText(price).width;
    // The gradient is kept for one phrase: the first price on the card.
    if (i === 0) gradText(ctx, price, W - PAD - priceW, base, size);
    else {
      ctx.fillStyle = TEXT;
      ctx.fillText(price, W - PAD, base);
    }
    ctx.textAlign = 'left';
    ctx.fillStyle = TEXT;
    const label = it.unit ? `${it.name} · ${it.unit}` : it.name;
    const nm = fit(ctx, lang, label, 400, W - PAD * 2 - priceW - 48, size, 26);
    ctx.fillText(nm.lines[0] ?? '', PAD, base);
  });

  if (card.lines.length) {
    ctx.textAlign = 'left';
    ctx.fillStyle = MUTED;
    const note = fit(ctx, lang, card.lines[0], 400, W - PAD * 2, 36, 26);
    ctx.fillText(note.lines[0] ?? '', PAD, listBottom + 44);
  }

  if (hasQr) drawQr(ctx, lang, profile, W - PAD - QR, BOTTOM - MARK - 28 - 72 - QR);
  drawSignature(ctx, lang, profile, card.lineEn ?? '');
}

/** Draws the 1080x1350 poster and resolves with a PNG blob. */
export async function drawPoster(card: CardOf<'poster'>, profile: Profile, lang: Lang, photo?: Blob | null): Promise<Blob> {
  const sample = [card.title, ...card.lines, card.lineEn ?? '', card.unit ?? '', profile.name, profile.town, profile.work,
    UI[lang].scanPay, ...(card.items ?? []).flatMap((i) => [i.name, i.unit])].join(' ');
  await loadFonts(lang, sample);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  if (card.variant === 'rate_card') await drawRateCard(ctx, card, profile, lang);
  else await drawProduct(ctx, card, profile, lang, photo);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('poster export failed'))), 'image/png');
  });
}
