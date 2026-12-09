// Frame-rate cap and automatic quality steps (pure; no DOM).
//  tier 0: full quality
//  tier 1: smaller glow
//  tier 2: no glow and the economy frame rate
// The governor lowers the tier when frames are too slow for a while, and
// carefully tries a higher tier again after a longer good stretch.
import { QUALITY_CONFIG } from '../config';

type QualityConfig = typeof QUALITY_CONFIG;

/** Decides whether a requestAnimationFrame callback should draw (frame cap). */
export class FrameLimiter {
  private lastDraw = -Infinity;

  /** half a 120 Hz frame of tolerance, so a 60 fps cap draws on every other vsync */
  constructor(private slackMs = 4) {}

  shouldDraw(now: number, fps: number): boolean {
    const interval = 1000 / fps;
    if (now - this.lastDraw >= interval - this.slackMs) {
      this.lastDraw = now;
      return true;
    }
    return false;
  }
}

export class QualityGovernor {
  tier: 0 | 1 | 2 = 0;
  /** measured frames per second in the last window */
  fps = 0;
  private winStart = -1;
  private frames = 0;
  private slow = 0;
  private good = 0;
  private upNeeded: number;

  constructor(private cfg: QualityConfig = QUALITY_CONFIG) {
    this.upNeeded = cfg.upWindows;
  }

  /** the frame rate to aim for, given the tier and the battery-saver state */
  targetFps(economy: boolean) {
    return economy || this.tier === 2 ? this.cfg.economyFps : this.cfg.maxFps;
  }

  /** glow strength multiplier for the current tier (0 = no glow) */
  get glowScale() {
    return this.tier === 0 ? 1 : this.tier === 1 ? this.cfg.tier1Glow : 0;
  }

  /** Call once per drawn frame. dtMs = time since the previous drawn frame. */
  frame(now: number, dtMs: number, economy: boolean) {
    if (dtMs > this.cfg.ignoreFrameMs) { this.winStart = now; this.frames = 0; return; } // tab was hidden etc.
    if (this.winStart < 0) { this.winStart = now; this.frames = 0; return; }
    this.frames++;
    const elapsed = now - this.winStart;
    if (elapsed < this.cfg.windowMs) return;
    this.fps = (this.frames * 1000) / elapsed;
    this.winStart = now;
    this.frames = 0;
    // in battery saver the cap is the point, not a sign of a slow device: no judgement
    if (economy) { this.slow = 0; this.good = 0; return; }
    const target = this.targetFps(economy);
    if (this.fps < target * this.cfg.slowShare) {
      this.good = 0;
      if (++this.slow >= this.cfg.downWindows && this.tier < 2) {
        this.tier = (this.tier + 1) as 1 | 2;
        this.slow = 0;
        // each drop makes the next attempt to go back up wait longer
        this.upNeeded = Math.min(this.cfg.maxUpWindows, this.upNeeded * 2);
      }
    } else if (this.fps >= target * this.cfg.goodShare) {
      this.slow = 0;
      if (++this.good >= this.upNeeded && this.tier > 0 && !economy) {
        this.tier = (this.tier - 1) as 0 | 1;
        this.good = 0;
      }
    } else {
      this.slow = 0;
      this.good = 0;
    }
  }
}
