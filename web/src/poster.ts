// The WhatsApp poster, drawn on a 1080 x 1350 canvas in Saathi's identity:
// rani photo block with the kolam, sari border, marigold price sticker, jamun footer.
import QRCode from 'qrcode';
import type { CardOf, Item, Lang, Profile } from '../../shared/types.js';
import { kolamDots, kolamPath } from './kolam.js';

const W = 1080;
const H = 1350;
const PAD = 72;

const JAMUN = '#2B1140';
const JAMUN_SOFT = '#62486E';
const RANI = '#C2125A';
const RANI_DEEP = '#8E0B41';
const GENDA = '#F6A609';
const GROUND = '#F5E4C3';
const SLIP = '#FFFBF2';

const FAMILY: Record<Lang, string> = {
  hi: 'Anek Devanagari', mr: 'Anek Devanagari', en: 'Anek Latin',
  gu: 'Anek Gujarati', pa: 'Anek Gurmukhi', ta: 'Anek Tamil', te: 'Anek Telugu',
};
const FALLBACK = `'Nirmala UI', 'Noto Sans', system-ui, sans-serif`;

type Ctx = CanvasRenderingContext2D;
type Face = { weight: number; narrow?: boolean; latin?: boolean };

const rupees = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;

function fontOf(lang: Lang, size: number, face: Face): string {
  const own = FAMILY[lang];
  const stack = face.latin || own === 'Anek Latin'
    ? `'Anek Latin', 'Anek Devanagari', ${FALLBACK}`
    : `'${own}', 'Anek Devanagari', 'Anek Latin', ${FALLBACK}`;
  return `${face.weight} ${face.narrow ? 'condensed ' : ''}${size}px ${stack}`;
}

async function loadFonts(lang: Lang, sample: string): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const fams = Array.from(new Set([FAMILY[lang], 'Anek Devanagari', 'Anek Latin']));
  const text = `${sample} ₹0123456789 UPI`;
  const wants: Promise<unknown>[] = [];
  for (const fam of fams) {
    for (const spec of ['800 condensed 96px', '700 48px', '600 48px', '500 48px']) {
      wants.push(document.fonts.load(`${spec} '${fam}'`, text).catch(() => undefined));
    }
  }
  // Offline or blocked fonts must not hold the poster back: draw with the fallback after 3 s.
  await Promise.race([Promise.all(wants), new Promise((r) => setTimeout(r, 3000))]);
  await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1000))]);
}

function wrap(ctx: Ctx, text: string, maxW: number, maxLines: number): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(next).width > maxW) { lines.push(cur); cur = w; } else cur = next;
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
function fit(ctx: Ctx, lang: Lang, text: string, face: Face, maxW: number, max: number, min: number, maxLines = 1) {
  let size = max;
  let lines: string[] = [text];
  for (; size >= min; size -= 4) {
    ctx.font = fontOf(lang, size, face);
    lines = wrap(ctx, text, maxW, 99);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxW)) break;
  }
  size = Math.max(size, min);
  ctx.font = fontOf(lang, size, face);
  return { size, lines: wrap(ctx, text, maxW, maxLines) };
}

function drawKolam(ctx: Ctx, cx: number, cy: number, size: number, line: string, dot: string, lineWidth = 4.2) {
  const s = size / 100;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = line;
  ctx.stroke(new Path2D(kolamPath()));
  ctx.fillStyle = dot;
  for (const [x, y] of kolamDots()) { ctx.beginPath(); ctx.arc(x, y, 3.5, 0, Math.PI * 2); ctx.fill(); }
  ctx.restore();
}

