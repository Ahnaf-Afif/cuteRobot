import { EYE_CONFIG } from '../../config';
import { EXPRESSIONS, presetFace, type AnimKind, type Expression, type ExpressionName } from './expressions';
import { cloneFace, defaultFace, fromArray, PARAM_COUNT, toArray, type FaceParams } from './params';

export type ImpulseKind = 'bounce' | 'wiggle' | 'jolt' | 'roll' | 'nod' | 'shakeNo' | 'hop';

interface Impulse { kind: ImpulseKind; start: number; dur: number; dir: number }

export interface EyeFx {
  /** 0..1 visibility of floating "zzz" */
  zzz: number;
  /** seconds since engine start (for spiral rotation, tear drip, …) */
  time: number;
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const easeOut = (t: number) => 1 - (1 - t) * (1 - t) * (1 - t);

/**
 * Parametric eye engine. Pure logic: no DOM. Call update(dt) every frame and
 * read `output` / `fx`.
 *
 * Every numeric parameter is driven by a spring towards the current preset,
 * so any expression change tweens smoothly (with a little natural overshoot).
 */
export class EyeEngine {
  private x = new Float64Array(PARAM_COUNT);
  private v = new Float64Array(PARAM_COUNT);
  private target = new Float64Array(PARAM_COUNT);
  private stiffness: number = EYE_CONFIG.springStiffness;

  private gaze = { x: 0, y: 0, vx: 0, vy: 0, tx: 0, ty: 0 };
  private blinkL = { start: -1, dur: 0 };
  private blinkR = { start: -1, dur: 0 };
  private pendingBlinks: number[] = [];
  private impulses: Impulse[] = [];
  private exprStart = 0;
  private zzz = 0;
  private t = 0;
  private lean = { x: 0, y: 0, tx: 0, ty: 0 };

  expression: Expression = EXPRESSIONS.neutral;
  readonly output: FaceParams = defaultFace();
  readonly fx: EyeFx = { zzz: 0, time: 0 };

  constructor() {
    toArray(presetFace('neutral'), this.x);
    this.target.set(this.x);
    fromArray(this.x, this.output);
  }

  get time() { return this.t; }
  get expressionName(): ExpressionName { return this.expression.name; }

  setExpression(name: ExpressionName, opts: { stiffness?: number } = {}) {
    const e = EXPRESSIONS[name];
    if (e.action === 'blink') { this.blink(); return; }
    if (e.action === 'doubleBlink') { this.blink(true); return; }
    if (e === this.expression) return;
    this.expression = e;
    this.exprStart = this.t;
    this.stiffness = opts.stiffness ?? e.stiffness ?? EYE_CONFIG.springStiffness;
    toArray(presetFace(name), this.target);
  }

  /** Behaviour gaze target in -1..1 (added to the preset's own gaze). */
  setGaze(x: number, y: number) {
    this.gaze.tx = clamp(x, -1, 1);
    this.gaze.ty = clamp(y, -1, 1);
  }

  get gazeTarget() { return { x: this.gaze.tx, y: this.gaze.ty }; }

  /** Device tilt (-1..1, screen axes, + = right/down side is lower): eyes roll towards the low side. */
  setLean(x: number, y: number) {
    this.lean.tx = clamp(x, -1, 1);
    this.lean.ty = clamp(y, -1, 1);
  }

  /** Blink both eyes (or one, for a quick wink). */
  blink(double = false, opts: { slow?: boolean; eye?: 'left' | 'right' } = {}) {
    const dur = (opts.slow ? EYE_CONFIG.blinkSlowMs : EYE_CONFIG.blinkMs) / 1000;
    if (opts.eye !== 'right') this.blinkL = { start: this.t, dur };
    if (opts.eye !== 'left') this.blinkR = { start: this.t, dur };
    if (double) this.pendingBlinks.push(this.t + dur + 0.08);
  }

  get isBlinking() {
    return this.blinkActive(this.blinkL) || this.blinkActive(this.blinkR) || this.pendingBlinks.length > 0;
  }

