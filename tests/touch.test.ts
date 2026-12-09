import { describe, expect, it } from 'vitest';
import { Behavior } from '../src/core/behavior/behavior';
import { Reactions } from '../src/core/behavior/reactions';
import { EyeEngine } from '../src/core/eyes/engine';
import { TouchInterpreter, type TouchGesture } from '../src/core/input/touch';

function setup() {
  const events: TouchGesture[] = [];
  const ti = new TouchInterpreter((g) => events.push(g), () => ({ w: 1280, h: 800 }));
  const types = () => events.map((e) => e.type);
  return { ti, events, types };
}

function tapAt(ti: TouchInterpreter, x: number, y: number, t: number, id = 1) {
  ti.pointerDown(id, x, y, t);
  ti.pointerUp(id, x, y, t + 60);
}

describe('touch gestures', () => {
  it('tap, then double tap', () => {
    const { ti, types } = setup();
    tapAt(ti, 600, 300, 0);
    expect(types()).toEqual(['tap']);
    tapAt(ti, 605, 302, 200);
    expect(types()).toEqual(['tap', 'doubleTap']);
    tapAt(ti, 600, 300, 2000);
    expect(types()).toEqual(['tap', 'doubleTap', 'tap']);
  });

  it('corner tap is a UI gesture, not a robot tap', () => {
    const { ti, types } = setup();
    tapAt(ti, 20, 20, 0);
    tapAt(ti, 1270, 790, 1000);
    expect(types()).toEqual(['corner', 'corner']);
  });

  it('two-finger tap', () => {
    const { ti, types } = setup();
    ti.pointerDown(1, 500, 400, 0);
    ti.pointerDown(2, 700, 400, 20);
    ti.pointerUp(1, 500, 400, 120);
    ti.pointerUp(2, 700, 400, 130);
    expect(types()).toEqual(['twoFingerTap']);
  });

  it('quick vertical swipe switches layout', () => {
    const { ti, events } = setup();
    ti.pointerDown(1, 600, 600, 0);
    ti.pointerMove(1, 600, 500, 80);
    ti.pointerMove(1, 600, 400, 160);
    ti.pointerUp(1, 600, 380, 200);
    expect(events.at(-1)).toEqual({ type: 'swipe', dir: 'up' });
  });

  it('dragging follows the finger and releases', () => {
    const { ti, types } = setup();
    ti.pointerDown(1, 600, 400, 0);
    for (let i = 1; i <= 10; i++) { ti.pointerMove(1, 600 + i * 20, 400, i * 30); ti.tick(i * 30); }
    ti.pointerUp(1, 800, 400, 2000);
    expect(types().filter((x) => x === 'follow').length).toBeGreaterThan(5);
    expect(types().at(-1)).toBe('release');
    expect(types()).not.toContain('tap');
  });

  it('holding still → petting, seconds accumulate', () => {
    const { ti, events, types } = setup();
    ti.pointerDown(1, 600, 400, 0);
    for (let t = 16; t <= 4000; t += 16) ti.tick(t);
    expect(types()).toContain('petStart');
    const pets = events.filter((e) => e.type === 'pet') as { type: 'pet'; sec: number }[];
    expect(pets.at(-1)!.sec).toBeGreaterThan(3);
    ti.pointerUp(1, 600, 400, 4010);
    expect(events.at(-1)).toEqual({ type: 'release', petted: true });
  });
});

describe('touch safety', () => {
  it('cancelAll ends a stuck petting gesture with a release', () => {
    const { ti, types } = setup();
    ti.pointerDown(1, 600, 400, 0);
    for (let t = 16; t <= 1000; t += 16) ti.tick(t);
    ti.cancelAll();
    expect(types().at(-1)).toBe('release');
    expect(ti.holding).toBe(false);
  });
});

describe('touch reactions', () => {
  function rig() {
    const e = new EyeEngine();
    const b = new Behavior(e, { random: () => 0.5 });
    b.playfulness = 0;
    b.start(0);
    const r = new Reactions(b, e, { toGaze: () => ({ x: 0.5, y: 0 }), onEye: (x) => x < 700 });
    return { e, b, r };
  }

  it('escalates pokes: annoyed → angry → ignoring → forgives', () => {
    const { e, b, r } = rig();
    let t = 1000;
    const poke = () => { r.touch({ type: 'tap', x: 900, y: 300 }, t); b.update(t); t += 250; };
    poke(); poke(); poke();
    expect(e.expressionName).toBe('annoyed');
    poke(); poke();
    expect(e.expressionName).toBe('angry');
    poke(); poke();
    expect(r.ignoring).toBe(true);
    // sulking for a while, then forgiving
    for (let i = 0; i < 60; i++) { t += 100; r.update(t); b.update(t); }
    expect(r.ignoring).toBe(false);
    for (let i = 0; i < 30; i++) { t += 100; r.update(t); b.update(t); }
    expect(e.expressionName).toBe('neutral');
  });

  it('petting: squint, then love after a few seconds', () => {
    const { e, b, r } = rig();
    r.touch({ type: 'petStart' }, 0);
    b.update(10);
    expect(e.expressionName).toBe('squint');
    r.touch({ type: 'pet', sec: 3.2 }, 3200);
    b.update(3200);
    expect(e.expressionName).toBe('love');
  });

  it('separate taps spread out in time are not pokes', () => {
    const { e, b, r } = rig();
    for (const [t, type] of [[1000, 'tap'], [2500, 'tap'], [4000, 'tap'], [4200, 'doubleTap']] as const) {
      b.update(t);
      r.touch({ type, x: 900, y: 300 }, t);
    }
    b.update(4210);
    expect(e.expressionName).toBe('veryHappy');
  });

  it('double tap → very happy', () => {
    const { e, b, r } = rig();
    r.touch({ type: 'doubleTap', x: 900, y: 300 }, 100);
    b.update(110);
    expect(e.expressionName).toBe('veryHappy');
  });

  it('a touch wakes a sleeping robot', () => {
    const { e, b, r } = rig();
    b.baseMood = 'sleeping';
    b.update(10);
    expect(e.expressionName).toBe('sleeping');
    r.touch({ type: 'tap', x: 900, y: 300 }, 20);
    b.update(30);
    expect(e.expressionName).toBe('surprised');
  });
});
