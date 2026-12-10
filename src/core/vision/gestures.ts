// Play gestures from the numbers the camera gives: funny faces, winks, nods,
// hand signs, peekaboo… (pure; no image data, time comes from the results).
import { GESTURE_CONFIG } from '../../config';
import type { FaceObservation, HandObservation, HandSign, VisionResult } from './types';

export type PlayGesture =
  // face
  | 'silly' | 'browsUp' | 'winkL' | 'winkR' | 'puff' | 'kiss' | 'mouthOpen' | 'yawn' | 'laugh' | 'frown'
  | 'nod' | 'shake'
  // hands
  | 'wave' | 'highFive' | 'thumbUp' | 'thumbDown' | 'victory' | 'love' | 'fist' | 'pointUp'
  // both
  | 'peekHide' | 'peekaboo';

type Cfg = typeof GESTURE_CONFIG;

/** A value that must stay above `on` for `holdMs` to fire once; re-arms below `off`. */
class Hold {
  private since = -1;
  private fired = false;

  constructor(private on: number, private off: number, private holdMs: number) {}

  /** returns true once per hold */
  push(v: number, t: number): boolean {
    if (this.fired) {
      if (v < this.off) { this.fired = false; this.since = -1; }
      return false;
    }
    if (v < this.on) { this.since = -1; return false; }
    if (this.since < 0) this.since = t;
    if (t - this.since >= this.holdMs) { this.fired = true; return true; }
    return false;
  }

  /** how long the value has been above `on` (0 if not) */
  heldMs(t: number) { return this.since < 0 ? 0 : t - this.since; }

  reset() { this.since = -1; this.fired = false; }
}

/** Counts back-and-forth swings of an angle (nod = pitch, head shake = yaw). */
class Swing {
  private ext = NaN;
  private dir = 0;
  private turns: number[] = [];

  constructor(private amp: number, private windowMs: number, private count: number) {}

  push(v: number, t: number): boolean {
    if (Number.isNaN(this.ext)) { this.ext = v; return false; }
    const d = v - this.ext;
    if (this.dir === 0) {
      if (Math.abs(d) >= this.amp) { this.dir = Math.sign(d); this.ext = v; }
      return false;
    }
    if (Math.sign(d) === this.dir) { this.ext = v; return false; } // still moving the same way: new extreme
    if (Math.abs(d) < this.amp) return false;
    // turned around by at least `amp`
    this.dir = -this.dir;
    this.ext = v;
    this.turns = this.turns.filter((x) => t - x <= this.windowMs);
    this.turns.push(t);
    if (this.turns.length >= this.count) { this.turns = []; return true; }
    return false;
  }

  reset() { this.ext = NaN; this.dir = 0; this.turns = []; }
}

export class PlayGestures {
  private lastFired = new Map<PlayGesture, number>();
  private silly: Hold; private brows: Hold; private winkL: Hold; private winkR: Hold;
  private puff: Hold; private kiss: Hold; private mouth: Hold; private laugh: Hold; private frown: Hold;
  private yawnFired = false;
  private nod: Swing; private shake: Swing;
  // hands
  private sign: HandSign | 'gone' = 'gone';
  private signFrames = 0;
  private signFired = false;
  private palmSince = -1;
  private lastBigHand = -Infinity;
  // peekaboo
  private faceSeen = false;
  private hiddenAt = -1;

  constructor(private C: Cfg = GESTURE_CONFIG) {
    this.silly = new Hold(C.sillyOn, C.sillyOff, C.sillyHoldMs);
    this.brows = new Hold(C.browsOn, C.browsOff, C.browsHoldMs);
    this.winkL = new Hold(1, 0.5, C.winkHoldMs);
    this.winkR = new Hold(1, 0.5, C.winkHoldMs);
    this.puff = new Hold(C.puffOn, C.puffOff, C.puffHoldMs);
    this.kiss = new Hold(C.kissOn, C.kissOff, C.kissHoldMs);
    this.mouth = new Hold(C.mouthOpenOn, C.mouthOpenOff, C.mouthOpenHoldMs);
    this.laugh = new Hold(1, 0.5, C.laughHoldMs);
    this.frown = new Hold(C.frownOn, C.frownOff, C.frownHoldMs);
    this.nod = new Swing(C.nodDeg, C.swingWindowMs, C.swingCount);
    this.shake = new Swing(C.shakeDeg, C.swingWindowMs, C.swingCount);
  }

