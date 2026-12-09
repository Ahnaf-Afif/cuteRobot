import { FOCUS_CONFIG as C } from '../../config';
import type { PhonePolicy, SessionType, Settings } from '../settings';
import type { FocusState } from './detector';

export type Phase = 'calibrating' | 'focus' | 'break' | 'paused' | 'ended';
/** how the current moment counts */
export type Effective = 'focused' | 'distracted' | 'neutral';

export interface SessionOptions {
  type: SessionType;
  pomodoroFocusMs: number;
  breakMs: number;
  longBreakMs: number;
  longEvery: number;
  targetMs: number;
  phonePolicy: PhonePolicy;
  phoneAllowMs: number;
  /** 0 = no alerts at all */
  alertLevelMax: 0 | 1 | 2 | 3;
  level2AfterMs: number;
  level3AfterMs: number;
  awayNotifyAfterMs: number;
  milestones: boolean;
  /** previous best single-session focused time (0 = none yet) */
  personalBestMs: number;
  /** false = no camera: a plain timer, everything counts as focused */
  camera: boolean;
}

export function sessionOptions(s: Settings, personalBestMs: number, camera: boolean): SessionOptions {
  return {
    type: s.focusType,
    pomodoroFocusMs: s.pomodoroFocusMin * 60_000,
    breakMs: s.pomodoroBreakMin * 60_000,
    longBreakMs: s.pomodoroLongBreakMin * 60_000,
    longEvery: s.pomodoroLongEvery,
    targetMs: s.targetMin * 60_000,
    phonePolicy: s.phonePolicy,
    phoneAllowMs: s.phoneAllowMin * 60_000,
    alertLevelMax: s.alertLevelMax,
    level2AfterMs: s.alertLevel2Sec * 1000,
    level3AfterMs: s.alertLevel3Sec * 1000,
    awayNotifyAfterMs: s.awayNotifyMin * 60_000,
    milestones: s.milestones,
    personalBestMs,
    camera,
  };
}

export type SessionEvent =
  | { type: 'focusStart' }
  | { type: 'state'; state: FocusState; effective: Effective }
  | { type: 'alert'; level: 0 | 1 | 2 | 3; state: FocusState }
  | { type: 'awayNotify' }
  | { type: 'welcomeBack'; afterMs: number }
  | { type: 'phoneAsk' }
  | { type: 'phoneAskEnd' }
  | { type: 'phoneDown' }
  | { type: 'milestone'; minutes: number }
  | { type: 'personalBest' }
  | { type: 'targetReached' }
  | { type: 'encourage' }
  | { type: 'breakStart'; long: boolean; ms: number }
  | { type: 'breakEnd' }
  | { type: 'paused' }
  | { type: 'resumed' };

export interface SessionSummary {
  type: SessionType;
  /** performance.now() times */
  startedAt: number;
  endedAt: number;
  focusedMs: number;
  distractedMs: number;
  distractions: number;
  longestStreakMs: number;
  pausedMs: number;
  rounds: number;
}

/**
 * One study session: counts focused / distracted time from the detector
 * state, runs Pomodoro phases, escalates alerts, handles the phone question,
 * milestones and encouragement. Pure: time and detector state come in.
 */
export class FocusSession {
  phase: Phase = 'calibrating';
  focusedMs = 0;
  distractedMs = 0;
  distractions = 0;
  longestStreakMs = 0;
  streakMs = 0;
  pausedMs = 0;
  /** time in a grace period: becomes focused or distracted once decided */
  pendingMs = 0;
  effective: Effective = 'focused';
  state: FocusState = 'focused';
  alertLevel: 0 | 1 | 2 | 3 = 0;
  distractedSince = -1;
  phoneAsk = false;
  /** completed Pomodoro focus rounds */
  rounds = 0;
  /** time spent in the current Pomodoro focus round / break */
  phaseElapsedMs = 0;
  breakLenMs = 0;
  readonly startedAt: number;
  endedAt = -1;

  private last = -1;
  private resumeTo: Phase = 'focus';
  private phoneAllowedUntil = -1;
  private phoneNoUntil = -1;
  private milestoneIdx = 0;
  private pbDone = false;
  private targetDone = false;
  private notified = false;
  private nextEncourage: number;

  constructor(
    readonly opts: SessionOptions,
    now: number,
    private emit: (e: SessionEvent) => void,
    private rnd: () => number = Math.random,
  ) {
    this.startedAt = now;
    this.nextEncourage = this.encourageGap();
  }

  /** Calibration done: start counting. */
  startFocus(now: number) {
    if (this.phase !== 'calibrating') return;
    this.phase = 'focus';
    this.last = now;
    this.emit({ type: 'focusStart' });
  }

  get phaseRemainingMs(): number {
    if (this.phase === 'break') return Math.max(0, this.breakLenMs - this.phaseElapsedMs);
    if (this.opts.type === 'pomodoro') return Math.max(0, this.opts.pomodoroFocusMs - this.phaseElapsedMs);
    return 0;
  }