/** The sari border: marigold band, rani temple points, a dot in each. Same motif as the app's top bar. */
function drawBorder(ctx: Ctx, y: number, h: number) {
  const u = h * (20 / 14);
  const n = Math.ceil(W / u / 2) * 2 + 1;
  const x0 = W / 2 - (n * u) / 2;
  ctx.fillStyle = GENDA;
  ctx.fillRect(0, y, W, h);
  for (let i = 0; i < n; i++) {
    const x = x0 + i * u;
    ctx.fillStyle = RANI;
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + u, y); ctx.lineTo(x + u, y + h * 0.25);
    ctx.lineTo(x + u / 2, y + h * 0.9); ctx.lineTo(x, y + h * 0.25);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = GENDA;
    ctx.beginPath(); ctx.arc(x + u / 2, y + h * 0.36, h * 0.11, 0, Math.PI * 2); ctx.fill();
  }
}

/** The kirana price sticker: a marigold burst with a ring of dots. */
function drawSticker(ctx: Ctx, lang: Lang, cx: number, cy: number, r: number, price: string, unit?: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate((-8 * Math.PI) / 180);
  const n = 18;
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = (Math.PI * i) / n - Math.PI / 2;
    const rr = i % 2 ? r * 0.87 : r;
    ctx[i ? 'lineTo' : 'moveTo'](rr * Math.cos(a), rr * Math.sin(a));
  }
  ctx.closePath();
  ctx.fillStyle = GENDA;
  ctx.fill();
  ctx.setLineDash([0.1, 17]);
  ctx.lineCap = 'round';
  ctx.lineWidth = 7;
  ctx.strokeStyle = RANI;
  ctx.beginPath(); ctx.arc(0, 0, r * 0.76, 0, Math.PI * 2); ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = JAMUN;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const p = fit(ctx, lang, price, { weight: 800, narrow: true }, r * 1.22, r * 0.86, 60);
  const hasUnit = !!unit;
  ctx.fillText(price, 0, hasUnit ? p.size * 0.2 : p.size * 0.34);
  if (unit) {
    const u = fit(ctx, lang, unit, { weight: 700 }, r * 1.0, r * 0.25, 26);
    ctx.fillText(u.lines[0], 0, p.size * 0.2 + u.size * 1.25);
  }
  ctx.restore();
}

async function drawFooter(ctx: Ctx, lang: Lang, profile: Profile, headline: string, sub: string) {
  const top = 1164;
  drawBorder(ctx, top - 34, 34);
  ctx.fillStyle = JAMUN;
  ctx.fillRect(0, top, W, H - top);

  let right = W - PAD;
  if (profile.upi) {
    const tile = 150;
    const x = W - PAD - tile + 14;
    const y = top + (H - top - tile) / 2;
    try {
      const url = `upi://pay?pa=${encodeURIComponent(profile.upi)}&pn=${encodeURIComponent(profile.name)}&cu=INR`;
      const qr = QRCode.create(url, { errorCorrectionLevel: 'M' });
      const count = qr.modules.size;
      const quiet = 10;
      const cell = (tile - quiet * 2) / count;
      ctx.fillStyle = SLIP;
      ctx.fillRect(x, y, tile, tile);
      ctx.fillStyle = JAMUN;
      for (let r = 0; r < count; r++) {
        for (let c = 0; c < count; c++) {
          if (qr.modules.get(r, c)) ctx.fillRect(x + quiet + c * cell, y + quiet + r * cell, cell + 0.4, cell + 0.4);
        }
      }
      right = x - 28;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = GENDA;
      ctx.font = fontOf(lang, 44, { weight: 800, narrow: true, latin: true });
      ctx.fillText('UPI', right, y + 52);
      ctx.fillStyle = SLIP;
      const id = fit(ctx, lang, profile.upi, { weight: 500, latin: true }, 330, 28, 20);
      ctx.fillText(id.lines[0], right, y + 96);
      right -= Math.max(ctx.measureText(id.lines[0]).width, 80) + 36;
    } catch { /* a poster without a QR is still a poster */ }
  }

  const maxW = right - PAD;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = GENDA;
  const name = fit(ctx, lang, headline, { weight: 800, narrow: true }, maxW, 72, 44);
  ctx.fillText(name.lines[0], PAD, top + 92);
  if (sub) {
    ctx.fillStyle = SLIP;
    const s = fit(ctx, lang, sub, { weight: 500 }, maxW, 38, 26);
    ctx.fillText(s.lines[0], PAD, top + 146);
  }
}