  reset() {
    for (const h of [this.silly, this.brows, this.winkL, this.winkR, this.puff, this.kiss, this.mouth, this.laugh, this.frown]) h.reset();
    this.nod.reset();
    this.shake.reset();
    this.yawnFired = false;
    this.sign = 'gone';
    this.signFrames = 0;
    this.signFired = false;
    this.palmSince = -1;
    this.faceSeen = false;
    this.hiddenAt = -1;
  }

  /** Feed every vision result; returns the gestures that just happened (usually none). */
  push(r: VisionResult): PlayGesture[] {
    const out: PlayGesture[] = [];
    const t = r.t;
    const fire = (g: PlayGesture) => {
      if (t - (this.lastFired.get(g) ?? -Infinity) < this.C.cooldownMs) return;
      this.lastFired.set(g, t);
      out.push(g);
    };
    if (r.hand !== undefined) this.hands(r.hand, t, fire);
    this.peek(r.face, t, fire);
    if (r.face) this.face(r.face, t, fire);
    return out;
  }

  private face(f: FaceObservation, t: number, fire: (g: PlayGesture) => void) {
    const C = this.C;
    const smile = f.smile;
    const jaw = f.jawOpen ?? 0;
    if (this.silly.push(Math.max(f.sneer ?? 0, Math.abs(f.mouthSide ?? 0)), t)) fire('silly');
    if (this.brows.push(f.brows ?? 0, t)) fire('browsUp');
    // a wink: one eye shut, the other open (a normal blink closes both)
    const l = f.blinkL ?? 0, rr = f.blinkR ?? 0;
    if (this.winkL.push(l >= C.winkClosed && rr <= C.winkOpen ? 1 : 0, t)) fire('winkL');
    if (this.winkR.push(rr >= C.winkClosed && l <= C.winkOpen ? 1 : 0, t)) fire('winkR');
    if (this.puff.push(f.cheekPuff ?? 0, t)) fire('puff');
    if (this.kiss.push(jaw < 0.3 ? f.pucker ?? 0 : 0, t)) fire('kiss');
    const laughing = smile >= C.laughSmile && jaw >= C.laughJaw;
    if (this.laugh.push(laughing ? 1 : 0, t)) fire('laugh');
    // mouth wide open (not laughing): "wow"; kept open long → a yawn
    if (this.mouth.push(laughing ? 0 : jaw, t)) fire('mouthOpen');
    if (this.mouth.heldMs(t) >= C.yawnHoldMs && !this.yawnFired) { this.yawnFired = true; fire('yawn'); }
    if (this.mouth.heldMs(t) === 0) this.yawnFired = false;
    if (this.frown.push(smile < 0.2 ? f.frown ?? 0 : 0, t)) fire('frown');
    if (this.nod.push(f.pitch, t)) fire('nod');
    if (this.shake.push(f.yaw, t)) fire('shake');
  }

  private hands(h: HandObservation | null, t: number, fire: (g: PlayGesture) => void) {
    const C = this.C;
    if (h && h.size >= C.peekHandSize) this.lastBigHand = t;
    const sign: HandSign | 'gone' = !h ? 'gone' : h.score >= C.handMinScore ? h.sign : 'none';
    if (sign === this.sign) this.signFrames++;
    else { this.sign = sign; this.signFrames = 1; this.signFired = false; }
    if (sign !== 'palm') this.palmSince = -1;
    if (!h || sign === 'none' || sign === 'gone' || this.signFired || this.signFrames < C.handFrames) return;
    if (sign === 'palm') {
      if (h.size >= C.highFiveSize) { this.signFired = true; fire('highFive'); return; }
      if (this.palmSince < 0) this.palmSince = t;
      if (t - this.palmSince >= C.waveHoldMs) { this.signFired = true; fire('wave'); }
      return;
    }
    this.signFired = true;
    fire(sign);
  }

  private peek(f: FaceObservation | null, t: number, fire: (g: PlayGesture) => void) {
    const C = this.C;
    if (!f) {
      // the face just vanished behind big hands
      if (this.faceSeen && this.hiddenAt < 0 && t - this.lastBigHand < 800) { this.hiddenAt = t; fire('peekHide'); }
      this.faceSeen = false;
      if (this.hiddenAt >= 0 && t - this.hiddenAt > C.peekMaxMs) this.hiddenAt = -1;
      return;
    }
    if (this.hiddenAt >= 0) {
      const hid = t - this.hiddenAt;
      this.hiddenAt = -1;
      if (hid >= C.peekMinMs && hid <= C.peekMaxMs) fire('peekaboo');
    }
    this.faceSeen = true;
  }
}
