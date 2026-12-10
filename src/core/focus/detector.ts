import { FOCUS_CONFIG as C } from '../../config';
import type { Sensitivity } from '../settings';
import type { FaceObservation, VisionResult } from '../vision/types';
import { Calibrator, type Baseline } from './calibration';

/** idle = just sitting and looking at the robot screen, not at the book */
export type FocusState = 'focused' | 'away' | 'lookingAway' | 'onPhone' | 'drowsy' | 'idle';
/** can't judge right now → keep the last state, maybe show a hint */
export type Uncertain = 'dark' | 'partial' | 'stalled' | null;

export interface DetectorOptions {
  sensitivity: Sensitivity;
  /** grace before away / looking away counts (s, before sensitivity scaling) */
  graceSec: number;
  /** notice "just sitting, looking at the screen" (off for people who study on another screen) */
  idleCheck?: boolean;
}

/**
 * Focus state machine. Feed it every vision result (push) and call update()
 * every frame. Pure: time comes from the results / the caller.
 *
 * raw signal per frame → `candidate` (switching back to focused needs
 * backToFocusMs of focused frames) → `state` (a non-focused candidate must
 * last its grace period first).
 */
export class FocusDetector {
  state: FocusState = 'focused';
  stateSince = 0;
  candidate: FocusState = 'focused';
  candidateSince = 0;
  uncertain: Uncertain = null;
  baseline: Baseline | null = null;
  /** last face seen (image coords) and when — e.g. to look where the user went */
  lastFace: FaceObservation | null = null;
  lastFaceT = -1;
  /** head angles relative to the baseline (debug overlay) */
  rel = { yaw: 0, pitchDown: 0 };
  phoneActive = false;
  /** dev/testing: force a state (bypasses the camera) */
  forced: FocusState | null = null;

  private bgCal: Calibrator | null = new Calibrator();
  private lastPush = -1;
  private focusedRawSince = -1;
  private closed = false;
  private closedSince = -1;
  private episodes: number[] = [];
  private drowsyUntil = -1;
  private phoneHits = 0;
  private phoneMiss = 0;

  constructor(private opts: DetectorOptions, private onChange: (s: FocusState, prev: FocusState, now: number) => void = () => {}) {}

  setOptions(o: DetectorOptions) { this.opts = o; }

  /** null = keep calibrating quietly from the next faces */
  setBaseline(b: Baseline | null) {
    this.baseline = b;
    this.bgCal = b ? null : new Calibrator();
  }

  /** Start fresh (after a pause / break): focused, keep the baseline. */
  reset(now: number) {
    const prev = this.state;
    this.state = 'focused';
    this.stateSince = now;
    this.candidate = 'focused';
    this.candidateSince = now;
    this.focusedRawSince = -1;
    this.uncertain = null;
    this.closed = false;
    this.closedSince = -1;
    this.episodes = [];
    this.drowsyUntil = -1;
    this.phoneHits = this.phoneMiss = 0;
    this.phoneActive = false;
    this.lastPush = -1;
    if (prev !== 'focused') this.onChange('focused', prev, now);
  }

  /** limits around the baseline after sensitivity scaling (deg) */
  get limits() {
    const a = C.angleScale[this.opts.sensitivity];
    const b = this.baseline;
    return {
      yaw: C.yawLimit * a + (b?.yawSpread ?? 0),
      up: C.pitchUpLimit * a + (b?.pitchSpread ?? 0),
      down: C.pitchDownLimit * a + (b?.pitchSpread ?? 0),
    };
  }

  grace(s: FocusState): number {
    const k = C.graceScale[this.opts.sensitivity];
    switch (s) {
      case 'away':
      case 'lookingAway': return this.opts.graceSec * 1000 * k;
      case 'onPhone': return C.gracePhoneMs * k;
      case 'drowsy': return C.graceDrowsyMs * k;
      case 'idle': return C.graceIdleMs * k;
      default: return 0;
    }
  }

