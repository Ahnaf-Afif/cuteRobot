import { describe, expect, it } from 'vitest';
import { clampLightness, hexToOklch } from '../src/core/color';
import type { SessionRecord } from '../src/core/focus/history';
import { bestDayMs, lastDays, streakDays } from '../src/core/focus/stats';

const rec = (y: number, mo: number, d: number, min: number): SessionRecord => {
  const start = new Date(y, mo, d, 10).getTime();
  return { start, end: start + min * 60_000, type: 'free', focusedMs: min * 60_000, distractedMs: 0, distractions: 0, longestStreakMs: 0 };
};

describe('history stats', () => {
  const today = new Date(2026, 11, 10, 20);
  const R = [
    rec(2026, 11, 10, 20), rec(2026, 11, 10, 15), // today 35 min (2 sessions)
    rec(2026, 11, 9, 40),
    rec(2026, 11, 8, 30),
    rec(2026, 11, 7, 10), // below target: breaks the streak
    rec(2026, 11, 6, 90),
    rec(2026, 10, 30, 120), // last month
  ];

  it('last 7 days, oldest first, with empty days', () => {
    const d = lastDays(R, today);
    expect(d.length).toBe(7);
    expect(d[6].day.getDate()).toBe(10);
    expect(d[6].focusedMs).toBe(35 * 60_000);
    expect(d[6].sessions).toBe(2);
    expect(d[0].day.getDate()).toBe(4);
    expect(d[0].focusedMs).toBe(0);
  });

  it('streak counts today once reached, else up to yesterday', () => {
    expect(streakDays(R, today, 30)).toEqual({ days: 3, todayDone: true });
    expect(streakDays(R, today, 36)).toEqual({ days: 1, todayDone: false }); // only the 9th (40 min)
    expect(streakDays([], today, 30)).toEqual({ days: 0, todayDone: false });
  });

  it('streak crosses month boundaries', () => {
    const r = [rec(2026, 11, 1, 30), rec(2026, 10, 30, 30), rec(2026, 10, 29, 30)];
    expect(streakDays(r, new Date(2026, 11, 1, 22), 30).days).toBe(3);
  });

  it('best day', () => {
    expect(bestDayMs(R)).toBe(120 * 60_000);
  });
});

describe('chart colour', () => {
  it('keeps the hue and clamps lightness into the dark-mode band', () => {
    for (const c of ['#3FD0FF', '#FFE14D', '#F2F7FF', '#A77BFF', '#101010']) {
      const o = hexToOklch(clampLightness(c, 0.49, 0.69));
      expect(o.l).toBeGreaterThanOrEqual(0.485);
      expect(o.l).toBeLessThanOrEqual(0.695);
    }
    const a = hexToOklch('#3FD0FF');
    const b = hexToOklch(clampLightness('#3FD0FF', 0.49, 0.69));
    expect(Math.abs(a.h - b.h)).toBeLessThan(0.05);
  });
});
