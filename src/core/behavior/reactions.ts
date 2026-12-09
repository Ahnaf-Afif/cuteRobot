import { MOOD_CONFIG, TOUCH_CONFIG } from '../../config';
import type { EyeEngine } from '../eyes/engine';
import type { BatteryEvent } from '../input/environment';
import { isMorning } from '../input/environment';
import type { MotionEvent } from '../input/motion';
import type { SoundEvent } from '../input/sound';
import type { TouchGesture } from '../input/touch';
import type { Behavior } from './behavior';

export type Hint = 'batteryLow' | 'rest' | 'noisy';

export interface ReactionHooks {
  /** screen point (CSS px) → gaze (-1..1) */
  toGaze: (x: number, y: number) => { x: number; y: number };
  /** is this screen point on one of the eyes? */
  onEye: (x: number, y: number) => boolean;
  hint?: (h: Hint) => void;
}

/**
 * Maps input events (touch, motion, sound, battery) to expressions.
 * Holds the little bits of memory reactions need: pokes, sulking, petting,
 * last interaction time. Pure: time comes in as `now` (ms).
 */
export class Reactions {
  private pokes: number[] = [];
  private ignoreUntil = -1;
  private ignoreSide = 1;
  private loveShown = false;
  private faceDown = false;
  lastInteraction = 0;
  private lateSince = -1;
  private restHinted = false;
  private greetedDay = '';

  constructor(private b: Behavior, private e: EyeEngine, private hooks: ReactionHooks) {}

  get ignoring() { return this.ignoreUntil > 0; }

  /**
   * Anything the user did. Wakes a sleeping robot, greets in the morning.
   * Returns true if it already played a reaction (the caller should not add another).
   */
  interaction(now: number, date = new Date()): boolean {
    const wasAsleep = this.b.baseMood === 'sleeping' || this.e.expressionName === 'sleeping';
    const idleFor = now - this.lastInteraction;
    this.lastInteraction = now;
    if (this.faceDown) return false;
    if (wasAsleep) {
      this.b.baseMood = 'neutral';
      this.b.play([
        { ms: 700, expr: 'surprised', impulse: 'jolt' },
        { ms: 300, expr: 'neutral', blink: 'double' },
        { ms: 900, expr: 'happy' },
      ]);
      return true;
    }
    let played = false;
    const day = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    if (isMorning(date.getHours()) && this.greetedDay !== day && idleFor > 30 * 60 * 1000) {
      this.greetedDay = day;
      this.b.play([{ ms: 1400, expr: 'veryHappy' }, { ms: 500, expr: 'happy', blink: 'single' }]);
      played = true;
    }
    // gentle "rest" hint after a long late-night session
    const h = date.getHours();
    const late = h >= 0 && h < MOOD_CONFIG.lateEnd;
    if (late) {
      if (this.lateSince < 0) this.lateSince = now;
      if (!this.restHinted && now - this.lateSince >= MOOD_CONFIG.restHintAfterMs) {
        this.restHinted = true;
        this.hooks.hint?.('rest');
        this.b.request('reaction', 'sleepy', 2500);
        played = true;
      }
    } else {
      this.lateSince = -1;
      this.restHinted = false;
    }
    return played;
  }

  update(now: number) {
    if (this.ignoreUntil > 0 && now >= this.ignoreUntil) {
      // forgive
      this.ignoreUntil = -1;
      this.pokes = [];
      this.b.play([
        { ms: 400, expr: 'neutral', gaze: { x: 0, y: 0 }, blink: 'double' },
        { ms: 1000, expr: 'happy', impulse: 'hop' },
      ]);
    }
  }

  // ---------------- touch ----------------