  get pausedFrom(): Phase { return this.resumeTo; }

  update(now: number, det: { state: FocusState; candidate: FocusState }) {
    let dt = this.last < 0 ? 0 : now - this.last;
    this.last = now;
    if (dt > C.maxStepMs || dt < 0) dt = 0; // hiccup (tab was asleep etc.)

    switch (this.phase) {
      case 'calibrating':
      case 'ended':
        return;
      case 'paused':
        this.pausedMs += dt;
        return;
      case 'break':
        this.phaseElapsedMs += dt;
        if (this.phaseElapsedMs >= this.breakLenMs) this.endBreak();
        return;
    }

    // ---- focus phase ----
    const camera = this.opts.camera;
    const state = camera ? det.state : 'focused';
    const candidate = camera ? det.candidate : 'focused';
    const eff = this.effectiveOf(state, now);
    const stateChanged = state !== this.state;
    this.state = state;

    if (eff !== this.effective) this.transition(eff, now);
    if (stateChanged || eff !== this.effective) {
      this.effective = eff;
      this.emit({ type: 'state', state, effective: eff });
    }

    if (eff === 'focused') {
      if (this.countsAsFocused(candidate, now)) {
        this.addFocused(dt + this.pendingMs);
        this.pendingMs = 0;
      } else this.pendingMs += dt;
    } else if (eff === 'distracted') {
      this.distractedMs += dt;
      this.escalate(now);
    }

    this.checkProgress(eff === 'focused' && this.countsAsFocused(candidate, now));

    if (this.opts.type === 'pomodoro') {
      this.phaseElapsedMs += dt;
      if (this.phaseElapsedMs >= this.opts.pomodoroFocusMs) this.startBreak();
    }
  }

  pause(_now: number) {
    if (this.phase !== 'focus' && this.phase !== 'break') return;
    this.resumeTo = this.phase;
    this.calmDown();
    this.phase = 'paused';
    this.emit({ type: 'paused' });
  }

  resume(now: number) {
    if (this.phase !== 'paused') return;
    this.phase = this.resumeTo;
    this.last = now;
    this.emit({ type: 'resumed' });
  }

  /** dev/testing: pretend more time was studied (triggers milestones on the next update) */
  debugAddFocused(ms: number) { if (this.phase === 'focus') this.addFocused(ms); }

  /** Pomodoro: end the break early. */
  skipBreak() { if (this.phase === 'break') this.endBreak(); }

  answerPhone(studying: boolean, now: number) {
    if (!this.phoneAsk) return;
    this.phoneAsk = false;
    this.emit({ type: 'phoneAskEnd' });
    if (studying) this.phoneAllowedUntil = now + this.opts.phoneAllowMs;
    else this.phoneNoUntil = now + C.phoneDownGraceMs;
  }

  finish(now: number): SessionSummary {
    if (this.phase === 'focus') { this.addFocused(this.pendingMs); this.pendingMs = 0; }
    this.longestStreakMs = Math.max(this.longestStreakMs, this.streakMs);
    if (this.phoneAsk) { this.phoneAsk = false; this.emit({ type: 'phoneAskEnd' }); }
    this.phase = 'ended';
    this.endedAt = now;
    return {
      type: this.opts.type,
      startedAt: this.startedAt,
      endedAt: now,
      focusedMs: this.focusedMs,
      distractedMs: this.distractedMs,
      distractions: this.distractions,
      longestStreakMs: this.longestStreakMs,
      pausedMs: this.pausedMs,
      rounds: this.rounds,
    };
  }

  // ---------------- internals ----------------

  /** would this detector state count as studying (no side effects)? */
  private countsAsFocused(s: FocusState, now: number) {
    if (s === 'focused') return true;
    if (s !== 'onPhone') return false;
    return this.opts.phonePolicy === 'allowed' || (this.opts.phonePolicy === 'ask' && now < this.phoneAllowedUntil);
  }

  private effectiveOf(state: FocusState, now: number): Effective {
    if (state !== 'onPhone') {
      // the phone is gone
      if (this.phoneAsk) {
        this.phoneAsk = false;
        this.emit({ type: 'phoneAskEnd' });
        if (state === 'focused') this.emit({ type: 'phoneDown' });
      }
      if (this.phoneNoUntil > 0) {
        this.phoneNoUntil = -1;
        if (state === 'focused') this.emit({ type: 'phoneDown' });
      }
      return state === 'focused' ? 'focused' : 'distracted';
    }
    switch (this.opts.phonePolicy) {
      case 'allowed': return 'focused';
      case 'distraction': return 'distracted';
    }
    // 'ask'
    if (this.phoneAllowedUntil > 0) {
      if (now < this.phoneAllowedUntil) return 'focused';
      this.phoneAllowedUntil = -1; // allowed time is over: ask again
    }
    if (this.phoneNoUntil > 0) return now < this.phoneNoUntil ? 'neutral' : 'distracted';
    if (!this.phoneAsk) {
      this.phoneAsk = true;
      this.emit({ type: 'phoneAsk' });
    }
    return 'neutral';
  }

