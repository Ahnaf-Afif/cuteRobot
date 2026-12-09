import { describe, expect, it } from 'vitest';
import { BatteryModel, computeMood, LightModel, type BatteryEvent } from '../src/core/input/environment';
import { deviceToScreen, MotionAnalyzer, type MotionEvent } from '../src/core/input/motion';
import { SoundAnalyzer, rmsDb, type SoundEvent } from '../src/core/input/sound';

// Tablet standing upright on a desk (screen facing the user): gravity reaction along +y.
const UPRIGHT = { ax: 0, ay: 9.81, az: 0 };

function motionRig() {
  const ev: MotionEvent[] = [];
  const m = new MotionAnalyzer((e) => ev.push(e));
  let t = 0;
  const feed = (ms: number, f: (t: number) => { ax: number; ay: number; az: number; lx?: number; ly?: number; lz?: number }, angle = 0) => {
    const end = t + ms;
    for (; t < end; t += 16) m.push({ t, ...f(t) }, angle);
  };
  return { m, ev, feed, types: () => ev.map((e) => e.type) };
}

describe('motion', () => {
  it('maps device axes to screen axes for all orientations', () => {
    // "down" for an upright device in natural orientation is screen-down
    expect(deviceToScreen(0, -9.81, 0)).toEqual({ x: 0, y: 9.81 });
    // rotated 90°: device's -x edge is down → still screen-down
    const r = deviceToScreen(-9.81, 0, 90);
    expect(r.x).toBeCloseTo(0);
    expect(r.y).toBeCloseTo(9.81);
  });

  it('resting still produces no events', () => {
    const { feed, ev } = motionRig();
    feed(10000, () => ({ ...UPRIGHT, lx: 0.02, ly: 0.01, lz: 0.03 }));
    expect(ev).toEqual([]);
  });

  it('detects a shake, and a strong shake', () => {
    const { feed, types, ev } = motionRig();
    feed(2000, () => ({ ...UPRIGHT, lx: 0, ly: 0, lz: 0 }));
    feed(800, (t) => { const v = 15 * Math.sign(Math.sin(t / 40)); return { ax: v, ay: 9.81, az: 0, lx: v, ly: 0, lz: 0 }; });
    expect(types()).toContain('shake');
    expect(ev.find((e) => e.type === 'shake')).toEqual({ type: 'shake', strong: false });
    feed(3000, () => ({ ...UPRIGHT, lx: 0, ly: 0, lz: 0 }));
    feed(800, (t) => { const v = 28 * Math.sign(Math.sin(t / 40)); return { ax: v, ay: 9.81, az: 0, lx: v, ly: 0, lz: 0 }; });
    expect(ev.filter((e) => e.type === 'shake').at(-1)).toEqual({ type: 'shake', strong: true });
  });

  it('detects a knock (short spike after stillness), not a pickup', () => {
    const { feed, types } = motionRig();
    feed(3000, () => ({ ...UPRIGHT, lx: 0, ly: 0, lz: 0 }));
    feed(32, () => ({ ax: 0, ay: 9.81, az: 3, lx: 0, ly: 0, lz: 3 }));
    feed(1000, () => ({ ...UPRIGHT, lx: 0, ly: 0, lz: 0 }));
    expect(types()).toEqual(['knock']);
  });

  it('detects a pick-up after a long stillness', () => {
    const { feed, types } = motionRig();
    feed(5000, () => ({ ...UPRIGHT, lx: 0, ly: 0, lz: 0 }));
    feed(700, (t) => ({ ax: 0, ay: 9.81 + 2, az: 1, lx: 0, ly: 2 + Math.sin(t / 50), lz: 1 }));
    expect(types()).toContain('pickup');
    expect(types()).not.toContain('knock');
  });

  it('face down and back up', () => {
    const { feed, types } = motionRig();
    feed(500, () => ({ ...UPRIGHT, lx: 0, ly: 0, lz: 0 }));
    feed(4000, () => ({ ax: 0, ay: 0, az: -9.81, lx: 0, ly: 0, lz: 0 }));
    expect(types()).toContain('faceDown');
    feed(2000, () => ({ ...UPRIGHT, lx: 0, ly: 0, lz: 0 }));
    expect(types()).toContain('faceDownEnd');
  });

  it('tilt rolls towards the low side, then adapts to the new resting angle', () => {
    const { feed, m } = motionRig();
    feed(3000, () => ({ ...UPRIGHT, lx: 0, ly: 0, lz: 0 }));
    expect(Math.abs(m.tilt.x)).toBeLessThan(0.05);
    // tip the right side down by ~20°: gravity reaction gets a -x component
    const a = (20 * Math.PI) / 180;
    feed(1000, () => ({ ax: -9.81 * Math.sin(a), ay: 9.81 * Math.cos(a), az: 0, lx: 0, ly: 0, lz: 0 }));
    expect(m.tilt.x).toBeGreaterThan(0.4); // eyes roll right (towards the low side)
    feed(40000, () => ({ ax: -9.81 * Math.sin(a), ay: 9.81 * Math.cos(a), az: 0, lx: 0, ly: 0, lz: 0 }));
    expect(Math.abs(m.tilt.x)).toBeLessThan(0.05);
  });
});

