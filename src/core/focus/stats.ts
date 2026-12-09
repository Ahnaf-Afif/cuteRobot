// History numbers for the history screen (pure).
import type { SessionRecord } from './history';

export interface DayTotal {
  /** local midnight of the day */
  day: Date;
  focusedMs: number;
  sessions: number;
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

function totals(records: readonly SessionRecord[]): Map<string, { focusedMs: number; sessions: number }> {
  const m = new Map<string, { focusedMs: number; sessions: number }>();
  for (const r of records) {
    const k = dayKey(new Date(r.start));
    const t = m.get(k) ?? { focusedMs: 0, sessions: 0 };
    t.focusedMs += r.focusedMs;
    t.sessions++;
    m.set(k, t);
  }
  return m;
}

/** the last `n` days ending with `today` (oldest first), days without study included */
export function lastDays(records: readonly SessionRecord[], today: Date, n = 7): DayTotal[] {
  const m = totals(records);
  const out: DayTotal[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - i);
    const t = m.get(dayKey(day));
    out.push({ day, focusedMs: t?.focusedMs ?? 0, sessions: t?.sessions ?? 0 });
  }
  return out;
}

/**
 * Days in a row with at least `targetMin` minutes. Today counts once reached;
 * if today is not reached yet, the streak up to yesterday is still alive.
 */
export function streakDays(records: readonly SessionRecord[], today: Date, targetMin: number): { days: number; todayDone: boolean } {
  const m = totals(records);
  const ok = (d: Date) => (m.get(dayKey(d))?.focusedMs ?? 0) >= targetMin * 60_000;
  const t0 = midnight(today);
  const todayDone = ok(t0);
  let days = 0;
  for (let i = todayDone ? 0 : 1; i < 3660; i++) {
    const d = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - i);
    if (!ok(d)) break;
    days++;
  }
  return { days, todayDone };
}

/** best single day ever */
export function bestDayMs(records: readonly SessionRecord[]): number {
  let best = 0;
  for (const t of totals(records).values()) best = Math.max(best, t.focusedMs);
  return best;
}