  impulse(kind: ImpulseKind, dir = 1) {
    const dur = { bounce: 0.7, wiggle: 0.8, jolt: 0.45, roll: 1.2, nod: 0.9, shakeNo: 0.8, hop: 0.45 }[kind];
    this.impulses.push({ kind, start: this.t, dur, dir });
  }

  update(dtSec: number) {
    const dt = clamp(dtSec, 0, 0.1);
    this.t += dt;
    // Sub-step springs for stability at low frame rates.
    const steps = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / steps;
    const k = this.stiffness;
    const c = 2 * Math.sqrt(k) * EYE_CONFIG.springDampingRatio;
    const gk = EYE_CONFIG.gazeStiffness;
    const gc = 2 * Math.sqrt(gk) * 0.9;
    const g = this.gaze;
    for (let s = 0; s < steps; s++) {
      for (let i = 0; i < PARAM_COUNT; i++) {
        const a = k * (this.target[i] - this.x[i]) - c * this.v[i];
        this.v[i] += a * h;
        this.x[i] += this.v[i] * h;
      }
      g.vx += (gk * (g.tx - g.x) - gc * g.vx) * h;
      g.vy += (gk * (g.ty - g.y) - gc * g.vy) * h;
      g.x += g.vx * h;
      g.y += g.vy * h;
    }

    if (this.pendingBlinks.length && this.t >= this.pendingBlinks[0]) {
      this.pendingBlinks.shift();
      const dur = EYE_CONFIG.blinkMs / 1000;
      this.blinkL = { start: this.t, dur };
      this.blinkR = { start: this.t, dur };
    }
    this.impulses = this.impulses.filter((im) => this.t - im.start < im.dur);

    const kl = 1 - Math.exp(-dt / 0.12);
    this.lean.x += (this.lean.tx - this.lean.x) * kl;
    this.lean.y += (this.lean.ty - this.lean.y) * kl;

    const zzzTarget = this.expression.anim === 'zzz' ? 1 : 0;
    this.zzz += (zzzTarget - this.zzz) * Math.min(1, dt * 2.5);

    this.compose();
  }

  private blinkActive(b: { start: number; dur: number }) {
    return b.start >= 0 && this.t - b.start < b.dur;
  }

  private blinkAmount(b: { start: number; dur: number }) {
    if (!this.blinkActive(b)) return 0;
    const p = (this.t - b.start) / b.dur;
    if (p < 0.4) return easeOut(p / 0.4);
    if (p < 0.5) return 1;
    return 1 - easeOut((p - 0.5) / 0.5);
  }

  private compose() {
    const o = fromArray(this.x, this.output);
    const t = this.t;
    const at = t - this.exprStart;
    const TAU = Math.PI * 2;

    o.gazeX += this.gaze.x + this.lean.x * 0.8;
    o.gazeY += this.gaze.y + this.lean.y * 0.6;
    // parallax: the whole face drifts and rolls a little with the tilt
    o.tilt += this.lean.x * 0.1;
    o.dy += this.lean.y * 0.08;

    applyAnim(this.expression.anim ?? 'none', o, at, TAU);

    for (const im of this.impulses) {
      const p = (t - im.start) / im.dur;
      const env = Math.sin(Math.PI * p);
      switch (im.kind) {
        case 'bounce': o.dy -= 0.16 * Math.abs(Math.sin(p * TAU)) * (1 - p * 0.5); break;
        case 'hop': o.dy -= 0.14 * env; break;
        case 'wiggle': {
          const w = 0.07 * Math.sin(p * TAU * 3) * (1 - p);
          o.left.x += w; o.right.x += w; o.tilt += w * 0.6; break;
        }
        case 'jolt': o.left.scale += 0.18 * (1 - p); o.right.scale += 0.18 * (1 - p); o.dy -= 0.06 * env; break;
        case 'roll': {
          // gaze travels a half circle over the top: side → up → other side
          const a = Math.PI * easeOut(p);
          o.gazeX += im.dir * Math.cos(a) * 0.9 * env;
          o.gazeY -= Math.sin(a) * 0.9 * env;
          break;
        }
        case 'nod': o.dy += 0.07 * Math.max(0, Math.sin(p * TAU * 2)); break;
        case 'shakeNo': o.gazeX += 0.5 * Math.sin(p * TAU * 2.5) * (1 - p); break;
      }
    }

    // Blink squashes the eye vertically towards its centre line.
    const bl = this.blinkAmount(this.blinkL);
    const br = this.blinkAmount(this.blinkR);
    o.left.h *= 1 - 0.9 * bl;
    o.right.h *= 1 - 0.9 * br;

    // Slight perspective: the eye on the side we look towards grows a bit.
    const gx = clamp(o.gazeX, -1.3, 1.3);
    o.gazeX = gx;
    o.gazeY = clamp(o.gazeY, -1.3, 1.3);
    o.left.scale *= 1 - 0.05 * gx;
    o.right.scale *= 1 + 0.05 * gx;

    for (const e of [o.left, o.right]) {
      e.heart = clamp(e.heart, 0, 1);
      e.star = clamp(e.star, 0, 1);
      e.spiral = clamp(e.spiral, 0, 1);
      e.cross = clamp(e.cross, 0, 1);
      e.tear = clamp(e.tear, 0, 1);
      e.lid = clamp(e.lid, 0, 0.95);
      e.smile = clamp(e.smile, 0, 0.95);
      e.alpha = clamp(e.alpha, 0, 1);
      e.h = Math.max(e.h, 0.04);
      e.w = Math.max(e.w, 0.04);
      e.scale = Math.max(e.scale, 0.1);
      e.r = clamp(e.r, 0, 0.5);
    }

    this.fx.zzz = this.zzz;
    this.fx.time = t;
  }