describe('sound level', () => {
  function rig() {
    const ev: SoundEvent[] = [];
    const s = new SoundAnalyzer((e) => ev.push(e));
    let t = 0;
    const feed = (ms: number, db: number) => { const end = t + ms; for (; t < end; t += 50) s.push(t, db); };
    return { ev, feed, types: () => ev.map((e) => e.type) };
  }

  it('rmsDb', () => {
    expect(rmsDb(new Float32Array(100).fill(1))).toBeCloseTo(0);
    expect(rmsDb(new Float32Array(100).fill(0.1))).toBeCloseTo(-20);
    expect(rmsDb(new Float32Array(100))).toBe(-100);
  });

  it('clap = short peak; loud = sustained jump', () => {
    const { feed, types } = rig();
    feed(5000, -55);
    feed(100, -10);
    feed(4000, -55);
    expect(types()).toEqual(['clap']);
    feed(600, -8);
    feed(4000, -55);
    expect(types()).toEqual(['clap', 'loud']);
  });

  it('quiet room → nothing; long noise → noisy, then quiet', () => {
    const { feed, types } = rig();
    feed(30000, -60);
    expect(types()).toEqual([]);
    feed(65000, -25);
    expect(types()).toContain('noisy');
    feed(15000, -60);
    expect(types().at(-1)).toBe('quiet');
  });
});

describe('battery, light, mood', () => {
  it('battery events with hysteresis', () => {
    const ev: BatteryEvent[] = [];
    const b = new BatteryModel((e) => ev.push(e));
    b.update(0.5, false);
    b.update(0.15, false);
    b.update(0.17, false); // still low (needs > 20% to clear)
    b.update(0.17, true);
    b.update(1, true);
    expect(ev.map((e) => e.type)).toEqual(['low', 'plugged', 'lowEnd', 'full']);
  });

  it('light model needs a reading to persist before flipping', () => {
    const l = new LightModel();
    expect(l.dark).toBe(null);
    l.pushLux(0, 200);
    expect(l.dark).toBe(false);
    l.pushLux(1000, 2);
    expect(l.dark).toBe(false);
    l.pushLux(12000, 2);
    expect(l.dark).toBe(true);
    l.expire(60000);
    expect(l.dark).toBe(null);
  });

  it('mood by time, idleness, battery and light', () => {
    const min = 60 * 1000;
    expect(computeMood({ hour: 14, sinceInteractionMs: 0, batteryLow: false, dark: null })).toBe('neutral');
    expect(computeMood({ hour: 14, sinceInteractionMs: 20 * min, batteryLow: false, dark: null })).toBe('bored');
    expect(computeMood({ hour: 14, sinceInteractionMs: 0, batteryLow: true, dark: null })).toBe('sleepy');
    expect(computeMood({ hour: 1, sinceInteractionMs: 6 * min, batteryLow: false, dark: null })).toBe('sleepy');
    expect(computeMood({ hour: 1, sinceInteractionMs: 40 * min, batteryLow: false, dark: null })).toBe('sleeping');
    expect(computeMood({ hour: 15, sinceInteractionMs: 40 * min, batteryLow: false, dark: true })).toBe('sleeping');
  });
});
