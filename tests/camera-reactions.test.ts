import { describe, expect, it } from 'vitest';
import { PRESENCE_CONFIG as C } from '../src/config';
import { Behavior } from '../src/core/behavior/behavior';
import { Reactions } from '../src/core/behavior/reactions';
import { EyeEngine } from '../src/core/eyes/engine';
import { computeMood } from '../src/core/input/environment';
import type { FaceObservation } from '../src/core/vision/types';

const face = (o: Partial<FaceObservation> = {}): FaceObservation => ({
  cx: 0.5, cy: 0.5, w: 0.25, h: 0.3, yaw: 0, pitch: 0, roll: 0, eyesClosed: 0, smile: 0, ...o,
});

function rig() {
  const e = new EyeEngine();
  const b = new Behavior(e, { random: () => 0.5 });
  b.playfulness = 0;
  b.start(0);
  const r = new Reactions(b, e, { toGaze: () => ({ x: 0, y: 0 }), onEye: () => false });
  r.cameraOn(0);
  return { e, b, r };
}

/** feed the same face every 125 ms (8 fps) for `ms` */
function feed(r: Reactions, b: Behavior, f: FaceObservation, from: number, ms: number) {
  let t = from;
  for (; t < from + ms; t += 125) { r.face(f, t); b.update(t); }
  return t;
}

describe('camera reactions', () => {
  it('greets a user who comes back after being away', () => {
    const { e, b, r } = rig();
    r.userAppeared(1000); // right after the camera started: no greeting
    b.update(1010);
    expect(b.activeLayer).toBe(null);
    feed(r, b, face(), 1000, 1000);
    r.userLeft();
    const back = 2000 + C.greetAfterMs + 1000;
    b.update(back);
    r.userAppeared(back);
    b.update(back + 400);
    expect(e.expressionName).toBe('veryHappy');
  });

  it('a short absence is not greeted', () => {
    const { b, r } = rig();
    feed(r, b, face(), 0, 1000);
    r.userLeft();
    r.userAppeared(4000);
    b.update(4010);
    expect(b.activeLayer).toBe(null);
  });

  it('appearing wakes a sleeping robot', () => {
    const { e, b, r } = rig();
    b.baseMood = 'sleeping';
    b.update(10);
    b.update(60_000);
    r.userAppeared(60_000);
    b.update(60_010);
    expect(e.expressionName).toBe('surprised');
  });

  it('too close → surprised, then cross-eyed until the user backs off', () => {
    const { e, b, r } = rig();
    let t = feed(r, b, face({ w: 0.6 }), 0, C.closeHoldMs + 200);
    expect(r.isClose).toBe(true);
    expect(e.expressionName).toBe('surprised');
    t = feed(r, b, face({ w: 0.6 }), t, 800);
    expect(e.expressionName).toBe('crossEyed');
    // hysteresis: between the two thresholds it stays cross-eyed
    t = feed(r, b, face({ w: (C.closeWidth + C.closeEndWidth) / 2 }), t, 500);
    expect(e.expressionName).toBe('crossEyed');
    feed(r, b, face({ w: 0.3 }), t, 300);
    expect(r.isClose).toBe(false);
    expect(e.expressionName).toBe('neutral');
  });

  it('a brief lean-in is ignored', () => {
    const { b, r } = rig();
    r.face(face({ w: 0.6 }), 0);
    r.face(face({ w: 0.3 }), 125);
    b.update(130);
    expect(r.isClose).toBe(false);
    expect(b.activeLayer).toBe(null);
  });

  it('smile → robot smiles back while the user keeps smiling', () => {
    const { e, b, r } = rig();
    let t = feed(r, b, face({ smile: 0.8 }), 0, C.smileHoldMs + 200);
    expect(r.isSmiling).toBe(true);
    expect(e.expressionName).toBe('veryHappy'); // the little "hop"
    t = feed(r, b, face({ smile: 0.8 }), t, 1500);
    expect(e.expressionName).toBe('happy');
    feed(r, b, face({ smile: 0.1 }), t, 300);
    expect(e.expressionName).toBe('neutral');
  });

  it('camera expressions never steal the sensor layer from motion', () => {
    const { e, b, r } = rig();
    r.motion({ type: 'flatLong' }, 0);
    feed(r, b, face({ smile: 0.9 }), 0, 1500);
    expect(e.expressionName).toBe('sleepy');
    r.motion({ type: 'faceDown' }, 1600);
    feed(r, b, face({ w: 0.7 }), 1600, 1000);
    expect(e.expressionName).toBe('sleeping');
  });

  it('leaving clears the camera expression', () => {
    const { e, b, r } = rig();
    const t = feed(r, b, face({ smile: 0.9 }), 0, 2000);
    expect(e.expressionName).toBe('happy');
    r.userLeft();
    b.update(t);
    expect(e.expressionName).toBe('neutral');
  });

  it('mood: nobody around → bored → sleeping (camera on only)', () => {
    const base = { hour: 12, batteryLow: false, dark: false };
    expect(computeMood({ ...base, sinceInteractionMs: 0, nobodyMs: C.nobodyBoredMs - 1 })).toBe('neutral');
    expect(computeMood({ ...base, sinceInteractionMs: 0, nobodyMs: C.nobodyBoredMs })).toBe('bored');
    expect(computeMood({ ...base, sinceInteractionMs: 0, nobodyMs: C.nobodySleepMs })).toBe('sleeping');
    expect(computeMood({ ...base, sinceInteractionMs: C.nobodySleepMs })).toBe('neutral'); // camera off
  });
});
