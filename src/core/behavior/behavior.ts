import { IDLE_CONFIG } from '../../config';
import type { EyeEngine, ImpulseKind } from '../eyes/engine';
import type { ExpressionName } from '../eyes/expressions';

/** Higher layers win. Reactions interrupt everything, idle is the fallback. */
export type Layer = 'reaction' | 'focus' | 'sensor' | 'idle';
const PRIORITY: Record<Layer, number> = { reaction: 3, focus: 2, sensor: 1, idle: 0 };
const LAYERS: Layer[] = ['reaction', 'focus', 'sensor', 'idle'];

interface Request {
  expr: ExpressionName;
  /** ms timestamp when it ends; null = until cleared */
  until: number | null;
  gaze?: { x: number; y: number };
}

/** One step of a mischief / scripted sequence. */
export interface Step {
  ms: number;
  expr?: ExpressionName;
  gaze?: { x: number; y: number };
  impulse?: ImpulseKind;
  impulseDir?: number;
  blink?: 'single' | 'double' | 'slow';
}

export interface BehaviorOptions {
  random?: () => number;
}

/**
 * Decides what the eyes do: picks the highest-priority active request,
 * tells the engine, and runs idle life (blinks, saccades, mischief) underneath.
 * Pure logic: time is passed in, no timers.
 */
export class Behavior {
  private reqs: Partial<Record<Layer, Request>> = {};
  private rnd: () => number;
  private now = 0;
  private nextBlink = 0;
  private nextSaccade = 0;
  private nextMischief = 0;
  private script: { steps: Step[]; i: number; stepEnd: number; layer: Layer } | null = null;
  private idleGaze = { x: 0, y: 0 };
  private externalGaze: { x: number; y: number } | null = null;

  /** expression used when nothing else is requested */
  baseMood: ExpressionName = 'neutral';
  /** 0 = no mischief, 1 low, 2 normal, 3 high */
  playfulness = 2;
  /** where the clock is relative to the eyes (gaze units), or null if hidden */
  clockGaze: { x: number; y: number } | null = { x: 0, y: 0.9 };
  /** when false, idle mischief and saccades pause (e.g. gallery) */
  idleEnabled = true;

  constructor(private engine: EyeEngine, opts: BehaviorOptions = {}) {
    this.rnd = opts.random ?? Math.random;
  }

  private rand(a: number, b: number) { return a + (b - a) * this.rnd(); }

  get activeLayer(): Layer | null {
    for (const l of LAYERS) if (this.reqs[l]) return l;
    return null;
  }

  /** The expression currently requested on a layer, or null. */
  layerExpr(layer: Layer): ExpressionName | null { return this.reqs[layer]?.expr ?? null; }

  /** Show an expression on a layer for durationMs (omit = until cleared). */
  request(layer: Layer, expr: ExpressionName, durationMs?: number, opts: { gaze?: { x: number; y: number } } = {}) {
    if (this.script && PRIORITY[layer] >= PRIORITY[this.script.layer] && layer !== 'idle') this.script = null;
    this.reqs[layer] = { expr, until: durationMs == null ? null : this.now + durationMs, gaze: opts.gaze };
    this.apply();
  }

  clear(layer: Layer) {
    delete this.reqs[layer];
    if (this.script?.layer === layer) this.script = null;
    this.apply();
  }

  /** Run a short scripted sequence (mischief, reactions with several beats). */
  play(steps: Step[], layer: Layer = 'reaction') {
    this.script = { steps, i: -1, stepEnd: this.now, layer };
    this.advanceScript();
  }

  get scriptRunning() { return this.script !== null; }

  /** Gaze from a sensor (finger, face); null returns gaze to idle saccades. */
  setExternalGaze(g: { x: number; y: number } | null) { this.externalGaze = g; }

  start(nowMs: number) {
    this.now = nowMs;
    this.scheduleBlink();
    this.nextSaccade = nowMs + this.rand(IDLE_CONFIG.saccadeMinMs, IDLE_CONFIG.saccadeMaxMs);
    this.scheduleMischief();
  }

  update(nowMs: number) {
    this.now = nowMs;
    for (const l of LAYERS) {
      const r = this.reqs[l];
      if (r && r.until !== null && nowMs >= r.until) delete this.reqs[l];
    }
    if (this.script && nowMs >= this.script.stepEnd) this.advanceScript();
    this.apply();
    this.idle(nowMs);
  }

  private apply() {
    const layer = this.activeLayer;
    const r = layer ? this.reqs[layer]! : null;
    this.engine.setExpression(r ? r.expr : this.baseMood);
    const g = r?.gaze ?? this.externalGaze ?? this.idleGaze;
    this.engine.setGaze(g.x, g.y);
  }

