// The sound wave: four overlapping sine curves across the full width, stroked with the bright sunrise gradient and grain.
// The curves move by changing their control points on every frame.
import { useEffect, useRef } from 'react';

export type WaveMode = 'idle' | 'listen' | 'think' | 'speak' | 'off';

// Offsets from the centre line at full amplitude, taken from the designer's listening frame:
// start, first control, second control, middle, mirrored control, end.
const CURVES: { base: number[]; alt: number[]; width: number; opacity: number; speed: number }[] = [
  { base: [0, -80, -80, 0, 80, 0], alt: [14, 36, -44, 22, -30, -18], width: 6, opacity: 1, speed: 1 },
  { base: [20, 80, 70, 0, -70, -20], alt: [-24, -30, 46, -18, 40, 26], width: 4.8, opacity: 0.75, speed: 0.83 },
  { base: [-10, 10, 30, 10, -40, 10], alt: [18, -46, 20, -26, 34, -22], width: 3.6, opacity: 0.55, speed: 1.21 },
  { base: [40, -40, -40, 20, 50, -60], alt: [-30, 44, -36, -14, -40, 34], width: 4.8, opacity: 0.65, speed: 0.67 },
];
const MID = 110;

/** Amplitude and drift speed (radians per second) for each mode. */
const TARGET: Record<WaveMode, { amp: number; speed: number }> = {
  idle: { amp: 0.35, speed: 0.45 },
  off: { amp: 0.2, speed: 0.25 },
  think: { amp: 0.42, speed: 1.5 },
  speak: { amp: 0.6, speed: 2.4 },
  listen: { amp: 0.3, speed: 2.8 },
};

function path(curve: (typeof CURVES)[number], amp: number, phase: number): string {
  const c = Math.cos(phase * curve.speed);
  const s = Math.sin(phase * curve.speed);
  const y = curve.base.map((b, i) => (MID + amp * (b * c + curve.alt[i] * s)).toFixed(1));
  return `M -10 ${y[0]} C 60 ${y[1]}, 130 ${y[2]}, 200 ${y[3]} S 330 ${y[4]}, 400 ${y[5]}`;
}

// React sets each path once; after that only the frame loop writes to it.
const REST = CURVES.map((curve) => path(curve, TARGET.idle.amp, 0));

type Props = {
  mode: WaveMode;
  /** 220 at rest, 260 while she speaks, 120 beside a card. */
  height: number;
  /** Mic loudness, 0 to 1; null when there is no meter and the motion is synthetic. */
  level?: () => number | null;
};

export function Wave({ mode, height, level }: Props) {
  const paths = useRef<(SVGPathElement | null)[]>([]);
  const live = useRef({ mode, level });
  live.current = { mode, level };

  useEffect(() => {
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
    let raf = 0;
    let last = performance.now();
    let phase = 0;
    let amp = TARGET[live.current.mode].amp;

    const draw = () => {
      CURVES.forEach((curve, i) => paths.current[i]?.setAttribute('d', path(curve, amp, phase)));
    };
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const m = live.current.mode;
      let want = TARGET[m].amp;
      if (m === 'listen') {
        const heard = live.current.level?.() ?? null;
        // No meter: a gentle pulse stands in for her voice.
        want = heard === null ? 0.55 + 0.3 * Math.sin(now / 240) * Math.sin(now / 610) : 0.3 + heard * 0.75;
      }
      amp += (Math.min(1, want) - amp) * Math.min(1, dt * 9);
      phase += dt * TARGET[m].speed;
      draw();
      raf = requestAnimationFrame(frame);
    };
    const start = () => {
      cancelAnimationFrame(raf);
      if (calm.matches) {
        // Still frame: the designer's curve at this mode's amplitude.
        phase = 0;
        amp = live.current.mode === 'listen' ? 1 : TARGET[live.current.mode].amp;
        draw();
        return;
      }
      last = performance.now();
      raf = requestAnimationFrame(frame);
    };
    start();
    calm.addEventListener('change', start);
    return () => {
      cancelAnimationFrame(raf);
      calm.removeEventListener('change', start);
    };
  }, []);

  // Under reduced motion nothing runs per frame, so a mode change redraws the still frame once.
  useEffect(() => {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const amp = mode === 'listen' ? 1 : TARGET[mode].amp;
    CURVES.forEach((curve, i) => paths.current[i]?.setAttribute('d', path(curve, amp, 0)));
  }, [mode]);

  return (
    <div className="wave" data-mode={mode} style={{ height }} aria-hidden="true">
      <svg viewBox="0 0 390 220" preserveAspectRatio="none">
        <g fill="none" stroke={mode === 'off' ? 'var(--wave-idle)' : 'url(#wave-grad)'} strokeLinecap="round" filter="url(#grain)">
          {CURVES.map((curve, i) => (
            <path
              key={i}
              ref={(el) => {
                paths.current[i] = el;
              }}
              d={REST[i]}
              strokeWidth={curve.width}
              opacity={curve.opacity}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}

/** Gradient and grain definitions shared by the wave and the mic button. Rendered once. */
export function Defs() {
  return (
    <svg className="defs" width="0" height="0" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="wave-grad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#F6CF6B" />
          <stop offset="0.33" stopColor="#F0803C" />
          <stop offset="0.67" stopColor="#E4574C" />
          <stop offset="1" stopColor="#D96BA8" />
        </linearGradient>
        <filter id="grain" x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="t" />
          <feColorMatrix
            in="t"
            type="matrix"
            values="0.6 0.6 0.6 0 -0.4 0.6 0.6 0.6 0 -0.4 0.6 0.6 0.6 0 -0.4 0 0 0 0 1"
            result="m"
          />
          <feBlend in="m" in2="SourceGraphic" mode="soft-light" result="b" />
          <feComposite in="b" in2="SourceGraphic" operator="in" />
        </filter>
      </defs>
    </svg>
  );
}
