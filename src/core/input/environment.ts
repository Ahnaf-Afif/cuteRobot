import { BATTERY_CONFIG, LIGHT_CONFIG, MOOD_CONFIG, PRESENCE_CONFIG } from '../../config';
import type { ExpressionName } from '../eyes/expressions';

// ---------------- light ----------------

export type LightSource = 'sensor' | 'camera' | 'time';

/**
 * Decides "dark room" with hysteresis: a reading must stay past the threshold
 * for holdMs before the state flips. Sources: ambient light sensor (lux) or
 * camera brightness (0..1). With neither, `dark` stays null → use clock time.
 */
export class LightModel {
  dark: boolean | null = null;
  source: LightSource = 'time';
  value: number | null = null;
  private pendingSince = -1;
  private lastReading = -1e9;

  pushLux(t: number, lux: number) { this.push(t, 'sensor', lux, LIGHT_CONFIG.darkLux, LIGHT_CONFIG.brightLux); }

  pushCamera(t: number, brightness: number) {
    if (this.source === 'sensor' && t - this.lastReading < 5000) return; // prefer the real sensor
    this.push(t, 'camera', brightness, LIGHT_CONFIG.darkCam, LIGHT_CONFIG.brightCam);
  }

  /** forget readings that are too old (sensor stopped) */
  expire(t: number) {
    if (t - this.lastReading > 30000) { this.dark = null; this.source = 'time'; this.value = null; }
  }

  private push(t: number, src: LightSource, v: number, darkBelow: number, brightAbove: number) {
    this.source = src;
    this.value = v;
    this.lastReading = t;
    const wantDark = v < darkBelow ? true : v > brightAbove ? false : this.dark;
    if (wantDark === null || wantDark === this.dark) { this.pendingSince = -1; return; }
    if (this.dark === null) { this.dark = wantDark; return; }
    if (this.pendingSince < 0) this.pendingSince = t;
    if (t - this.pendingSince >= LIGHT_CONFIG.holdMs) { this.dark = wantDark; this.pendingSince = -1; }
  }
}

// ---------------- battery ----------------

export type BatteryEvent = { type: 'low' } | { type: 'lowEnd' } | { type: 'plugged' } | { type: 'unplugged' } | { type: 'full' };

export class BatteryModel {
  level: number | null = null;
  charging: boolean | null = null;
  low = false;
  private wasFull = false;

  constructor(private emit: (e: BatteryEvent) => void) {}

  update(level: number, charging: boolean) {
    const first = this.level === null;
    if (!first && charging && !this.charging) this.emit({ type: 'plugged' });
    if (!first && !charging && this.charging) this.emit({ type: 'unplugged' });
    const low = !charging && (this.low ? level < BATTERY_CONFIG.lowClear : level <= BATTERY_CONFIG.low);
    if (low && !this.low) this.emit({ type: 'low' });
    if (!low && this.low) this.emit({ type: 'lowEnd' });
    const full = charging && level >= 0.999;
    if (full && !this.wasFull && !first) this.emit({ type: 'full' });
    this.wasFull = full;
    this.low = low;
    this.level = level;
    this.charging = charging;
  }
}

// ---------------- mood ----------------

export interface MoodInput {
  hour: number;
  sinceInteractionMs: number;
  batteryLow: boolean;
  dark: boolean | null;
  /** camera on: how long nobody has been seen (ms); omit when the camera is off */
  nobodyMs?: number;
}

const inLate = (h: number) => {
  const { lateStart: s, lateEnd: e } = MOOD_CONFIG;
  return s > e ? h >= s || h < e : h >= s && h < e;
};

export function isMorning(h: number) { return h >= MOOD_CONFIG.morningStart && h < MOOD_CONFIG.morningEnd; }

/** The resting expression the robot drifts to when nothing else is happening. */
export function computeMood(m: MoodInput): ExpressionName {
  const late = inLate(m.hour);
  const sleepyTime = late || m.dark === true;
  const nobody = m.nobodyMs ?? -1;
  if (sleepyTime && m.sinceInteractionMs >= MOOD_CONFIG.nightSleepAfterMs) return 'sleeping';
  if (nobody >= PRESENCE_CONFIG.nobodySleepMs) return 'sleeping';
  if (sleepyTime && m.sinceInteractionMs >= MOOD_CONFIG.nightSleepyAfterMs) return 'sleepy';
  if (m.batteryLow) return 'sleepy';
  if (nobody >= PRESENCE_CONFIG.nobodyBoredMs) return 'bored';
  if (m.sinceInteractionMs >= MOOD_CONFIG.boredAfterMs) return 'bored';
  return 'neutral';
}
