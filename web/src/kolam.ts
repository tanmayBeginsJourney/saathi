// Saathi's living mark: a five-dot kolam. One closed line loops around four dots and
// frames the fifth. It is the logo, the mic button and the listening visual.
//
// Colour comes from CSS: the line uses `currentColor`, the dots use `--kolam-dot`
// (falling back to currentColor). No libraries, one SVG, one rAF loop per mount.

export type KolamState = 'idle' | 'listening' | 'thinking' | 'speaking';
export type Kolam = { set(state: KolamState): void; level(v: number): void; destroy(): void };

// Geometry, in a -50..50 box. Four crossings sit at distance C on the axes; between two
// crossings the line bows through a control point (K, K); past each crossing it wraps a
// loop of radius rho around a dot.
const C = 13.5;
const K = 8;
const PHI = Math.atan2(K, C - K);
const SIN = Math.sin(PHI);
const COS = Math.cos(PHI);
export const KOLAM_RHO = 10.5;

const f = (n: number) => Math.round(n * 100) / 100;
const rot = (i: number, x: number, y: number): [number, number] => {
  switch (i & 3) {
    case 0: return [x, y];
    case 1: return [-y, x];
    case 2: return [-x, -y];
    default: return [y, -x];
  }
};
const pt = (i: number, x: number, y: number) => { const p = rot(i, x, y); return `${f(p[0])} ${f(p[1])}`; };

/** The knot as one closed SVG path. `rho` is the loop radius, or one radius per loop (right, bottom, left, top). */
export function kolamPath(rho: number | number[] = KOLAM_RHO): string {
  const r = (i: number) => (typeof rho === 'number' ? rho : rho[i & 3]);
  const a = (i: number) => pt(i, C + r(i) / SIN - r(i) * SIN, r(i) * COS);
  const b = (i: number) => pt(i, C + r(i) / SIN - r(i) * SIN, -r(i) * COS);
  let d = `M${b(0)}`;
  for (let i = 0; i < 4; i++) {
    const j = i + 1;
    d += `L${pt(i, C, 0)}Q${pt(i, K, K)} ${pt(j, C, 0)}L${a(j)}A${f(r(j))} ${f(r(j))} 0 1 0 ${b(j)}`;
  }
  return d + 'Z';
}

/** Dot centres: the middle one, then one inside each loop. */
export function kolamDots(rho: number | number[] = KOLAM_RHO): [number, number][] {
  const r = (i: number) => (typeof rho === 'number' ? rho : rho[i & 3]);
  const out: [number, number][] = [[0, 0]];
  for (let i = 0; i < 4; i++) out.push(rot(i, C + r(i) / SIN, 0));
  return out;
}

