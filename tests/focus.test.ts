import { describe, expect, it } from 'vitest';
import { FOCUS_CONFIG as C } from '../src/config';
import { Calibrator } from '../src/core/focus/calibration';
import { FocusDetector, type FocusState } from '../src/core/focus/detector';
import { HistoryStore } from '../src/core/focus/history';
import { MESSAGE_POOLS, MessagePicker, summaryKind } from '../src/core/focus/messages';
import { FocusSession, milestoneMin, sessionOptions, type SessionEvent } from '../src/core/focus/session';
import { DEFAULT_SETTINGS, type StorageLike } from '../src/core/settings';
import { formatDuration, formatTimer } from '../src/core/time/format';
import type { FaceObservation, VisionResult } from '../src/core/vision/types';

const face = (o: Partial<FaceObservation> = {}): FaceObservation => ({
  cx: 0.5, cy: 0.45, w: 0.25, h: 0.3, yaw: 0, pitch: 0, roll: 0, eyesClosed: 0.1, smile: 0, lookDown: 0.6, ...o,
});
const res = (t: number, f: FaceObservation | null, extra: Partial<VisionResult> = {}): VisionResult =>
  ({ t, face: f, brightness: 0.5, inferMs: 10, ...extra });

const STEP = 125; // 8 fps

function rig(sensitivity: 'relaxed' | 'normal' | 'strict' = 'normal', graceSec = 20) {
  const changes: [FocusState, FocusState][] = [];
  const d = new FocusDetector({ sensitivity, graceSec }, (s, p) => changes.push([s, p]));
  const cal = new Calibrator();
  for (let i = 0; i < 20; i++) cal.push(face({ pitch: 10 + (i % 3) }));
  d.setBaseline(cal.result());
  return { d, changes };
}

/** feed `f` for `ms` starting at `t`; returns the end time */
function feed(d: FocusDetector, t: number, ms: number, f: FaceObservation | null, extra: Partial<VisionResult> = {}) {
  const end = t + ms;
  for (; t < end; t += STEP) { d.push(res(t, f, extra)); d.update(t); }
  return t;
}

describe('calibration', () => {
  it('needs enough faces and uses medians', () => {
    const c = new Calibrator();
    c.push(null);
    for (let i = 0; i < 5; i++) c.push(face({ yaw: 5 }));
    expect(c.result()).toBe(null);
    for (let i = 0; i < 10; i++) c.push(face({ yaw: 5, pitch: 12 }));
    c.push(face({ yaw: 80 })); // outlier
    const b = c.result()!;
    expect(b.yaw).toBe(5);
    expect(b.samples).toBe(16);
  });
});

