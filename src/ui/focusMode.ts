// Focus / Study Mode: glue between the pure core (detector, session, messages),
// the camera, the robot's face, alerts and the Focus Mode views.
import { FOCUS_CONFIG as C } from '../config';
import type { Behavior, Step } from '../core/behavior/behavior';
import type { EyeEngine } from '../core/eyes/engine';
import type { ExpressionName } from '../core/eyes/expressions';
import { Calibrator } from '../core/focus/calibration';
import { FocusDetector, type FocusState } from '../core/focus/detector';
import type { HistoryStore } from '../core/focus/history';
import { MessagePicker, summaryKind, type MsgKey } from '../core/focus/messages';
import { FocusSession, sessionOptions, type SessionEvent } from '../core/focus/session';
import type { Layout } from '../core/layout';
import type { SessionType, Settings, SettingsStore } from '../core/settings';
import { formatClock, formatDuration, formatTimer, toDigits } from '../core/time/format';
import { faceToGaze } from '../core/vision/presence';
import type { VisionResult } from '../core/vision/types';
import { AlertAudio, notify, notifyPermission, requestNotifyPermission, vibrate } from '../platform/alerts';
import { CalibrationView, Celebration, FocusHud, PhoneAsk, StartSheet, SummaryView } from './focusViews';
import { getLang, t } from './i18n';
import { toast } from './toast';

export interface FocusDeps {
  store: SettingsStore;
  behavior: Behavior;
  engine: EyeEngine;
  history: HistoryStore;
  audio: AlertAudio;
  /** turn the camera on for the session; false = not available */
  ensureCamera: () => Promise<boolean>;
  /** session over: turn the camera off again unless "camera always on" */
  releaseCamera: () => void;
  openFocusSettings: () => void;
  openHistory?: () => void;
  /** session started / paused / ended (rebuild the control bar etc.) */
  onChange: () => void;
}

type Stage = 'idle' | 'starting' | 'calibrating' | 'session';

const LEVEL1_EXPR: Record<FocusState, ExpressionName | null> = {
  focused: null, away: 'searching', lookingAway: 'worried', drowsy: 'worried', onPhone: 'skeptical', idle: 'skeptical',
};
const LEVEL1_MSG: Record<FocusState, MsgKey> = {
  focused: 'lookingAway', away: 'away', lookingAway: 'lookingAway', drowsy: 'drowsy', onPhone: 'onPhone', idle: 'idle',
};

const detOpts = (s: Settings) => ({ sensitivity: s.sensitivity, graceSec: s.graceSec, idleCheck: s.idleCheck });

export class FocusMode {
  readonly sheet = new StartSheet();
  readonly calib = new CalibrationView();
  readonly hud = new FocusHud();
  readonly ask = new PhoneAsk();
  readonly party = new Celebration();
  readonly summary = new SummaryView();
  readonly detector: FocusDetector;
  stage: Stage = 'idle';
  session: FocusSession | null = null;

  private calibrator: Calibrator | null = null;
  private calibStart = -1;
  private msgs = new MessagePicker(() => getLang());
  private temp = { text: '', until: 0 };
  private alertText = '';
  private breakTip = '';
  private uncertainSince = -1;
  private lookExpr: ExpressionName | null = null;
  private lastBounce = 0;
  private hiddenSince = -1;
  private bgTimer = 0;
  private startToken = 0;

  constructor(private d: FocusDeps) {
    this.detector = new FocusDetector(detOpts(d.store.get()));
    d.store.subscribe((s) => this.detector.setOptions(detOpts(s)));
    document.addEventListener('visibilitychange', () => this.onVisibility());
    // closing / reloading the page mid-session still saves it
    window.addEventListener('pagehide', () => { if (this.session) this.end(performance.now(), false); });
  }

  get elements() { return [this.hud.el, this.calib.el, this.party.el, this.ask.el, this.sheet.el, this.summary.el]; }
  get active() { return this.stage !== 'idle'; }
  get paused() { return this.session?.phase === 'paused'; }
  get inBreak() { return this.session?.phase === 'break'; }
  /** a full-screen Focus Mode panel is open (start screen / summary) */
  get panelOpen() { return this.sheet.isOpen || this.summary.isOpen; }

