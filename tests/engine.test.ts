import { describe, expect, it } from 'vitest';
import { Behavior } from '../src/core/behavior/behavior';
import { EyeEngine } from '../src/core/eyes/engine';
import { EXPRESSION_NAMES, presetFace } from '../src/core/eyes/expressions';
import { Drift, effectiveBrightness, isNightHour } from '../src/core/drift';
import { computeLayout } from '../src/core/layout';

const run = (e: EyeEngine, sec: number) => { for (let i = 0; i < sec * 60; i++) e.update(1 / 60); };

describe('eye engine', () => {
  it('has all required expressions', () => {
    const required = ['neutral', 'blink', 'doubleBlink', 'happy', 'veryHappy', 'love', 'excited', 'surprised',
      'curious', 'skeptical', 'annoyed', 'angry', 'sad', 'worried', 'sleepy', 'sleeping', 'yawn', 'dizzy',
      'winkLeft', 'winkRight', 'squint', 'bored', 'searching', 'focused', 'proud', 'pleading', 'crossEyed'];
    for (const r of required) expect(EXPRESSION_NAMES).toContain(r);
  });

  it('tweens smoothly towards a preset and settles', () => {
    const e = new EyeEngine();
    e.setExpression('angry');
    e.update(1 / 60);
    const early = e.output.left.lid;
    expect(early).toBeGreaterThan(0);
    expect(early).toBeLessThan(0.2); // not a jump
    run(e, 2);
    expect(e.output.left.lid).toBeCloseTo(presetFace('angry').left.lid, 2);
  });

  it('produces finite params for every expression, frame by frame', () => {
    const e = new EyeEngine();
    for (const n of EXPRESSION_NAMES) {
      e.setExpression(n);
      for (let i = 0; i < 40; i++) {
        e.update(1 / 60);
        for (const eye of [e.output.left, e.output.right]) {
          for (const v of Object.values(eye)) expect(Number.isFinite(v)).toBe(true);
          expect(eye.h).toBeGreaterThan(0);
        }
      }
    }
  });

  it('blink closes then reopens the eyes', () => {
    const e = new EyeEngine();
    run(e, 0.5);
    const open = e.output.left.h;
    e.blink();
    let minH = open;
    for (let i = 0; i < 20; i++) { e.update(1 / 60); minH = Math.min(minH, e.output.left.h); }
    expect(minH).toBeLessThan(open * 0.3);
    run(e, 0.5);
    expect(e.output.left.h).toBeCloseTo(open, 2);
  });

  it('survives a long frame hitch', () => {
    const e = new EyeEngine();
    e.setExpression('surprised');
    e.update(5);
    expect(Number.isFinite(e.output.left.w)).toBe(true);
  });
});

describe('behavior priority', () => {
  it('reaction beats focus beats idle mood, and expires back', () => {
    const e = new EyeEngine();
    const b = new Behavior(e, { random: () => 0.5 });
    b.playfulness = 0;
    b.start(0);
    b.request('focus', 'focused');
    b.update(10);
    expect(e.expressionName).toBe('focused');
    b.request('reaction', 'happy', 500);
    b.update(20);
    expect(e.expressionName).toBe('happy');
    b.update(600);
    expect(e.expressionName).toBe('focused');
    b.clear('focus');
    b.update(700);
    expect(e.expressionName).toBe('neutral');
  });

  it('plays scripted steps in order and ends', () => {
    const e = new EyeEngine();
    const b = new Behavior(e, { random: () => 0.5 });
    b.playfulness = 0;
    b.start(0);
    b.play([{ ms: 100, expr: 'sleepy' }, { ms: 100, expr: 'surprised' }]);
    b.update(1);
    expect(e.expressionName).toBe('sleepy');
    b.update(150);
    expect(e.expressionName).toBe('surprised');
    b.update(260);
    expect(e.expressionName).toBe('neutral');
    expect(b.scriptRunning).toBe(false);
  });

  it('idle mischief happens when playful and nothing else is going on', () => {
    const e = new EyeEngine();
    let seed = 1;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const b = new Behavior(e, { random: rnd });
    b.playfulness = 3;
    b.start(0);
    const seen = new Set<string>();
    for (let t = 0; t < 10 * 60 * 1000; t += 50) { b.update(t); seen.add(e.expressionName); }
    expect(seen.size).toBeGreaterThan(2);
  });
});

describe('drift and night', () => {
  it('stays within a few pixels', () => {
    const d = new Drift(() => 0.99);
    for (let t = 0; t < 60 * 60 * 1000; t += 1000) {
      const o = d.update(t, true);
      expect(Math.hypot(o.x, o.y)).toBeLessThanOrEqual(10.01);
    }
    expect(d.update(0, false)).toEqual({ x: 0, y: 0 });
  });
  it('night hours wrap midnight', () => {
    expect(isNightHour(23)).toBe(true);
    expect(isNightHour(3)).toBe(true);
    expect(isNightHour(12)).toBe(false);
    expect(effectiveBrightness({ brightness: 1, nightMode: 'auto', nightBrightness: 0.3 }, 23).value).toBe(0.3);
    expect(effectiveBrightness({ brightness: 1, nightMode: 'off', nightBrightness: 0.3 }, 23).value).toBe(1);
  });
});

describe('layout', () => {
  it('fits eyes on tablet landscape and phone portrait', () => {
    for (const [w, h] of [[1280, 800], [400, 860], [860, 400]]) {
      for (const m of ['eyesClock', 'clockFocus', 'eyesOnly'] as const) {
        const l = computeLayout(w, h, m);
        expect(l.unit * 2.4).toBeLessThanOrEqual(w);
        expect(l.eyeCy - l.unit * 0.65).toBeGreaterThan(0);
        if (l.clock.show) expect(l.clock.cy).toBeGreaterThan(l.eyeCy + l.unit * 0.5);
      }
    }
  });
});