describe('focus detector', () => {
  it('looking down at a book still counts as focused', () => {
    const { d } = rig();
    feed(d, 0, 60_000, face({ pitch: 10 + 35 * C.pitchDownSign, cy: 0.55 }));
    expect(d.state).toBe('focused');
  });

  it('away only after the grace period', () => {
    const { d, changes } = rig();
    let t = feed(d, 0, 5000, face());
    t = feed(d, t, 15_000, null);
    expect(d.state).toBe('focused');
    t = feed(d, t, 6000, null);
    expect(d.state).toBe('away');
    expect(changes.at(-1)).toEqual(['away', 'focused']);
    // back: needs ~1.5 s of focused frames
    t = feed(d, t, 1000, face());
    expect(d.state).toBe('away');
    feed(d, t, 1000, face());
    expect(d.state).toBe('focused');
  });

  it('short gaps (missed frames) never trigger away', () => {
    const { d } = rig();
    let t = 0;
    for (let i = 0; i < 40; i++) { t = feed(d, t, 3000, null); t = feed(d, t, 2000, face()); }
    expect(d.state).toBe('focused');
  });

  it('looking far to the side → lookingAway after grace', () => {
    const { d } = rig();
    let t = feed(d, 0, 2000, face());
    t = feed(d, t, 19_000, face({ yaw: 60 }));
    expect(d.state).toBe('focused');
    feed(d, t, 2000, face({ yaw: 60 }));
    expect(d.state).toBe('lookingAway');
  });

  it('just sitting and looking at the screen (not the book) → idle after its grace', () => {
    const { d } = rig();
    const staring = face({ pitch: 3, lookDown: 0.15 });
    let t = feed(d, 0, 2000, face());
    t = feed(d, t, C.graceIdleMs - 2000, staring);
    expect(d.state).toBe('focused');
    t = feed(d, t, 4000, staring);
    expect(d.state).toBe('idle');
    // back to the book → focused again
    feed(d, t, 3000, face());
    expect(d.state).toBe('focused');
  });

  it('reading: head tilted down or eyes down is never idle', () => {
    const { d } = rig();
    let t = feed(d, 0, 60_000, face({ pitch: 20, lookDown: 0.1 }));
    expect(d.state).toBe('focused');
    t = feed(d, t, 60_000, face({ pitch: 2, lookDown: 0.7 }));
    expect(d.state).toBe('focused');
  });

  it('short looks at the robot while reading do not add up to idle', () => {
    const { d } = rig();
    let t = 0;
    for (let i = 0; i < 20; i++) { t = feed(d, t, 10_000, face({ pitch: 3, lookDown: 0.15 })); t = feed(d, t, 4000, face()); }
    expect(d.state).toBe('focused');
  });

  it('idle check can be switched off', () => {
    const d = new FocusDetector({ sensitivity: 'normal', graceSec: 20, idleCheck: false });
    feed(d, 0, 120_000, face({ pitch: 3, lookDown: 0.15 }));
    expect(d.state).toBe('focused');
  });

  it('sensitivity scales the grace period', () => {
    const strict = rig('strict').d;
    feed(strict, 0, 13_000, null);
    expect(strict.state).toBe('away');
    const relaxed = rig('relaxed').d;
    feed(relaxed, 0, 25_000, null);
    expect(relaxed.state).toBe('focused');
  });

  it('phone needs several consecutive detections', () => {
    const { d } = rig();
    const phone = { score: 0.8, x: 0.4, y: 0.6, w: 0.2, h: 0.2 };
    let t = 0;
    // one false detection: nothing
    d.push(res(t, face(), { phone })); t += 1000;
    d.push(res(t, face(), { phone: null })); t += 1000;
    t = feed(d, t, 3000, face());
    expect(d.phoneActive).toBe(false);
    for (let i = 0; i < 12; i++) { d.push(res(t, face(), { phone })); d.update(t); t += 1000; }
    expect(d.phoneActive).toBe(true);
    expect(d.state).toBe('onPhone');
  });

  it('eyes closed for a long time → drowsy', () => {
    const { d } = rig();
    let t = feed(d, 0, 2000, face());
    t = feed(d, t, C.drowsyClosedMs + C.graceDrowsyMs + 500, face({ eyesClosed: 0.9 }));
    expect(d.state).toBe('drowsy');
    feed(d, t, 2000, face());
    expect(d.state).toBe('focused');
  });

  it('normal blinks are not drowsy', () => {
    const { d } = rig();
    let t = 0;
    for (let i = 0; i < 30; i++) { t = feed(d, t, 3000, face()); t = feed(d, t, 250, face({ eyesClosed: 0.95 })); }
    expect(d.state).toBe('focused');
  });

  it('dark or partial face keeps the last state (uncertain)', () => {
    const { d } = rig();
    let t = feed(d, 0, 2000, face());
    t = feed(d, t, 40_000, face({ yaw: 70 }), { brightness: 0.02 });
    expect(d.uncertain).toBe('dark');
    expect(d.state).toBe('focused');
    feed(d, t, 40_000, face({ cx: 0.05, yaw: 70 }));
    expect(d.uncertain).toBe('partial');
    expect(d.state).toBe('focused');
  });

  it('face lost while looking far down (notebook) is not away right away', () => {
    const { d } = rig();
    let t = feed(d, 0, 2000, face({ pitch: 10 + 30 * C.pitchDownSign }));
    t = feed(d, t, 60_000, null);
    expect(d.state).toBe('focused');
    feed(d, t, C.lostWhileDownMs, null);
    expect(d.state).toBe('away');
  });

  it('without a baseline it calibrates itself from the first faces', () => {
    const d = new FocusDetector({ sensitivity: 'normal', graceSec: 20 });
    d.setBaseline(null);
    feed(d, 0, 3000, face({ yaw: 20 }));
    expect(d.baseline?.yaw).toBe(20);
  });
});