const NS = 'http://www.w3.org/2000/svg';
const svgEl = <T extends SVGElement>(name: string, attrs: Record<string, string | number>): T => {
  const n = document.createElementNS(NS, name) as T;
  for (const k in attrs) n.setAttribute(k, String(attrs[k]));
  return n;
};
const ease = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** Mounts Saathi's living mark inside `el`. `level` is optional mic volume 0..1; the mark must look alive without it. */
export function mountKolam(el: HTMLElement, opts?: { size?: number }): Kolam {
  const size = opts?.size ?? 28;
  const small = size <= 24;
  const mid = size > 24 && size <= 44;
  const big = size >= 64;

  // Small marks get fatter loops, a heavier line and a tighter box so they hold at 20 px.
  const rho0 = small ? 12 : mid ? 11.4 : KOLAM_RHO;
  const stroke = small ? 6.6 : mid ? 5.6 : size <= 80 ? 4.8 : 4.2;
  const dotR = small ? 4.3 : mid ? 4 : 3.5;
  const box = small ? 45 : mid ? 46 : 50;

  const svg = svgEl<SVGSVGElement>('svg', {
    viewBox: `${-box} ${-box} ${box * 2} ${box * 2}`, width: size, height: size,
    class: 'kolam', 'aria-hidden': 'true', focusable: 'false',
  });
  svg.style.display = 'block';
  svg.style.overflow = 'visible';

  const rings: SVGCircleElement[] = [];
  if (big) {
    for (let j = 0; j < 2; j++) {
      const ring = svgEl<SVGCircleElement>('circle', {
        r: 44, fill: 'none', stroke: 'var(--kolam-dot, currentColor)', 'stroke-width': 3.2,
        'stroke-linecap': 'round', pathLength: 16, 'stroke-dasharray': '0 1', opacity: 0,
      });
      rings.push(ring);
      svg.appendChild(ring);
    }
  }

  const knot = svgEl<SVGGElement>('g', {});
  const line = { fill: 'none', stroke: 'currentColor', 'stroke-width': stroke, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  const ghost = svgEl<SVGPathElement>('path', { ...line, d: kolamPath(rho0), opacity: 0 });
  const path = svgEl<SVGPathElement>('path', { ...line, d: kolamPath(rho0), pathLength: 1 });
  const dots = kolamDots(rho0).map(([cx, cy]) =>
    svgEl<SVGCircleElement>('circle', { cx: f(cx), cy: f(cy), r: dotR, fill: 'var(--kolam-dot, currentColor)' }));
  knot.append(ghost, path, ...dots);
  svg.appendChild(knot);
  el.appendChild(svg);
  el.dataset.kolam = 'idle';

  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  let state: KolamState = 'idle';
  let raf = 0;
  let alive = true;
  let t0 = performance.now();
  let last = t0;
  let thinkStart = 0;
  // Each of these chases 1 while its state is on and 0 otherwise, so a state change mid-motion eases across.
  let listen = 0, think = 0, speak = 0;
  let heard = 0;          // smoothed loudness actually used
  let fed = 0;            // last value given to level()
  let fedAt = -1e9;
  const rho = [rho0, rho0, rho0, rho0];

  const frame = (now: number) => {
    raf = 0;
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    const t = (now - t0) / 1000;
    const k = 1 - Math.exp(-dt * 9);
    listen += ((state === 'listening' ? 1 : 0) - listen) * k;
    think += ((state === 'thinking' ? 1 : 0) - think) * k;
    speak += ((state === 'speaking' ? 1 : 0) - speak) * k;

    // Loudness: the mic level if it has been fed in the last half second, else a speech-like swell of its own.
    const own = 0.5 + 0.3 * Math.sin(t * 2.3) * Math.sin(t * 0.83 + 1) + 0.2 * Math.sin(t * 5.1);
    const target = now - fedAt < 500 ? fed : own;
    heard += (target - heard) * (1 - Math.exp(-dt * 14));

    if (reduce) {
      // No movement: state shows as a fixed swell and an opacity change.
      const r = rho0 * (1 + 0.1 * listen);
      path.setAttribute('d', kolamPath(r));
      ghost.setAttribute('d', kolamPath(r));
      kolamDots(r).forEach(([cx, cy], i) => { dots[i].setAttribute('cx', String(f(cx))); dots[i].setAttribute('cy', String(f(cy))); });
      path.setAttribute('opacity', String(f(1 - think * (0.3 + 0.3 * Math.sin(t * 3)) - speak * (0.12 + 0.12 * Math.sin(t * 4)))));
    } else {
      // Listening: each loop swells in turn, a wave running round the knot, as deep as the voice is loud.
      for (let i = 0; i < 4; i++) {
        const wave = 0.5 + 0.5 * Math.sin(t * 5.4 - i * 1.5708);
        rho[i] = rho0 * (1 + listen * (0.05 + heard * (0.07 + 0.2 * wave)));
      }
      const d = kolamPath(rho);
      path.setAttribute('d', d);
      ghost.setAttribute('d', d);
      const cs = kolamDots(rho);
      // Speaking: the dots pulse against the knot's own gentle pulse.
      const beat = Math.sin(t * 4.6);
      for (let i = 0; i < 5; i++) {
        dots[i].setAttribute('cx', String(f(cs[i][0])));
        dots[i].setAttribute('cy', String(f(cs[i][1])));
        const pulse = i === 0 ? 0.34 * speak * (0.5 - 0.5 * beat) + 0.3 * listen * heard : 0.18 * speak * (0.5 - 0.5 * beat);
        dots[i].setAttribute('r', String(f(dotR * (1 + pulse))));
      }
      const breath = big || !small ? 0.018 * Math.sin(t * 1.35) : 0;
      const scale = 1 + breath * (1 - listen) * (1 - speak) + speak * 0.045 * beat + listen * 0.03 * heard;
      knot.setAttribute('transform', `scale(${f(scale * 100) / 100})`);

      // Thinking: the line draws itself round the dots, rests, then lifts off from where it began.
      if (think > 0.002) {
        const u = (((now - thinkStart) / 1000) / 2.3) % 1;
        const drawn = u < 0.6 ? ease(u / 0.6) : 1;
        const lifted = u > 0.7 ? ease((u - 0.7) / 0.3) : 0;
        const from = lifted * think;
        const to = 1 - (1 - drawn) * think;
        path.setAttribute('stroke-dasharray', `${f(Math.max(0.001, to - from) * 1000) / 1000} 1`);
        path.setAttribute('stroke-dashoffset', String(-f(from * 1000) / 1000));
        ghost.setAttribute('opacity', String(f(0.24 * think)));
      } else {
        path.removeAttribute('stroke-dasharray');
        path.removeAttribute('stroke-dashoffset');
        ghost.setAttribute('opacity', '0');
      }

      // Rings of dots drift outward while she speaks.
      for (let j = 0; j < rings.length; j++) {
        const p = (t * 0.5 + j / rings.length) % 1;
        const o = listen * (0.25 + 0.75 * clamp01(heard)) * Math.min(1, p * 5) * (1 - p);
        rings[j].setAttribute('r', String(f(45 + p * 20)));
        rings[j].setAttribute('opacity', String(f(o)));
        rings[j].setAttribute('transform', `rotate(${f(j * 11.25 + t * 6)})`);
      }
    }

    const settled = listen < 0.002 && think < 0.002 && speak < 0.002;
    const breathes = !reduce && !small;
    if (state !== 'idle' || !settled || breathes) schedule();
  };

  const schedule = () => { if (alive && !raf) raf = requestAnimationFrame(frame); };
  schedule();

  return {
    set(next) {
      if (next === state) return;
      if (next === 'thinking') thinkStart = performance.now();
      state = next;
      el.dataset.kolam = next;
      last = performance.now();
      schedule();
    },
    level(v) {
      fed = clamp01(Number.isFinite(v) ? v : 0);
      fedAt = performance.now();
    },
    destroy() {
      alive = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      svg.remove();
      delete el.dataset.kolam;
    },
  };
}
