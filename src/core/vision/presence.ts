import { PRESENCE_CONFIG as C } from '../../config';
import type { FaceObservation, VisionResult } from './types';

/**
 * Turns the stream of vision results into "is someone there" (with hysteresis)
 * and a smoothed gaze target that points the eyes at the user.
 * Pure: call push() for every vision result and update() every frame.
 */
export class PresenceTracker {
  present = false;
  /** smoothed gaze towards the user (-1..1), valid while present */
  readonly gaze = { x: 0, y: 0 };
  face: FaceObservation | null = null;
  /** when the face was last seen / the user left (ms) */
  lastSeen = -1;
  absentSince = -1;
  private streak = 0;
  private target = { x: 0, y: 0 };
  private lastUpdate = -1;
  private hasGaze = false;

  constructor(private onChange: (present: boolean, now: number) => void = () => {}) {}

  push(r: VisionResult) {
    const now = r.t;
    if (r.face) {
      this.face = r.face;
      this.lastSeen = now;
      this.streak++;
      this.target = faceToGaze(r.face);
      if (!this.present && this.streak >= C.appearFrames) {
        this.present = true;
        if (!this.hasGaze) { this.gaze.x = this.target.x; this.gaze.y = this.target.y; this.hasGaze = true; }
        this.onChange(true, now);
      }
    } else {
      this.streak = 0;
      this.checkAbsent(now);
    }
  }

  /** Every frame: smooth the gaze and notice when the face has been gone long enough. */
  update(now: number) {
    const dt = this.lastUpdate < 0 ? 0 : Math.min(0.2, (now - this.lastUpdate) / 1000);
    this.lastUpdate = now;
    this.checkAbsent(now);
    if (!this.present) return;
    const k = 1 - Math.exp(-dt / C.gazeSmoothSec);
    this.gaze.x += (this.target.x - this.gaze.x) * k;
    this.gaze.y += (this.target.y - this.gaze.y) * k;
  }

  /** Camera switched off: forget everything (no "absent" events). */
  reset() {
    this.present = false;
    this.face = null;
    this.streak = 0;
    this.absentSince = -1;
    this.hasGaze = false;
  }

  private checkAbsent(now: number) {
    if (this.present && this.lastSeen >= 0 && now - this.lastSeen >= C.absentAfterMs) {
      this.present = false;
      this.absentSince = this.lastSeen;
      this.face = null;
      this.hasGaze = false;
      this.onChange(false, now);
    }
  }
}

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));

/**
 * The front camera image is not mirrored: when the user moves to THEIR right
 * they appear further LEFT in the image. The eyes should follow them to their
 * right, which is the screen's right side as the user sees it → flip x.
 */
export function faceToGaze(f: { cx: number; cy: number }): { x: number; y: number } {
  return {
    x: clamp1((0.5 + C.centerOffsetX - f.cx) * 2 * C.gazeGainX),
    y: clamp1((f.cy - 0.5 - C.centerOffsetY) * 2 * C.gazeGainY),
  };
}