describe('focus session', () => {
  function srig(patch: Partial<typeof DEFAULT_SETTINGS> = {}, best = 0, camera = true) {
    const events: SessionEvent[] = [];
    const s = new FocusSession(sessionOptions({ ...DEFAULT_SETTINGS, ...patch }, best, camera), 0, (e) => events.push(e), () => 0.5);
    s.startFocus(0);
    const run = (from: number, ms: number, state: FocusState, candidate: FocusState = state) => {
      let t = from;
      for (; t < from + ms; t += 100) s.update(t, { state, candidate });
      return t;
    };
    return { s, events, run, types: () => events.map((e) => e.type) };
  }

  it('counts focused time; grace time is settled once decided', () => {
    const { s, run } = srig();
    let t = run(0, 60_000, 'focused');
    expect(Math.round(s.focusedMs / 1000)).toBe(60);
    // 20 s of grace (detector still says focused), then away for 30 s
    t = run(t, 20_000, 'focused', 'away');
    expect(Math.round(s.pendingMs / 1000)).toBe(20);
    t = run(t, 30_000, 'away');
    expect(s.distractions).toBe(1);
    expect(Math.round(s.distractedMs / 1000)).toBe(50);
    expect(Math.round(s.focusedMs / 1000)).toBe(60);
    // grace that ends in focus counts as focused
    t = run(t, 5_000, 'focused');
    t = run(t, 10_000, 'focused', 'lookingAway');
    run(t, 1000, 'focused');
    expect(Math.round(s.focusedMs / 1000)).toBe(76);
    expect(s.longestStreakMs).toBeGreaterThanOrEqual(59_800);
  });

  it('escalates 1 → 2 → 3 and welcomes the user back', () => {
    const { s, events, run } = srig();
    let t = run(0, 1000, 'focused');
    t = run(t, 200_000, 'lookingAway');
    const levels = events.filter((e) => e.type === 'alert').map((e) => (e as { level: number }).level);
    expect(levels).toEqual([1, 2, 3]);
    run(t, 500, 'focused');
    expect(events.some((e) => e.type === 'welcomeBack')).toBe(true);
    expect(s.alertLevel).toBe(0);
  });

  it('away stays at level 1, then one notification', () => {
    const { events, run } = srig({ awayNotifyMin: 5 });
    run(0, 6 * 60_000, 'away');
    const levels = events.filter((e) => e.type === 'alert').map((e) => (e as { level: number }).level);
    expect(levels).toEqual([1]);
    expect(events.filter((e) => e.type === 'awayNotify').length).toBe(1);
  });

  it('alert level is capped by the setting (0 = off)', () => {
    const off = srig({ alertLevelMax: 0 });
    off.run(0, 300_000, 'lookingAway');
    expect(off.events.some((e) => e.type === 'alert')).toBe(false);
    const one = srig({ alertLevelMax: 1 });
    one.run(0, 300_000, 'lookingAway');
    expect(one.s.alertLevel).toBe(1);
  });

  it('phone policy "ask": question, yes → allowed for a while, then asks again', () => {
    const { s, run, types } = srig({ phonePolicy: 'ask', phoneAllowMin: 15 });
    let t = run(0, 2000, 'onPhone');
    expect(s.phoneAsk).toBe(true);
    expect(s.effective).toBe('neutral');
    s.answerPhone(true, t);
    t = run(t, 10 * 60_000, 'onPhone');
    expect(s.effective).toBe('focused');
    expect(s.distractions).toBe(0);
    run(t, 6 * 60_000, 'onPhone');
    expect(types().filter((x) => x === 'phoneAsk').length).toBe(2);
  });

  it('phone "no, putting it down": no penalty, cheer when it is gone', () => {
    const { s, run, types } = srig();
    let t = run(0, 2000, 'onPhone');
    s.answerPhone(false, t);
    t = run(t, 10_000, 'onPhone');
    expect(s.distractions).toBe(0);
    run(t, 1000, 'focused');
    expect(types()).toContain('phoneDown');
  });

  it('phone policies "allowed" and "distraction"', () => {
    const a = srig({ phonePolicy: 'allowed' });
    a.run(0, 60_000, 'onPhone');
    expect(a.s.distractions).toBe(0);
    expect(a.s.focusedMs).toBeGreaterThan(59_000);
    const d = srig({ phonePolicy: 'distraction' });
    d.run(0, 60_000, 'onPhone');
    expect(d.s.distractions).toBe(1);
  });

  it('pause counts nothing and clears alerts', () => {
    const { s, run } = srig();
    let t = run(0, 100_000, 'away');
    s.pause(t);
    expect(s.alertLevel).toBe(0);
    t = run(t, 600_000, 'away');
    expect(Math.round(s.pausedMs / 1000)).toBe(600);
    expect(Math.round(s.distractedMs / 1000)).toBe(100);
    s.resume(t);
    run(t, 10_000, 'focused');
    expect(s.phase).toBe('focus');
  });

  it('pomodoro: focus → break → focus, long break after N rounds', () => {
    const { s, events, run } = srig({ focusType: 'pomodoro', pomodoroFocusMin: 25, pomodoroBreakMin: 5, pomodoroLongEvery: 2, pomodoroLongBreakMin: 15 });
    let t = run(0, 25 * 60_000 + 200, 'focused');
    expect(s.phase).toBe('break');
    t = run(t, 4.5 * 60_000, 'away'); // away during the break is fine
    expect(s.phase).toBe('break');
    t = run(t, 60_000, 'focused');
    expect(s.phase).toBe('focus');
    expect(s.distractions).toBe(0);
    run(t, 25 * 60_000 + 200, 'focused');
    const breaks = events.filter((e) => e.type === 'breakStart') as { long: boolean }[];
    expect(breaks.map((b) => b.long)).toEqual([false, true]);
  });

  it('milestones, personal best and target', () => {
    const { types } = (() => {
      const r = srig({ focusType: 'target', targetMin: 30 }, 20 * 60_000);
      r.run(0, 31 * 60_000, 'focused');
      return r;
    })();
    expect(types()).toContain('personalBest');
    expect(types()).toContain('targetReached');
    expect(types()).toContain('milestone');
    expect(milestoneMin(0)).toBe(15);
    expect(milestoneMin(C.milestonesMin.length)).toBe(C.milestonesMin.at(-1)! + 60);
  });

  it('gentle encouragement while focused', () => {
    const { types, run } = srig({ milestones: false });
    run(0, 20 * 60_000, 'focused');
    expect(types().filter((x) => x === 'encourage').length).toBeGreaterThanOrEqual(2);
  });

  it('without a camera it is a plain timer', () => {
    const { s, run } = srig({}, 0, false);
    run(0, 60_000, 'away');
    expect(s.distractions).toBe(0);
    expect(s.focusedMs).toBeGreaterThan(59_000);
  });

  it('a long hiccup (tab asleep) is not counted', () => {
    const { s } = srig();
    s.update(0, { state: 'focused', candidate: 'focused' });
    s.update(10 * 60_000, { state: 'focused', candidate: 'focused' });
    expect(s.focusedMs).toBe(0);
  });

  it('summary', () => {
    const { s, run } = srig();
    let t = run(0, 30 * 60_000, 'focused');
    t = run(t, 60_000, 'away');
    const sum = s.finish(t);
    expect(sum.distractions).toBe(1);
    expect(sum.longestStreakMs).toBeGreaterThanOrEqual(30 * 60_000 - 200);
    expect(summaryKind(sum.focusedMs, sum.distractedMs)).toBe('summaryGreat');
    expect(summaryKind(2 * 60_000, 0)).toBe('summaryShort');
    expect(summaryKind(30 * 60_000, 40 * 60_000)).toBe('summaryHard');
  });
});

