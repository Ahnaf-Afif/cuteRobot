import { SOUND_CONFIG as C } from '../../config';

export type SoundEvent = { type: 'loud' } | { type: 'clap' } | { type: 'noisy' } | { type: 'quiet' };

/**
 * Works only on a loudness number (dBFS, about -100 … 0). No audio is stored.
 * Detects a sudden loud sound, a clap (short sharp peak) and a long noisy period.
 */
export class SoundAnalyzer {
  private bg = -60;
  private hasBg = false;
  private peakStart = -1;
  private lastEvent = -1e9;
  private noisySince = -1;
  private quietSince = -1;
  private noisy = false;
  private lastT = 0;
  level = -100;

  constructor(private emit: (e: SoundEvent) => void) {}

  get background() { return this.bg; }

  push(t: number, db: number) {
    const dt = this.hasBg ? Math.min(1, (t - this.lastT) / 1000) : 0;
    this.lastT = t;
    this.level = db;
    if (!this.hasBg) { this.bg = db; this.hasBg = true; }

    const jump = db - this.bg;
    if (this.peakStart < 0) {
      if (jump > Math.min(C.clapJumpDb, C.loudJumpDb) && db > C.loudMinDb && t - this.lastEvent > C.cooldownMs) this.peakStart = t;
    } else {
      const dur = t - this.peakStart;
      const dropped = db < this.bg + C.clapJumpDb / 2;
      if (dropped && dur <= C.clapMaxMs) {
        this.emit({ type: 'clap' });
        this.lastEvent = t;
        this.peakStart = -1;
      } else if (dur > C.clapMaxMs) {
        if (!dropped && jump > C.loudJumpDb * 0.6) this.emit({ type: 'loud' });
        this.lastEvent = t;
        this.peakStart = -1;
      }
    }

    // background follows slowly, and ignores the peaks themselves
    if (this.peakStart < 0) {
      const k = 1 - Math.exp(-dt / (db > this.bg ? 4 : 1.5));
      this.bg += (db - this.bg) * k;
    }

    // long noisy environment
    if (db > C.noisyDb) {
      this.quietSince = -1;
      if (this.noisySince < 0) this.noisySince = t;
      if (!this.noisy && t - this.noisySince >= C.noisyForMs) { this.noisy = true; this.emit({ type: 'noisy' }); }
    } else {
      this.noisySince = -1;
      if (this.quietSince < 0) this.quietSince = t;
      if (this.noisy && t - this.quietSince > 10000) { this.noisy = false; this.emit({ type: 'quiet' }); }
    }
  }
}

/** RMS of time-domain samples (-1..1) → dBFS. */
export function rmsDb(samples: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < samples.length; i++) s += samples[i] * samples[i];
  const rms = Math.sqrt(s / Math.max(1, samples.length));
  return rms > 1e-5 ? 20 * Math.log10(rms) : -100;
}