  private advanceScript() {
    const s = this.script!;
    s.i++;
    if (s.i >= s.steps.length) {
      this.script = null;
      delete this.reqs[s.layer];
      return;
    }
    const step = s.steps[s.i];
    s.stepEnd = this.now + step.ms;
    const prev = this.reqs[s.layer];
    this.reqs[s.layer] = {
      expr: step.expr ?? prev?.expr ?? this.baseMood,
      until: null,
      gaze: step.gaze ?? (step.expr || !prev ? undefined : prev.gaze),
    };
    if (step.impulse) this.engine.impulse(step.impulse, step.impulseDir ?? 1);
    if (step.blink === 'single') this.engine.blink();
    if (step.blink === 'double') this.engine.blink(true);
    if (step.blink === 'slow') this.engine.blink(false, { slow: true });
  }

  private scheduleBlink() {
    const mode = this.engine.expression.blink ?? 'normal';
    const mult = mode === 'rare' ? 2.2 : mode === 'slow' ? 1.5 : 1;
    this.nextBlink = this.now + this.rand(IDLE_CONFIG.blinkMinMs, IDLE_CONFIG.blinkMaxMs) * mult;
  }

  private scheduleMischief() {
    const p = Math.max(1, this.playfulness);
    this.nextMischief = this.now + this.rand(IDLE_CONFIG.mischiefMinMs, IDLE_CONFIG.mischiefMaxMs) / p;
  }

  private idle(now: number) {
    // Blinking happens in every layer unless the expression forbids it.
    if (now >= this.nextBlink) {
      const mode = this.engine.expression.blink ?? 'normal';
      if (mode !== 'none' && !this.engine.isBlinking) {
        const double = this.rnd() < IDLE_CONFIG.doubleBlinkChance;
        this.engine.blink(double, { slow: mode === 'slow' });
      }
      this.scheduleBlink();
    }

    if (!this.idleEnabled) return;

    if (now >= this.nextSaccade) {
      if (this.rnd() < IDLE_CONFIG.centerReturnChance) this.idleGaze = { x: 0, y: 0 };
      else this.idleGaze = {
        x: this.rand(-1, 1) * IDLE_CONFIG.saccadeRangeX,
        y: this.rand(-1, 1) * IDLE_CONFIG.saccadeRangeY,
      };
      this.nextSaccade = now + this.rand(IDLE_CONFIG.saccadeMinMs, IDLE_CONFIG.saccadeMaxMs);
      if (!this.reqs.reaction && !this.script) this.apply();
    }

    if (now >= this.nextMischief) {
      const free = this.activeLayer === null && !this.script;
      if (this.playfulness > 0 && free) this.play(this.pickMischief(), 'idle');
      this.scheduleMischief();
    }
  }

  /** A varied pool of small silent idle tricks. */
  pickMischief(): Step[] {
    const side = this.rnd() < 0.5 ? -1 : 1;
    const pool: Step[][] = [
      // peek to one side
      [{ ms: 1400, expr: 'curious', gaze: { x: side * 1, y: 0 } }, { ms: 500, expr: 'neutral', gaze: { x: 0, y: 0 } }],
      // wiggle
      [{ ms: 900, expr: 'happy', impulse: 'wiggle' }],
      // roll eyes
      [{ ms: 1300, expr: 'bored', impulse: 'roll', impulseDir: side, gaze: { x: 0, y: 0 } }, { ms: 400, expr: 'neutral' }],
      // sneaky wink
      [{ ms: 300, gaze: { x: side * 0.4, y: 0 } }, { ms: 650, expr: side < 0 ? 'winkLeft' : 'winkRight' }, { ms: 300, expr: 'happy' }],
      // tiny bounce
      [{ ms: 800, expr: 'happy', impulse: 'bounce' }],
      // side-eye
      [{ ms: 1800, expr: 'skeptical' }, { ms: 300, expr: 'neutral', blink: 'single' }],
      // pleased squint
      [{ ms: 1400, expr: 'squint' }],
      // doze off and jolt awake
      [
        { ms: 2200, expr: 'sleepy' },
        { ms: 1600, expr: 'sleeping' },
        { ms: 900, expr: 'surprised', impulse: 'jolt' },
        { ms: 300, expr: 'neutral', blink: 'double' },
      ],
      // look around
      [{ ms: 2600, expr: 'searching' }],
    ];
    if (this.clockGaze) {
      const g = this.clockGaze;
      pool.push([{ ms: 1600, expr: 'curious', gaze: g }, { ms: 500, expr: 'happy', gaze: { x: 0, y: 0 } }]);
    }
    return pool[Math.floor(this.rnd() * pool.length)];
  }
}