  /** base mood while studying (null = normal mood rules) */
  get mood(): ExpressionName | null {
    if (this.stage === 'idle') return null;
    if (this.stage !== 'session') return 'focused';
    return this.session?.phase === 'break' ? 'squint' : 'neutral';
  }

  openStart() {
    if (this.active || this.summary.isOpen) return;
    this.sheet.open(this.d.store.get(), (type) => void this.start(type), this.d.openFocusSettings);
  }

  async start(type: SessionType) {
    if (this.active) return;
    const { store, audio, behavior } = this.d;
    if (store.get().focusType !== type) store.set({ focusType: type });
    const S = store.get();
    const L = t();
    // this runs inside the start tap: unlock audio, ask for notifications
    audio.unlock();
    if (S.notifications && notifyPermission() === 'default') {
      void requestNotifyPermission().then((p) => { if (p === 'denied') toast(L.notifyDenied, { once: 'notify' }); });
    }
    const token = ++this.startToken;
    this.stage = 'starting';
    this.d.onChange();
    this.calib.show(L.calibrate, L.cameraStarting, null);
    behavior.request('focus', 'focused');

    const camera = await this.d.ensureCamera();
    if (token !== this.startToken) return; // finished/cancelled while the camera was starting
    const now = performance.now();
    this.session = new FocusSession(sessionOptions(store.get(), this.d.history.bestFocusedMs(), camera), now, (e) => this.onEvent(e));
    this.detector.setBaseline(null);
    if (!camera) {
      toast(L.noCameraFocus);
      this.begin(now);
      return;
    }
    this.stage = 'calibrating';
    this.calibrator = new Calibrator();
    this.calibStart = now;
  }

  /** every vision result (numbers only) */
  pushVision(r: VisionResult) {
    if (this.stage === 'calibrating') this.calibrator?.push(r.face);
    else if (this.stage === 'session' && this.session?.phase === 'focus') this.detector.push(r);
  }

  /** every frame */
  update(now: number, layout: Layout, drift: { x: number; y: number }, brightness: number, date: Date) {
    if (this.stage === 'calibrating') {
      const p = Math.min(1, (now - this.calibStart) / C.calibrationMs);
      this.calib.show(t().calibrate, t().calibrateSub, p);
      if (p >= 1) {
        const b = this.calibrator?.result() ?? null;
        this.calibrator = null;
        this.detector.setBaseline(b);
        if (!b) toast(t().calibrateNoFace);
        this.begin(now);
      }
      return;
    }
    if (this.stage !== 'session' || !this.session) return;
    this.tick(now);
    this.applyLook(now);
    this.renderHud(now, layout, drift, brightness, date);
  }

  togglePause() {
    const s = this.session;
    if (!s) return;
    const now = performance.now();
    if (s.phase === 'paused') s.resume(now);
    else if (s.phase === 'break') s.skipBreak();
    else s.pause(now);
  }

  finish() { this.end(performance.now(), true); }

  /** dev keys: force a detector state */
  simulate(state: FocusState) {
    this.detector.forced = this.detector.forced === state ? null : state;
    toast(`sim: ${this.detector.forced ?? 'off'}`, { ms: 1500 });
  }

  /** dev key: pretend 5 more minutes were studied */
  devAdvance(ms: number) { this.session?.debugAddFocused(ms); }

  debugText(now: number): string {
    const s = this.session;
    const det = this.detector;
    const f = (v: number) => v.toFixed(0);
    if (this.stage === 'idle') return 'focus: off';
    if (!s) return `focus: ${this.stage}`;
    const b = det.baseline;
    return `focus: ${s.phase} state=${det.state} cand=${det.candidate}${det.forced ? ' (sim)' : ''} unc=${det.uncertain ?? '-'}` +
      ` eff=${s.effective} level=${s.alertLevel} phone=${det.phoneActive}${s.phoneAsk ? ' ASK' : ''}\n` +
      `focus: rel yaw=${f(det.rel.yaw)}° down=${f(det.rel.pitchDown)}°  limits ±${f(det.limits.yaw)}° up ${f(det.limits.up)}° down ${f(det.limits.down)}°` +
      `  base ${b ? `yaw=${f(b.yaw)} pitch=${f(b.pitch)} n=${b.samples}` : 'learning…'}\n` +
      `focus: focused=${f(s.focusedMs / 1000)}s distracted=${f(s.distractedMs / 1000)}s ×${s.distractions} pending=${f(s.pendingMs / 1000)}s` +
      `  camera=${s.opts.camera} ${Math.round((now - det.stateSince) / 1000)}s in state`;
  }

