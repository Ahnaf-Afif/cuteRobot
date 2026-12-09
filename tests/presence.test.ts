import { describe, expect, it } from 'vitest';
import { faceToGaze, PresenceTracker } from '../src/core/vision/presence';
import type { FaceObservation, VisionResult } from '../src/core/vision/types';

const face = (o: Partial<FaceObservation> = {}): FaceObservation => ({
  cx: 0.5, cy: 0.55, w: 0.25, h: 0.35, yaw: 0, pitch: 0, roll: 0, eyesClosed: 0, smile: 0, ...o,
});
const res = (t: number, f: FaceObservation | null): VisionResult => ({ t, face: f, brightness: 0.4, inferMs: 10 });

describe('face following', () => {
  it('user on the image left (= their right) → eyes look to screen right', () => {
    expect(faceToGaze({ cx: 0.3, cy: 0.55 }).x).toBeGreaterThan(0.3);
    expect(faceToGaze({ cx: 0.7, cy: 0.55 }).x).toBeLessThan(-0.3);
    expect(Math.abs(faceToGaze({ cx: 0.5, cy: 0.55 }).x)).toBeLessThan(0.01);
    expect(faceToGaze({ cx: 0.5, cy: 0.2 }).y).toBeLessThan(0); // user higher → look up
  });

  it('presence needs two detections, tolerates short gaps, ends after absentAfterMs', () => {
    const changes: boolean[] = [];
    const p = new PresenceTracker((on) => changes.push(on));
    p.push(res(0, face()));
    expect(p.present).toBe(false);
    p.push(res(125, face()));
    expect(p.present).toBe(true);
    // a few missed frames are fine
    p.push(res(250, null)); p.push(res(375, null)); p.update(500);
    expect(p.present).toBe(true);
    p.push(res(500, face()));
    for (let t = 600; t < 2100; t += 100) { p.push(res(t, null)); p.update(t); }
    expect(p.present).toBe(false);
    expect(changes).toEqual([true, false]);
  });

  it('gaze glides smoothly towards the face', () => {
    const p = new PresenceTracker();
    p.push(res(0, face({ cx: 0.5 })));
    p.push(res(100, face({ cx: 0.5 })));
    p.update(100);
    p.push(res(200, face({ cx: 0.2 })));
    p.update(216);
    const early = p.gaze.x;
    for (let t = 232; t < 1500; t += 16) p.update(t);
    const target = faceToGaze({ cx: 0.2, cy: 0.55 }).x;
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(target * 0.5);
    expect(p.gaze.x).toBeCloseTo(target, 2);
  });
});
