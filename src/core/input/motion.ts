import { MOTION_CONFIG as C } from '../../config';

export type MotionEvent =
  | { type: 'shake'; strong: boolean }
  | { type: 'knock' }
  | { type: 'pickup' }
  | { type: 'faceDown' }
  | { type: 'faceDownEnd' }
  | { type: 'flatLong' }
  | { type: 'flatEnd' };

export interface MotionSample {
  t: number;
  /** accelerationIncludingGravity, device axes (m/s²) */
  ax: number; ay: number; az: number;
  /** acceleration without gravity, if the device provides it */
  lx?: number | null; ly?: number | null; lz?: number | null;
}

const G = 9.81;

/** Rotate a device-axes vector (y up) into screen axes (y down) for a screen orientation angle. */
export function deviceToScreen(x: number, y: number, angle: number): { x: number; y: number } {
  let sx = x, sy = y;
  switch (((angle % 360) + 360) % 360) {
    case 90: sx = -y; sy = x; break;
    case 180: sx = -x; sy = -y; break;
    case 270: sx = y; sy = -x; break;
  }
  return { x: sx, y: -sy };
}

/**
 * Interprets accelerometer samples: shake, knock, pick-up, face-down, flat,
 * and a tilt vector relative to the slowly-adapting resting angle.
 * Pure: feed samples in, read events/tilt out.
 */
export class MotionAnalyzer {
  private g = { x: 0, y: 0, z: 0 };
  private hasG = false;
  private lastT = 0;
  private lastActive = 0;
  private activeStart = -1;
  private quietBefore = 0;
  private activeSum = 0;
  private activeN = 0;
  private peaks: { t: number; v: number }[] = [];
  private lastPeak = 0;
  private lastShake = -1e9;
  private knockAt = -1;
  private faceDownSince = -1;
  private faceDownActive = false;
  private flatSince = -1;
  private flatActive = false;
  private base = { x: 0, y: 0 };
  private hasBase = false;
  /** last linear acceleration magnitude, for the debug overlay */
  linear = 0;
  readonly tilt = { x: 0, y: 0 };
  readonly gravity = { x: 0, y: 0, z: 0 };

  constructor(private emit: (e: MotionEvent) => void) {}

  push(s: MotionSample, screenAngle: number) {
    if (s.t - this.lastT < C.minIntervalMs && this.hasG) return;
    const dt = this.hasG ? Math.min(0.2, (s.t - this.lastT) / 1000) : 0;
    this.lastT = s.t;

    // gravity estimate (low-pass)
    if (!this.hasG) { this.g = { x: s.ax, y: s.ay, z: s.az }; this.hasG = true; this.lastActive = s.t; }
    else {
      const k = 1 - Math.exp(-dt / 0.25);
      this.g.x += (s.ax - this.g.x) * k;
      this.g.y += (s.ay - this.g.y) * k;
      this.g.z += (s.az - this.g.z) * k;
    }
    Object.assign(this.gravity, this.g);

    const hasLin = s.lx != null && s.ly != null && s.lz != null;
    const lx = hasLin ? s.lx! : s.ax - this.g.x;
    const ly = hasLin ? s.ly! : s.ay - this.g.y;
    const lz = hasLin ? s.lz! : s.az - this.g.z;
    const L = Math.hypot(lx, ly, lz);
    this.linear = L;
    const t = s.t;

    // ---- still / active bookkeeping ----
    const active = L > C.stillLevel;
    if (active) {
      if (this.activeStart < 0 || t - this.lastActive > 250) {
        this.quietBefore = t - this.lastActive;
        this.activeStart = t;
        this.activeSum = 0;
        this.activeN = 0;
      }
      this.activeSum += L;
      this.activeN++;
      this.lastActive = t;
    }

    // ---- shake ----
    if (L > C.shakePeak && t - this.lastPeak > 80) {
      this.peaks.push({ t, v: L });
      this.lastPeak = t;
    }
    this.peaks = this.peaks.filter((p) => t - p.t < C.shakeWindowMs);
    if (this.peaks.length >= C.shakePeaks && t - this.lastShake > 1200) {
      this.lastShake = t;
      this.knockAt = -1;
      this.quietBefore = 0;
      this.emit({ type: 'shake', strong: this.peaks.some((p) => p.v > C.strongShakePeak) });
    }

    // ---- knock: single short spike after stillness ----
    const wasStill = active && this.activeStart === t && this.quietBefore >= 1000;
    if (this.knockAt < 0 && wasStill && L >= C.knockMin && L < C.knockMax) this.knockAt = t;
    if (this.knockAt >= 0 && t - this.knockAt >= C.knockSettleMs) {
      if (this.lastActive < this.knockAt + 120 && t - this.lastShake > 1000) this.emit({ type: 'knock' });
      this.knockAt = -1;
    }

    // ---- pick-up: sustained motion after a long stillness ----
    if (
      this.activeStart >= 0 && this.quietBefore >= C.stillForPickupMs &&
      t - this.activeStart >= C.pickupSustainMs && t - this.lastActive < 80 &&
      this.activeSum / Math.max(1, this.activeN) > C.pickupLevel * 0.6 && L > C.stillLevel
    ) {
      this.quietBefore = 0;
      this.knockAt = -1;
      if (t - this.lastShake > 1500) this.emit({ type: 'pickup' });
    }

    // ---- face down / flat ----
    const z = this.g.z;
    if (z < -C.flatZ) {
      if (this.faceDownSince < 0) this.faceDownSince = t;
      if (!this.faceDownActive && t - this.faceDownSince >= C.faceDownMs) { this.faceDownActive = true; this.emit({ type: 'faceDown' }); }
    } else if (z > -C.flatZ + 1.5) {
      this.faceDownSince = -1;
      if (this.faceDownActive) { this.faceDownActive = false; this.emit({ type: 'faceDownEnd' }); }
    }
    const still = t - this.lastActive > 1000;
    if (z > C.flatZ && still) {
      if (this.flatSince < 0) this.flatSince = t;
      if (!this.flatActive && t - this.flatSince >= C.flatLongMs) { this.flatActive = true; this.emit({ type: 'flatLong' }); }
    } else if (z < C.flatZ - 1.5 || (!still && this.flatActive && L > C.pickupLevel)) {
      this.flatSince = -1;
      if (this.flatActive) { this.flatActive = false; this.emit({ type: 'flatEnd' }); }
    } else if (!still) {
      this.flatSince = -1;
    }

    // ---- tilt relative to the resting angle ----
    const down = deviceToScreen(-this.g.x, -this.g.y, screenAngle);
    if (!this.hasBase) { this.base = { ...down }; this.hasBase = true; }
    else {
      const kb = 1 - Math.exp(-dt / C.tiltBaselineSec);
      this.base.x += (down.x - this.base.x) * kb;
      this.base.y += (down.y - this.base.y) * kb;
    }
    const clamp = (v: number) => Math.max(-1, Math.min(1, v));
    this.tilt.x = clamp((down.x - this.base.x) / G / C.tiltFull);
    this.tilt.y = clamp((down.y - this.base.y) / G / C.tiltFull);
  }

  /** Screen rotated: re-learn the resting angle so the new orientation is "no tilt". */
  resetBaseline() { this.hasBase = false; }

  get isFaceDown() { return this.faceDownActive; }
}