  // ---------------- internals ----------------

  private begin(now: number) {
    this.stage = 'session';
    this.calib.hide();
    this.detector.reset(now);
    this.session?.startFocus(now);
    this.hud.show();
    this.d.behavior.clear('focus');
    this.lookExpr = null;
    toast(t().sessionHint, { once: 'sessionHint', ms: 7000 });
    // keeps counting (and alerting) while the page is in the background, where rAF stops
    clearInterval(this.bgTimer);
    this.bgTimer = window.setInterval(() => { if (document.hidden) this.tick(performance.now()); }, 1000);
    this.d.onChange();
  }

  private tick(now: number) {
    const s = this.session;
    if (!s) return;
    if (document.hidden && s.phase === 'focus') {
      // using another app counts as looking away (after the grace period); pause for study apps
      if (this.hiddenSince < 0) this.hiddenSince = now;
      const away = now - this.hiddenSince >= this.detector.grace('lookingAway');
      s.update(now, { state: away ? 'lookingAway' : 'focused', candidate: 'lookingAway' });
      return;
    }
    this.detector.update(now);
    s.update(now, this.detector);
    if (this.detector.uncertain) { if (this.uncertainSince < 0) this.uncertainSince = now; }
    else this.uncertainSince = -1;
  }

  private onVisibility() {
    if (document.hidden || !this.session) return;
    this.hiddenSince = -1;
    if (this.session.phase === 'focus') this.detector.reset(performance.now());
  }

  private end(now: number, showSummary: boolean) {
    this.startToken++;
    clearInterval(this.bgTimer);
    this.ask.close();
    this.calib.hide();
    this.hud.hide();
    this.party.hide();
    this.d.behavior.clear('focus');
    this.lookExpr = null;
    this.detector.forced = null;
    const ses = this.session;
    this.session = null;
    this.stage = 'idle';
    this.temp.until = 0;
    this.alertText = '';
    this.d.releaseCamera();
    this.d.onChange();
    if (!ses) return;

    const sum = ses.finish(now);
    const wallEnd = Date.now();
    // don't keep accidental few-second sessions
    if (sum.focusedMs + sum.distractedMs >= 60_000) {
      this.d.history.add({
        start: wallEnd - (sum.endedAt - sum.startedAt), end: wallEnd, type: sum.type,
        focusedMs: sum.focusedMs, distractedMs: sum.distractedMs, distractions: sum.distractions, longestStreakMs: sum.longestStreakMs,
      });
    }
    if (!showSummary) return;
    const S = this.d.store.get();
    const L = t();
    const dur = (ms: number) => formatDuration(ms, S.uiLang, S.digits);
    const rows: [string, string][] = [
      [L.sumFocused, dur(sum.focusedMs)],
      [L.sumDistracted, dur(sum.distractedMs)],
      [L.sumDistractions, `${toDigits(sum.distractions, S.digits)} ${L.times}`],
      [L.sumStreak, dur(sum.longestStreakMs)],
    ];
    if (sum.type === 'pomodoro') rows.push([L.sumRounds, toDigits(sum.rounds, S.digits)]);
    rows.push([L.sumToday, dur(this.d.history.dayTotalMs(new Date()))]);
    this.summary.open(L.summaryTitle, rows, this.msgs.pick(summaryKind(sum.focusedMs, sum.distractedMs)), () => {
      this.d.behavior.play([{ ms: 1600, expr: 'proud', impulse: 'bounce' }, { ms: 700, expr: 'happy', blink: 'single' }]);
    }, this.d.openHistory);
    this.d.behavior.request('reaction', 'proud', 1500);
  }

