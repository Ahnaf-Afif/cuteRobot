import { FOCUS_CONFIG as C } from '../../config';
import type { FaceObservation } from '../vision/types';

/** The user's normal study posture, measured at the start of a session. */
export interface Baseline {
  cx: number;
  cy: number;
  w: number;
  yaw: number;
  pitch: number;
  /** how much yaw / pitch moved around while calibrating (deg) */
  yawSpread: number;
  pitchSpread: number;
  samples: number;
}

/** Collects faces for a few seconds and turns them into a robust (median) baseline. */
export class Calibrator {
  private faces: FaceObservation[] = [];

  push(f: FaceObservation | null) { if (f) this.faces.push(f); }

  get count() { return this.faces.length; }

  /** null = not enough faces seen */
  result(): Baseline | null {
    const fs = this.faces;
    if (fs.length < C.calibrationMinSamples) return null;
    const med = (k: keyof FaceObservation) => quantile(fs.map((f) => f[k] as number), 0.5);
    const spread = (k: 'yaw' | 'pitch') => {
      const v = fs.map((f) => f[k]);
      const m = quantile(v, 0.5);
      return Math.min(C.calibrationMaxSpread, Math.max(quantile(v, 0.9) - m, m - quantile(v, 0.1)));
    };
    return {
      cx: med('cx'), cy: med('cy'), w: med('w'),
      yaw: med('yaw'), pitch: med('pitch'),
      yawSpread: spread('yaw'), pitchSpread: spread('pitch'),
      samples: fs.length,
    };
  }
}

export function quantile(values: number[], q: number): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return s[lo] + (s[hi] - s[lo]) * (i - lo);
}