  snapshot(): FaceParams { return cloneFace(this.output); }
}

function applyAnim(anim: AnimKind, o: FaceParams, at: number, TAU: number) {
  switch (anim) {
    case 'none': break;
    case 'bounce': o.dy -= 0.07 * Math.abs(Math.sin(at * TAU * 1.4)); break;
    case 'bigBounce': {
      const b = Math.abs(Math.sin(at * TAU * 1.7));
      o.dy -= 0.15 * b;
      o.left.scale += 0.04 * b; o.right.scale += 0.04 * b;
      break;
    }
    case 'pulse': {
      const beat = Math.pow(Math.max(0, Math.sin(at * TAU * 1.2)), 6);
      o.left.scale += 0.09 * beat; o.right.scale += 0.09 * beat;
      break;
    }
    case 'search': {
      // look left … pause … look right … pause
      const s = Math.sin(at * TAU * 0.3);
      o.gazeX += 0.9 * Math.sign(s) * Math.pow(Math.abs(s), 0.35);
      break;
    }
    case 'lookAround':
      o.gazeX += 0.6 * Math.sin(at * 0.8) + 0.15 * Math.sin(at * 2.1);
      o.gazeY += 0.25 * Math.sin(at * 0.47);
      break;
    case 'dizzy':
      o.tilt += 0.14 * Math.sin(at * TAU * 0.7);
      o.left.x += 0.06 * Math.cos(at * 4.4);
      o.right.x -= 0.06 * Math.cos(at * 4.4);
      o.dy += 0.04 * Math.sin(at * 3.1);
      break;
    case 'yawn': {
      const p = (at % 4) / 4;
      const s = Math.sin(Math.PI * Math.min(1, p * 1.6));
      o.left.lid += 0.18 * s; o.right.lid += 0.18 * s;
      o.left.h += 0.08 * s; o.right.h += 0.08 * s;
      o.dy -= 0.06 * s;
      break;
    }
    case 'zzz': o.dy += 0.025 * Math.sin(at * 1.3); break;
    case 'tremble': {
      const j = 0.012 * Math.sin(at * 55) + 0.008 * Math.sin(at * 83);
      o.left.x += j; o.right.x += j;
      break;
    }
    case 'nod': o.dy += 0.05 * Math.max(0, Math.sin(at * TAU * 0.55)); break;
    case 'float':
      o.dy += 0.03 * Math.sin(at * 2.2);
      o.tilt += 0.02 * Math.sin(at * 1.3);
      break;
  }
}