  private setTemp(text: string, ms: number) {
    this.temp = { text, until: performance.now() + ms };
  }

  private celebrate(text: string) {
    const S = this.d.store.get();
    this.party.show(text, C.celebrateMs);
    this.d.behavior.play([{ ms: 1500, expr: 'excited', impulse: 'bounce' }, { ms: 700, expr: 'proud' }]);
    if (S.celebrationSound) this.d.audio.celebrate(S.alertVolume);
  }

  private onEvent(e: SessionEvent) {
    const S = this.d.store.get();
    const L = t();
    const b = this.d.behavior;
    const dur = (ms: number) => formatDuration(ms, S.uiLang, S.digits);
    switch (e.type) {
      case 'alert':
        if (e.level === 0) { this.alertText = ''; break; }
        this.alertText = this.msgs.pick(e.level === 1 ? LEVEL1_MSG[e.state] : e.level === 2 ? 'level2' : 'level3');
        if (e.level >= 2) {
          if (S.alertSoundOn) this.d.audio.play(S.alertSound, e.level === 3 ? 2 : 1, S.alertVolume);
          if (S.vibration) vibrate(e.level === 3 ? [400, 150, 400, 150, 400] : [200, 100, 200]);
        }
        if (e.level === 3 && S.notifications) void notify(L.notifyTitle, L.notifyLost);
        break;
      case 'state':
        // the kind of distraction changed while at level 1: update the text
        if (this.session?.alertLevel === 1 && e.effective === 'distracted') this.alertText = this.msgs.pick(LEVEL1_MSG[e.state]);
        break;
      case 'awayNotify':
        if (S.notifications) void notify(L.notifyTitle, L.notifyAway);
        break;
      case 'welcomeBack':
        b.play([{ ms: 1200, expr: 'veryHappy', impulse: 'bounce' }, { ms: 600, expr: 'happy', blink: 'single' }]);
        this.setTemp(this.msgs.pick('welcomeBack'), 4000);
        break;
      case 'phoneAsk':
        this.ask.open((studying) => this.session?.answerPhone(studying, performance.now()));
        break;
      case 'phoneAskEnd':
        this.ask.close();
        break;
      case 'phoneDown':
        b.play([{ ms: 1000, expr: 'happy', impulse: 'hop' }, { ms: 400, expr: 'neutral', blink: 'single' }]);
        this.setTemp(this.msgs.pick('phoneDown'), 4000);
        break;
      case 'milestone':
        this.celebrate(this.msgs.pick(e.minutes % 60 === 0 ? 'milestoneHour' : 'milestone', { t: dur(e.minutes * 60_000) }));
        break;
      case 'personalBest':
        this.celebrate(this.msgs.pick('personalBest'));
        break;
      case 'targetReached':
        this.celebrate(this.msgs.pick('target', { t: dur(S.targetMin * 60_000) }));
        break;
      case 'encourage': {
        const quiet: Step[][] = [
          [{ ms: 1600, expr: 'proud' }],
          [{ ms: 1400, expr: 'focused', impulse: 'nod' }],
          [{ ms: 1000, expr: 'happy', impulse: 'nod' }, { ms: 300, expr: 'neutral', blink: 'single' }],
        ];
        b.play(quiet[Math.floor(Math.random() * quiet.length)]);
        if (Math.random() < 0.35) this.setTemp(this.msgs.pick('encourage'), 5000);
        break;
      }
      case 'breakStart':
        b.play([{ ms: 1100, expr: 'happy', impulse: 'bounce' }, { ms: 500, expr: 'squint' }]);
        this.breakTip = this.msgs.pick('breakTip');
        this.setTemp(this.msgs.pick(e.long ? 'longBreakStart' : 'breakStart', { t: dur(e.ms) }), 6000);
        this.d.onChange();
        break;
      case 'breakEnd':
        this.detector.reset(performance.now());
        b.play([{ ms: 1000, expr: 'excited', impulse: 'hop' }, { ms: 400, expr: 'neutral', blink: 'double' }]);
        this.setTemp(this.msgs.pick('breakEnd'), 6000);
        if (S.alertSoundOn && S.alertLevelMax >= 2) this.d.audio.play(S.alertSound, 1, S.alertVolume);
        if (S.vibration) vibrate([150, 80, 150]);
        if (document.hidden && S.notifications) void notify(L.notifyTitle, L.notifyBreakEnd);
        this.d.onChange();
        break;
      case 'paused':
        this.d.onChange();
        break;
      case 'resumed':
        this.detector.reset(performance.now());
        this.d.onChange();
        break;
      case 'focusStart':
        break;
    }
  }

