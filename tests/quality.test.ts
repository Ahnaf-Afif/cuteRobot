import { describe, expect, it } from 'vitest';
import { QUALITY_CONFIG } from '../src/config';
import { FrameLimiter, QualityGovernor } from '../src/core/quality';

/** run the governor at a steady frame rate for `sec` seconds */
function run(g: QualityGovernor, fps: number, sec: number, start: number, economy = false) {
  const dt = 1000 / fps;
  let t = start;
  const end = start + sec * 1000;
  while (t < end) { t += dt; g.frame(t, dt, economy); }
  return t;
}

describe('FrameLimiter', () => {
  it('draws every other frame on a 120 Hz screen with a 60 fps cap', () => {
    const f = new FrameLimiter();
    let drawn = 0;
    for (let i = 0; i < 120; i++) if (f.shouldDraw(i * (1000 / 120), 60)) drawn++;
    expect(drawn).toBe(60);
  });

  it('draws every frame on a 60 Hz screen', () => {
    const f = new FrameLimiter();
    let drawn = 0;
    for (let i = 0; i < 60; i++) if (f.shouldDraw(i * (1000 / 60), 60)) drawn++;
    expect(drawn).toBe(60);
  });

  it('30 fps cap on 60 Hz', () => {
    const f = new FrameLimiter();
    let drawn = 0;
    for (let i = 0; i < 60; i++) if (f.shouldDraw(i * (1000 / 60), 30)) drawn++;
    expect(drawn).toBe(30);
  });
});

describe('QualityGovernor', () => {
  it('stays at full quality when frames are smooth', () => {
    const g = new QualityGovernor();
    run(g, 60, 30, 0);
    expect(g.tier).toBe(0);
    expect(g.glowScale).toBe(1);
  });

  it('lowers quality step by step when slow, then recovers after a long good stretch', () => {
    const g = new QualityGovernor();
    let t = run(g, 40, 5, 0);
    expect(g.tier).toBe(1);
    expect(g.glowScale).toBe(QUALITY_CONFIG.tier1Glow);
    t = run(g, 40, 5, t);
    expect(g.tier).toBe(2);
    expect(g.targetFps(false)).toBe(QUALITY_CONFIG.economyFps);
    // at tier 2 the cap is 30: a steady 30 is "good"; going up needs a longer stretch after each drop
    const needSec = (QUALITY_CONFIG.upWindows * 4 * QUALITY_CONFIG.windowMs) / 1000;
    const from = t;
    const dt = 1000 / 30;
    while (g.tier === 2 && t - from < needSec * 2000) { t += dt; g.frame(t, dt, false); }
    expect(g.tier).toBe(1);
    const tookSec = (t - from) / 1000;
    expect(tookSec).toBeGreaterThan(needSec * 0.9);
    expect(tookSec).toBeLessThan(needSec * 1.2);
  });

  it('battery saver: 30 fps is expected, not a reason to drop quality', () => {
    const g = new QualityGovernor();
    run(g, 30, 30, 0, true);
    expect(g.tier).toBe(0);
    expect(g.targetFps(true)).toBe(QUALITY_CONFIG.economyFps);
  });

  it('ignores long pauses (tab hidden)', () => {
    const g = new QualityGovernor();
    let t = run(g, 60, 3, 0);
    t += 5000;
    g.frame(t, 5000, false);
    run(g, 60, 10, t);
    expect(g.tier).toBe(0);
  });
});