  touch(g: TouchGesture, now: number) {
    if (g.type === 'corner' || g.type === 'twoFingerTap' || g.type === 'swipe') return; // UI gestures
    // a touch that woke / greeted the robot does nothing else
    if (this.interaction(now) && (g.type === 'tap' || g.type === 'doubleTap')) return;
    if (this.faceDown) return;

    if (g.type === 'tap' || g.type === 'doubleTap') {
      // a burst of rapid taps; a pause longer than pokeGapMs starts over
      const lastPoke = this.pokes.at(-1);
      if (lastPoke !== undefined && now - lastPoke > TOUCH_CONFIG.pokeGapMs) this.pokes = [];
      this.pokes.push(now);
      const n = this.pokes.length;

      if (this.ignoring) {
        // still sulking: look even further away
        this.b.request('reaction', 'annoyed', this.ignoreUntil - now, { gaze: { x: this.ignoreSide, y: -0.2 } });
        return;
      }
      if (n >= TOUCH_CONFIG.ignoreAt) {
        this.ignoreUntil = now + TOUCH_CONFIG.ignoreMs;
        const gz = this.hooks.toGaze(g.x, g.y);
        this.ignoreSide = gz.x > 0 ? -1 : 1; // turn away from the finger
        this.b.play([
          { ms: 500, expr: 'angry', impulse: 'shakeNo' },
          { ms: TOUCH_CONFIG.ignoreMs - 500, expr: 'annoyed', gaze: { x: this.ignoreSide, y: -0.2 } },
        ]);
        return;
      }
      if (n >= TOUCH_CONFIG.angryAt) { this.b.request('reaction', 'angry', 1800); this.e.blink(); return; }
      if (n >= TOUCH_CONFIG.annoyedAt) { this.b.request('reaction', 'annoyed', 1500); return; }

      if (g.type === 'doubleTap') {
        this.b.play([{ ms: 1100, expr: 'veryHappy', impulse: 'bounce' }, { ms: 300, expr: 'happy' }]);
        return;
      }
      if (this.hooks.onEye(g.x, g.y)) {
        this.e.blink();
        this.b.request('reaction', 'surprised', 550);
      } else {
        this.b.request('reaction', 'curious', 1300, { gaze: this.hooks.toGaze(g.x, g.y) });
      }
      return;
    }

    if (this.ignoring) return;
    switch (g.type) {
      case 'follow':
        this.b.setExternalGaze(this.hooks.toGaze(g.x, g.y));
        break;
      case 'petStart':
        this.loveShown = false;
        this.b.request('reaction', 'squint');
        break;
      case 'pet':
        if (!this.loveShown && g.sec >= TOUCH_CONFIG.loveAfterSec) {
          this.loveShown = true;
          this.b.request('reaction', 'love');
        }
        break;
      case 'release':
        this.b.setExternalGaze(null);
        if (g.petted) this.b.play([{ ms: 900, expr: this.loveShown ? 'love' : 'happy', blink: 'single' }, { ms: 300, expr: 'neutral' }]);
        else this.b.clear('reaction');
        this.loveShown = false;
        break;
    }
  }

  // ---------------- motion ----------------

  motion(ev: MotionEvent, now: number) {
    switch (ev.type) {
      case 'shake':
        this.interaction(now);
        this.b.play(ev.strong
          ? [{ ms: 3500, expr: 'dizzy' }, { ms: 900, expr: 'knockedOut' }, { ms: 1800, expr: 'annoyed', blink: 'double' }]
          : [{ ms: 2200, expr: 'dizzy' }, { ms: 400, expr: 'neutral', blink: 'double' }]);
        break;
      case 'knock':
        if (this.faceDown) break;
        this.e.blink();
        this.b.request('reaction', 'surprised', 450);
        break;
      case 'pickup':
        if (this.interaction(now)) break;
        this.b.play([
          { ms: 600, expr: 'surprised', impulse: 'jolt' },
          { ms: 1400, expr: 'curious' },
          { ms: 300, expr: 'neutral', blink: 'single' },
        ]);
        break;
      case 'faceDown':
        this.faceDown = true;
        this.b.request('sensor', 'sleeping');
        break;
      case 'faceDownEnd':
        this.faceDown = false;
        this.b.clear('sensor');
        this.interaction(now);
        this.b.play([{ ms: 600, expr: 'surprised', impulse: 'jolt' }, { ms: 300, expr: 'neutral', blink: 'double' }]);
        break;
      case 'flatLong':
        // lying on its back for a while: relaxed, looking up at the ceiling
        this.b.request('sensor', 'sleepy', undefined, { gaze: { x: 0, y: -0.9 } });
        break;
      case 'flatEnd':
        if (!this.faceDown) this.b.clear('sensor');
        break;
    }
  }

  get isFaceDown() { return this.faceDown; }

  orientationChanged(now: number) {
    this.interaction(now);
    this.b.play([{ ms: 550, expr: 'surprised', impulse: 'wiggle' }, { ms: 700, expr: 'curious' }, { ms: 200, expr: 'neutral', blink: 'single' }]);
  }

  // ---------------- sound ----------------

  sound(ev: SoundEvent, now: number) {
    if (this.faceDown) return;
    switch (ev.type) {
      case 'loud':
        this.e.blink();
        this.b.play([{ ms: 700, expr: 'surprised', impulse: 'jolt' }, { ms: 700, expr: 'worried' }]);
        break;
      case 'clap':
        if (this.interaction(now)) break;
        this.b.play([{ ms: 400, expr: 'surprised', gaze: { x: 0, y: 0 } }, { ms: 1100, expr: 'happy', impulse: 'hop' }]);
        break;
      case 'noisy':
        this.hooks.hint?.('noisy');
        break;
      case 'quiet':
        break;
    }
  }

  // ---------------- battery ----------------

  battery(ev: BatteryEvent) {
    switch (ev.type) {
      case 'plugged':
        // "yum!"
        this.b.play([{ ms: 700, expr: 'happy', impulse: 'bounce' }, { ms: 900, expr: 'love' }, { ms: 300, expr: 'neutral' }]);
        break;
      case 'full':
        this.b.play([{ ms: 2200, expr: 'proud' }]);
        break;
      case 'low':
        this.hooks.hint?.('batteryLow');
        this.b.request('reaction', 'sleepy', 2000);
        break;
      case 'unplugged':
      case 'lowEnd':
        break;
    }
  }
}