describe('messages, formatting, history', () => {
  it('has 30+ Bangla celebration/encouragement messages and does not repeat at once', () => {
    const P = MESSAGE_POOLS.bn;
    const n = P.milestone.length + P.milestoneHour.length + P.personalBest.length + P.target.length + P.encourage.length + P.welcomeBack.length;
    expect(n).toBeGreaterThanOrEqual(30);
    let i = 0;
    const rnd = () => [0.1, 0.1, 0.1, 0.7][i++ % 4];
    const m = new MessagePicker(() => 'bn', rnd);
    const a = m.pick('milestone', { t: '২৫ মিনিট' });
    const b = m.pick('milestone', { t: '২৫ মিনিট' });
    expect(a).not.toBe(b);
    expect(a).toContain('২৫ মিনিট');
  });

  it('formats timers and durations', () => {
    expect(formatTimer(25 * 60_000, 'en')).toBe('25:00');
    expect(formatTimer(3_909_000, 'bn')).toBe('১:০৫:০৯');
    expect(formatDuration(80 * 60_000, 'bn', 'bn')).toBe('১ ঘণ্টা ২০ মিনিট');
    expect(formatDuration(60 * 60_000, 'bn', 'bn')).toBe('১ ঘণ্টা');
    expect(formatDuration(30_000, 'en', 'en')).toBe('30 s');
    expect(formatDuration(36_500, 'bn', 'bn')).toBe('৩৬ সেকেন্ড');
    expect(formatDuration(0, 'en', 'en')).toBe('0 min');
  });

  it('history keeps records, best and day totals; survives corrupt storage', () => {
    const mem = new Map<string, string>();
    const st: StorageLike = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, v), removeItem: (k) => void mem.delete(k) };
    const h = new HistoryStore(st);
    const day = new Date(2026, 11, 9, 10).getTime();
    h.add({ start: day, end: day + 3_600_000, type: 'free', focusedMs: 40 * 60_000, distractedMs: 0, distractions: 0, longestStreakMs: 0 });
    h.add({ start: day + 7_200_000, end: day + 9_000_000, type: 'pomodoro', focusedMs: 25 * 60_000, distractedMs: 0, distractions: 1, longestStreakMs: 0 });
    expect(new HistoryStore(st).bestFocusedMs()).toBe(40 * 60_000);
    expect(new HistoryStore(st).dayTotalMs(new Date(2026, 11, 9))).toBe(65 * 60_000);
    mem.set('robo.history.v1', '{broken');
    expect(new HistoryStore(st).all().length).toBe(0);
  });
});
