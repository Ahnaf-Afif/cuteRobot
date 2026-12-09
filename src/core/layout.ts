import type { LayoutMode } from './settings';

export interface Layout {
  w: number;
  h: number;
  portrait: boolean;
  /** base eye height in CSS px */
  unit: number;
  eyeCx: number;
  eyeCy: number;
  clock: { show: boolean; cx: number; cy: number; timePx: number; datePx: number };
  /** direction of the clock from the eyes, in gaze units (for "look at the clock") */
  clockGaze: { x: number; y: number } | null;
}

/**
 * Screen layout from the viewport size (CSS px). Everything scales with the
 * shorter side so it looks right on an 11" tablet and on a phone.
 */
export function computeLayout(w: number, h: number, mode: LayoutMode, eyeSize = 1): Layout {
  const s = Math.min(w, h);
  const portrait = h > w;
  let unit: number, eyeCy: number, clockCy: number, timePx: number;

  if (mode === 'eyesOnly') {
    unit = s * (portrait ? 0.36 : 0.42);
    eyeCy = h * 0.5;
    clockCy = 0; timePx = 0;
  } else if (mode === 'clockFocus') {
    unit = s * 0.16;
    eyeCy = h * (portrait ? 0.28 : 0.22);
    timePx = s * (portrait ? 0.24 : 0.27);
    clockCy = h * (portrait ? 0.52 : 0.58);
  } else {
    unit = s * (portrait ? 0.3 : 0.34);
    eyeCy = h * (portrait ? 0.36 : 0.38);
    timePx = s * (portrait ? 0.18 : 0.125);
    clockCy = h * (portrait ? 0.68 : 0.8);
  }
  unit *= eyeSize;
  // make sure the eye pair (≈ 2.3 units wide) fits horizontally
  unit = Math.min(unit, (w * 0.86) / 2.4);

  const show = mode !== 'eyesOnly';
  const dy = clockCy - eyeCy;
  return {
    w, h, portrait, unit, eyeCx: w / 2, eyeCy,
    clock: { show, cx: w / 2, cy: clockCy, timePx, datePx: timePx * 0.24 },
    clockGaze: show ? { x: 0, y: Math.min(1, dy / (unit * 1.2)) } : null,
  };
}