  push(r: VisionResult) {
    const now = r.t;
    this.lastPush = now;
    this.uncertain = null;

    if (r.phone !== undefined) {
      if (r.phone && r.phone.score >= C.phoneMinScore) {
        this.phoneHits++;
        this.phoneMiss = 0;
        if (this.phoneHits >= C.phoneOnChecks) this.phoneActive = true;
      } else {
        this.phoneMiss++;
        this.phoneHits = 0;
        if (this.phoneMiss >= C.phoneOffChecks) this.phoneActive = false;
      }
    }

    const f = r.face;
    const dark = r.brightness < C.darkBrightness;
    let raw: FocusState | null;
    if (f) {
      if (this.bgCal) {
        this.bgCal.push(f);
        const b = this.bgCal.result();
        if (b) this.setBaseline(b);
      }
      this.lastFace = f;
      this.lastFaceT = now;
      this.rel = this.relative(f);
      this.trackEyes(f, now);
      if (this.phoneActive) raw = 'onPhone';
      else if (dark) { this.uncertain = 'dark'; raw = null; }
      else if (isPartial(f)) { this.uncertain = 'partial'; raw = null; }
      else if (this.drowsy(f, now)) raw = 'drowsy';
      else if (this.headAway()) raw = 'lookingAway';
      else if (this.opts.idleCheck !== false && facingScreen(f)) raw = 'idle';
      else raw = 'focused';
    } else {
      this.closed = false;
      this.closedSince = -1;
      if (this.phoneActive) raw = 'onPhone'; // face hidden behind the phone
      else if (dark) { this.uncertain = 'dark'; raw = null; }
      else if (this.lostWhileDown(now)) raw = 'focused'; // reading far down: the face just isn't visible
      else raw = 'away';
    }
    if (raw) this.applyRaw(raw, now);
    this.step(now);
  }

  update(now: number) {
    if (this.forced) { this.setState(this.forced, now); return; }
    if (this.lastPush >= 0 && now - this.lastPush > C.stallMs) { this.uncertain = 'stalled'; return; }
    this.step(now);
  }

  // ---------------- internals ----------------

  private relative(f: FaceObservation) {
    const b = this.baseline;
    if (!b) return { yaw: 0, pitchDown: 0 };
    return { yaw: f.yaw - b.yaw, pitchDown: (f.pitch - b.pitch) * C.pitchDownSign };
  }

  private headAway(): boolean {
    if (!this.baseline) return false; // not calibrated yet: any face counts as studying
    const L = this.limits;
    return Math.abs(this.rel.yaw) > L.yaw || this.rel.pitchDown < -L.up || this.rel.pitchDown > L.down;
  }

  private lookingDown() { return this.rel.pitchDown > this.limits.down * C.lostDownShare; }

  private lostWhileDown(now: number) {
    return this.baseline !== null && this.lastFaceT >= 0 && now - this.lastFaceT < C.lostWhileDownMs && this.lookingDown();
  }

  private trackEyes(f: FaceObservation, now: number) {
    const on = this.lookingDown() ? C.eyesClosedWhenDown : C.eyesClosedOn;
    if (!this.closed && f.eyesClosed >= on) {
      this.closed = true;
      this.closedSince = now;
    } else if (this.closed && f.eyesClosed < C.eyesClosedOff) {
      if (now - this.closedSince >= C.drowsyBlinkMs) {
        this.episodes = this.episodes.filter((t) => now - t <= C.drowsyWindowMs);
        this.episodes.push(now);
        if (this.episodes.length >= C.drowsyEpisodes) {
          this.drowsyUntil = now + C.drowsyHoldMs;
          this.episodes = [];
        }
      }
      this.closed = false;
      this.closedSince = -1;
    }
  }

  private drowsy(f: FaceObservation, now: number) {
    if (this.closed && now - this.closedSince >= C.drowsyClosedMs) return true;
    if (now < this.drowsyUntil) return true;
    // head drooping below the study range with heavy lids
    return this.baseline !== null && this.rel.pitchDown > this.limits.down && f.eyesClosed > 0.5;
  }

  private applyRaw(raw: FocusState, now: number) {
    if (raw === 'focused') {
      if (this.candidate !== 'focused') {
        if (this.focusedRawSince < 0) this.focusedRawSince = now;
        if (now - this.focusedRawSince >= C.backToFocusMs) {
          this.candidate = 'focused';
          this.candidateSince = this.focusedRawSince;
        }
      }
      return;
    }
    this.focusedRawSince = -1;
    if (this.candidate === 'focused') this.candidateSince = now; // a new distraction starts
    this.candidate = raw; // switching between kinds keeps the start time
  }

  private step(now: number) {
    if (this.forced) { this.setState(this.forced, now); return; }
    if (this.candidate === this.state) return;
    if (this.candidate === 'focused' || this.state !== 'focused') this.setState(this.candidate, now);
    else if (now - this.candidateSince >= this.grace(this.candidate)) this.setState(this.candidate, now);
  }

  private setState(s: FocusState, now: number) {
    if (s === this.state) return;
    const prev = this.state;
    this.state = s;
    this.stateSince = now;
    this.onChange(s, prev, now);
  }
}

/** looking straight at the tablet (the robot), not down at a book or notebook */
export function facingScreen(f: FaceObservation) {
  return Math.abs(f.yaw) < C.idleYawMax && Math.abs(f.pitch) < C.idlePitchMax && (f.lookDown ?? 0) < C.idleLookDownMax;
}

function isPartial(f: FaceObservation) {
  const m = C.edgeMargin;
  return f.cx - f.w / 2 < m || f.cx + f.w / 2 > 1 - m || f.cy - f.h / 2 < m || f.cy + f.h / 2 > 1 - m;
}
