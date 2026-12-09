import { DRIFT_CONFIG, NIGHT_CONFIG } from '../config';

/**
 * AMOLED burn-in protection: the whole face + clock slowly wanders a few
 * pixels to a new spot every few minutes. Movement is so slow it is invisible.
 */
export class Drift {
  private from = { x: 0, y: 0 };
  private to = { x: 0, y: 0 };
  private moveStart = 0;
  private nextPick = 0;
  readonly offset = { x: 0, y: 0 };

  constructor(private rnd: () => number = Math.random) {}

  update(nowMs: number, enabled: boolean) {
    if (!enabled) {
      this.offset.x = this.offset.y = 0;
      this.from = { x: 0, y: 0 };
      this.to = { x: 0, y: 0 };
      this.nextPick = nowMs;
      return this.offset;
    }
    if (nowMs >= this.nextPick) {
      this.from = { ...this.offset };
      const a = this.rnd() * Math.PI * 2;
      const r = Math.sqrt(this.rnd()) * DRIFT_CONFIG.maxPx;
      this.to = { x: Math.cos(a) * r, y: Math.sin(a) * r };
      this.moveStart = nowMs;
      this.nextPick = nowMs + DRIFT_CONFIG.intervalMs;
    }
    const p = Math.min(1, (nowMs - this.moveStart) / DRIFT_CONFIG.moveMs);
    const e = p * p * (3 - 2 * p);
    this.offset.x = this.from.x + (this.to.x - this.from.x) * e;
    this.offset.y = this.from.y + (this.to.y - this.from.y) * e;
    return this.offset;
  }
}

export function isNightHour(hour: number): boolean {
  const { startHour: s, endHour: e } = NIGHT_CONFIG;
  return s > e ? hour >= s || hour < e : hour >= s && hour < e;
}

/**
 * Final brightness multiplier for eyes and clock. In auto mode a known room
 * light level (sensor / camera) wins; otherwise the clock time decides.
 */
export function effectiveBrightness(
  s: { brightness: number; nightMode: 'auto' | 'on' | 'off'; nightBrightness: number },
  hour: number,
  dark: boolean | null = null,
): { value: number; night: boolean } {
  const night = s.nightMode === 'on' || (s.nightMode === 'auto' && (dark ?? isNightHour(hour)));
  return { value: night ? Math.min(s.brightness, s.nightBrightness) : s.brightness, night };
}