async function drawProduct(ctx: Ctx, card: CardOf<'poster'>, profile: Profile, lang: Lang, photo?: Blob | null) {
  const photoH = 720;

  // Photo, or a designed block until she adds one.
  let drawn = false;
  if (photo) {
    try {
      const bmp = await createImageBitmap(photo);
      const scale = Math.max(W / bmp.width, photoH / bmp.height);
      const w = bmp.width * scale;
      const h = bmp.height * scale;
      ctx.save();
      ctx.beginPath(); ctx.rect(0, 0, W, photoH); ctx.clip();
      ctx.drawImage(bmp, (W - w) / 2, (photoH - h) / 2, w, h);
      ctx.restore();
      bmp.close?.();
      drawn = true;
    } catch { /* unreadable file: fall through to the block */ }
  }
  if (!drawn) {
    ctx.fillStyle = RANI;
    ctx.fillRect(0, 0, W, photoH);
    ctx.fillStyle = RANI_DEEP;      // the dot grid a kolam is drawn on
    for (let y = 60; y < photoH; y += 60) for (let x = 60; x < W; x += 60) { ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = GENDA;
    ctx.beginPath(); ctx.arc(W / 2, photoH / 2 - 10, 270, 0, Math.PI * 2); ctx.fill();
    drawKolam(ctx, W / 2, photoH / 2 - 10, 440, RANI, JAMUN, 4.4);
  }

  drawBorder(ctx, photoH, 40);

  const hasPrice = typeof card.price === 'number';
  const stickerR = 168;
  const stickerX = W - PAD - stickerR + 16;
  const stickerY = photoH + 40;
  const textTop = photoH + 40;

  // Title beside the sticker, then the lines across the full width.
  ctx.fillStyle = JAMUN;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const titleW = hasPrice ? stickerX - stickerR - PAD - 16 : W - PAD * 2;
  const title = fit(ctx, lang, card.title, { weight: 800, narrow: true }, titleW, 124, 68, 2);
  let y = textTop + (title.lines.length > 1 ? 96 : 132);
  for (const l of title.lines) { ctx.fillText(l, PAD, y); y += title.size * 1.12; }
  y = Math.max(y - title.size * 1.12 + 78, hasPrice ? stickerY + stickerR + 34 : 0);

  ctx.font = fontOf(lang, 44, { weight: 500 });
  const lineW = W - PAD * 2;
  const body: string[] = [];
  for (const l of card.lines.slice(0, 2)) body.push(...wrap(ctx, l, lineW, 2));
  const room = Math.max(1, Math.floor((1164 - 34 - 20 - (card.lineEn ? 56 : 0) - y + 44) / 62));
  for (const l of body.slice(0, Math.min(3, room))) { ctx.fillText(l, PAD, y); y += 62; }
  if (card.lineEn) {
    ctx.fillStyle = JAMUN_SOFT;
    const en = fit(ctx, 'en', card.lineEn, { weight: 500, latin: true }, lineW, 36, 26);
    ctx.fillText(en.lines[0], PAD, Math.min(y - 4, 1164 - 34 - 26));
  }

  if (hasPrice) drawSticker(ctx, lang, stickerX, stickerY, stickerR, rupees(card.price as number), card.unit);

  await drawFooter(ctx, lang, profile, profile.name, profile.town);
}

async function drawRateCard(ctx: Ctx, card: CardOf<'poster'>, profile: Profile, lang: Lang) {
  const headH = 330;
  ctx.fillStyle = JAMUN;
  ctx.fillRect(0, 0, W, headH);
  ctx.fillStyle = 'rgba(255, 251, 242, 0.1)';
  for (let y = 30; y < headH; y += 60) for (let x = 30; x < W; x += 60) { ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill(); }

  // Her name is the header; the kolam sits on a marigold disc beside it.
  const disc = 104;
  ctx.fillStyle = GENDA;
  ctx.beginPath(); ctx.arc(W - PAD - disc, headH / 2, disc, 0, Math.PI * 2); ctx.fill();
  drawKolam(ctx, W - PAD - disc, headH / 2, 170, RANI, JAMUN, 4.8);

  const headW = W - PAD * 2 - disc * 2 - 40;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = GENDA;
  const name = fit(ctx, lang, profile.name, { weight: 800, narrow: true }, headW, 132, 72);
  ctx.fillText(name.lines[0], PAD, 176);
  ctx.fillStyle = SLIP;
  const sub = fit(ctx, lang, card.title || profile.work, { weight: 600 }, headW, 48, 32);
  ctx.fillText(sub.lines[0], PAD, 250);

  drawBorder(ctx, headH, 40);

  // The list, with dotted leaders between name and price.
  const items: Item[] = (card.items ?? []).slice(0, 9);
  const listTop = headH + 40 + 44;
  const listBottom = 1164 - 34 - (card.lines.length ? 96 : 36);
  const rowH = Math.min(138, (listBottom - listTop) / Math.max(items.length, 1));
  const nameSize = Math.min(60, rowH * 0.46);
  const priceSize = Math.min(86, rowH * 0.62);
  items.forEach((it, i) => {
    const base = listTop + rowH * i + rowH * 0.66;
    ctx.textAlign = 'right';
    ctx.fillStyle = RANI;
    ctx.font = fontOf(lang, priceSize, { weight: 800, narrow: true });
    const price = rupees(it.price);
    ctx.fillText(price, W - PAD, base);
    const priceW = ctx.measureText(price).width;

    ctx.textAlign = 'left';
    ctx.fillStyle = JAMUN;
    const maxName = W - PAD * 2 - priceW - 90;
    const nm = fit(ctx, lang, it.name, { weight: 600 }, maxName * 0.74, nameSize, 28);
    ctx.fillText(nm.lines[0], PAD, base);
    let x = PAD + ctx.measureText(nm.lines[0]).width;
    if (it.unit) {
      ctx.fillStyle = JAMUN_SOFT;
      ctx.font = fontOf(lang, nm.size * 0.62, { weight: 500 });
      const unit = `  ${it.unit}`;
      ctx.fillText(unit, x, base);
      x += ctx.measureText(unit).width;
    }
    ctx.fillStyle = 'rgba(43, 17, 64, 0.45)';
    for (let dx = x + 26; dx < W - PAD - priceW - 22; dx += 20) { ctx.beginPath(); ctx.arc(dx, base - 7, 3.2, 0, Math.PI * 2); ctx.fill(); }
  });

  if (card.lines.length) {
    ctx.textAlign = 'left';
    ctx.fillStyle = JAMUN;
    const note = fit(ctx, lang, card.lines[0], { weight: 500 }, W - PAD * 2, 42, 28);
    ctx.fillText(note.lines[0], PAD, 1164 - 34 - 34);
  }

  await drawFooter(ctx, lang, profile, profile.town, card.lineEn ?? '');
}

/** Draws the 1080x1350 poster and resolves with a PNG blob. */
export async function drawPoster(card: CardOf<'poster'>, profile: Profile, lang: Lang, photo?: Blob | null): Promise<Blob> {
  const sample = [card.title, ...card.lines, card.lineEn ?? '', card.unit ?? '', profile.name, profile.town, profile.work,
    ...(card.items ?? []).flatMap((i) => [i.name, i.unit])].join(' ');
  await loadFonts(lang, sample);

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas unavailable');
  ctx.fillStyle = GROUND;
  ctx.fillRect(0, 0, W, H);

  if (card.variant === 'rate_card') await drawRateCard(ctx, card, profile, lang);
  else await drawProduct(ctx, card, profile, lang, photo);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('poster export failed'))), 'image/png');
  });
}