  private transition(next: Effective, now: number) {
    const prev = this.effective;
    if (next === 'distracted') {
      this.distractions++;
      this.distractedMs += this.pendingMs;
      this.pendingMs = 0;
      this.endStreak();
      this.distractedSince = now;
      this.notified = false;
      this.alertLevel = 0;
      return;
    }
    if (prev === 'distracted') {
      const afterMs = now - this.distractedSince;
      this.distractedSince = -1;
      if (this.alertLevel > 0) { this.alertLevel = 0; this.emit({ type: 'alert', level: 0, state: this.state }); }
      if (next === 'focused') this.emit({ type: 'welcomeBack', afterMs });
    }
    if (next === 'neutral') { this.addFocused(this.pendingMs); this.pendingMs = 0; }
  }

  private escalate(now: number) {
    if (this.opts.alertLevelMax === 0 || this.distractedSince < 0) return;
    const forMs = now - this.distractedSince;
    let lvl: 1 | 2 | 3 = 1;
    // the user got up: stay gentle (level 1), one notification if it gets long
    if (this.state !== 'away') {
      if (forMs >= this.opts.level2AfterMs) lvl = 2;
      if (forMs >= this.opts.level2AfterMs + this.opts.level3AfterMs) lvl = 3;
    } else if (!this.notified && forMs >= this.opts.awayNotifyAfterMs) {
      this.notified = true;
      this.emit({ type: 'awayNotify' });
    }
    const capped = Math.min(lvl, this.opts.alertLevelMax) as 1 | 2 | 3;
    if (capped > this.alertLevel) {
      this.alertLevel = capped;
      this.emit({ type: 'alert', level: capped, state: this.state });
    }
  }

  private addFocused(ms: number) {
    if (ms <= 0) return;
    this.focusedMs += ms;
    this.streakMs += ms;
  }

  private endStreak() {
    this.longestStreakMs = Math.max(this.longestStreakMs, this.streakMs);
    this.streakMs = 0;
    this.nextEncourage = this.encourageGap();
  }

  private checkProgress(steady: boolean) {
    const o = this.opts;
    let celebrated = false;
    if (o.milestones && !this.pbDone && o.personalBestMs >= C.personalBestMinMs && this.focusedMs > o.personalBestMs) {
      this.pbDone = true;
      celebrated = true;
      this.emit({ type: 'personalBest' });
    }
    if (o.type === 'target' && !this.targetDone && this.focusedMs >= o.targetMs) {
      this.targetDone = true;
      celebrated = true;
      this.emit({ type: 'targetReached' });
    }
    if (o.milestones) {
      while (this.focusedMs >= milestoneMin(this.milestoneIdx) * 60_000) {
        const m = milestoneMin(this.milestoneIdx++);
        if (!celebrated) { celebrated = true; this.emit({ type: 'milestone', minutes: m }); }
      }
    }
    if (steady && !celebrated && this.streakMs >= this.nextEncourage) {
      this.nextEncourage = this.streakMs + this.encourageGap();
      this.emit({ type: 'encourage' });
    }
  }

  private encourageGap() {
    return C.encourageMinMs + (C.encourageMaxMs - C.encourageMinMs) * this.rnd();
  }

  /** leave a distraction / ask without counting it (pause, break) */
  private calmDown() {
    this.addFocused(this.pendingMs);
    this.pendingMs = 0;
    if (this.effective === 'distracted') this.endStreak();
    if (this.alertLevel > 0) { this.alertLevel = 0; this.emit({ type: 'alert', level: 0, state: this.state }); }
    if (this.phoneAsk) { this.phoneAsk = false; this.emit({ type: 'phoneAskEnd' }); }
    this.phoneNoUntil = -1;
    this.effective = 'focused';
    this.state = 'focused';
    this.distractedSince = -1;
  }

  private startBreak() {
    this.rounds++;
    this.calmDown();
    this.endStreak();
    const long = this.rounds % this.opts.longEvery === 0;
    this.breakLenMs = long ? this.opts.longBreakMs : this.opts.breakMs;
    this.phaseElapsedMs = 0;
    this.phase = 'break';
    this.emit({ type: 'breakStart', long, ms: this.breakLenMs });
  }

  private endBreak() {
    this.phase = 'focus';
    this.phaseElapsedMs = 0;
    this.emit({ type: 'breakEnd' });
  }
}

/** i-th milestone in minutes; after the configured list, every hour */
export function milestoneMin(i: number): number {
  const L = C.milestonesMin;
  if (i < L.length) return L[i];
  return L[L.length - 1] + 60 * (i - L.length + 1);
}