  /** the robot's face for the current situation (focus layer; reactions still play on top) */
  private applyLook(now: number) {
    const s = this.session!;
    const b = this.d.behavior;
    let want: ExpressionName | null = null;
    if (s.phase === 'focus') {
      if (s.phoneAsk) want = 'curious';
      else if (s.alertLevel >= 2) want = 'pleading';
      else if (s.alertLevel === 1) want = LEVEL1_EXPR[s.state];
    }
    if (want !== this.lookExpr) {
      if (want) {
        // "where did you go?": look toward where the face was last seen
        const lf = this.detector.lastFace;
        const gaze = want === 'searching' && lf ? { x: faceToGaze(lf).x * 0.8, y: -0.1 } : undefined;
        b.request('focus', want, undefined, gaze ? { gaze } : {});
      } else b.clear('focus');
      this.lookExpr = want;
    }
    // level 3: animated "come back!" eyes
    if (s.alertLevel === 3 && now - this.lastBounce > 2600 && b.activeLayer === 'focus') {
      this.lastBounce = now;
      this.d.engine.impulse('bounce');
    }
  }

  private status(now: number): string {
    const s = this.session!;
    const L = t();
    if (this.temp.until > now) return this.temp.text;
    if (s.phase === 'paused') return L.pausedMsg;
    if (s.phase === 'break') return this.breakTip;
    if (this.alertText) return this.alertText;
    if (this.uncertainSince >= 0 && now - this.uncertainSince > 3000) {
      const u = this.detector.uncertain;
      return u === 'dark' ? L.uncertainDark : u === 'partial' ? L.uncertainPartial : u === 'stalled' ? L.uncertainStalled : '';
    }
    return '';
  }

  private renderHud(now: number, layout: Layout, drift: { x: number; y: number }, brightness: number, date: Date) {
    const s = this.session!;
    const S = this.d.store.get();
    const L = t();
    const D = S.digits;
    let label = L.focusedLabel;
    let big = formatTimer(s.focusedMs, D);
    let sub = '';
    if (s.phase === 'break') {
      label = L.breakLabel;
      big = formatTimer(s.phaseRemainingMs, D);
      sub = `${L.focusedLabel} ${formatTimer(s.focusedMs, D)}`;
    } else {
      if (s.phase === 'paused') label = L.pausedLabel;
      if (s.opts.type === 'pomodoro' && s.pausedFrom !== 'break') {
        sub = `🍅 ${toDigits(s.rounds + 1, D)} · ${formatTimer(s.phaseRemainingMs, D)} ${L.left}`;
      } else if (s.opts.type === 'target') {
        const pct = Math.min(100, Math.floor((s.focusedMs / s.opts.targetMs) * 100));
        sub = `🎯 ${L.targetOf} ${formatDuration(s.opts.targetMs, S.uiLang, D)} · ${toDigits(pct, D)}%`;
      }
    }
    const c = formatClock(date, { h24: S.clock24h, seconds: false, digits: D, lang: S.uiLang });
    const show = layout.clock.show;
    const unit = Math.min(layout.w, layout.h);
    this.hud.update({
      label, big, sub,
      clock: c.hm + (c.period ? ' ' + c.period : ''),
      status: this.status(now),
      cx: layout.w / 2 + drift.x,
      cy: (show ? layout.clock.cy : layout.h * 0.84) + drift.y,
      sizePx: show ? layout.clock.timePx : unit * 0.11,
      color: S.clockColor === 'follow' ? S.eyeColor : S.clockColor,
      opacity: 0.85 * brightness,
    });
  }
}
