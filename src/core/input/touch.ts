import { TOUCH_CONFIG, UI_CONFIG } from '../../config';

export type TouchGesture =
  | { type: 'tap'; x: number; y: number }
  | { type: 'doubleTap'; x: number; y: number }
  | { type: 'corner'; x: number; y: number }
  | { type: 'twoFingerTap' }
  | { type: 'swipe'; dir: 'up' | 'down' | 'left' | 'right' }
  /** finger held and moving/resting: eyes should follow it */
  | { type: 'follow'; x: number; y: number }
  | { type: 'petStart' }
  /** total petting seconds so far */
  | { type: 'pet'; sec: number }
  /** finger lifted after follow/pet */
  | { type: 'release'; petted: boolean };

interface Active {
  id: number;
  x0: number; y0: number; t0: number;
  x: number; y: number;
  lastMove: number;
  moved: boolean;
  following: boolean;
  petting: boolean;
  petSec: number;
  speed: number;
}

/**
 * Turns raw pointer events into gestures. Pure: time comes in as arguments,
 * the viewport size from a getter. UI gestures (corner, two-finger tap, swipe)
 * are recognised here too so they never double as robot reactions.
 */
export class TouchInterpreter {
  private a: Active | null = null;
  private down = new Map<number, { x: number; y: number; t: number }>();
  private multi = false;
  private multiStart = 0;
  private multiMoved = false;
  private lastTap: { x: number; y: number; t: number } | null = null;
  private lastTick = 0;

  constructor(private emit: (g: TouchGesture) => void, private viewport: () => { w: number; h: number }) {}

  pointerDown(id: number, x: number, y: number, t: number) {
    this.down.set(id, { x, y, t });
    if (this.down.size >= 2) {
      if (!this.multi) { this.multi = true; this.multiStart = t; this.multiMoved = false; }
      this.endActive(false);
      return;
    }
    this.a = { id, x0: x, y0: y, t0: t, x, y, lastMove: t, moved: false, following: false, petting: false, petSec: 0, speed: 0 };
    this.lastTick = t;
  }

  pointerMove(id: number, x: number, y: number, t: number) {
    if (this.multi) {
      const d = this.down.get(id);
      if (d && Math.hypot(x - d.x, y - d.y) > TOUCH_CONFIG.tapMovePx * 2) this.multiMoved = true;
      return;
    }
    const a = this.a;
    if (!a || a.id !== id) return;
    const dt = Math.max(1, t - a.lastMove) / 1000;
    const inst = Math.hypot(x - a.x, y - a.y) / dt;
    a.speed = a.speed * 0.6 + inst * 0.4;
    a.x = x; a.y = y; a.lastMove = t;
    if (!a.moved && Math.hypot(x - a.x0, y - a.y0) > TOUCH_CONFIG.tapMovePx) a.moved = true;
    if (a.moved || a.petting) {
      a.following = true;
      this.emit({ type: 'follow', x, y });
    }
  }

  pointerUp(id: number, x: number, y: number, t: number) {
    this.down.delete(id);
    if (this.multi) {
      if (this.down.size === 0) {
        this.multi = false;
        if (!this.multiMoved && t - this.multiStart < 600) this.emit({ type: 'twoFingerTap' });
      }
      return;
    }
    const a = this.a;
    if (!a || a.id !== id) return;
    a.x = x; a.y = y;
    const dur = t - a.t0;
    const dx = x - a.x0;
    const dy = y - a.y0;

    if (dur < TOUCH_CONFIG.swipeMaxMs && Math.abs(dy) > UI_CONFIG.swipeMinPx && Math.abs(dy) > Math.abs(dx) * 1.5) {
      this.endActive(false);
      this.emit({ type: 'swipe', dir: dy < 0 ? 'up' : 'down' });
      return;
    }
    if (dur < TOUCH_CONFIG.swipeMaxMs && Math.abs(dx) > UI_CONFIG.swipeMinPx * 1.5 && Math.abs(dx) > Math.abs(dy) * 1.5) {
      this.endActive(false);
      this.emit({ type: 'swipe', dir: dx < 0 ? 'left' : 'right' });
      return;
    }
    if (!a.moved && !a.petting && dur < TOUCH_CONFIG.tapMaxMs) {
      this.a = null;
      this.tap(x, y, t);
      return;
    }
    this.endActive(true);
  }

  pointerCancel(id: number) {
    this.down.delete(id);
    if (this.down.size === 0) this.multi = false;
    if (this.a?.id === id) this.endActive(true);
  }

  /** Drop every touch (window lost focus, app hidden). */
  cancelAll() {
    for (const id of [...this.down.keys()]) this.pointerCancel(id);
    if (this.a) this.endActive(true);
    this.multi = false;
  }

  /** Call every frame: long-press / petting timing. */
  tick(t: number) {
    const dt = Math.max(0, t - this.lastTick) / 1000;
    this.lastTick = t;
    const a = this.a;
    if (!a || this.multi) return;
    if (t - a.lastMove > 120) a.speed *= 0.5; // finger resting
    const slow = a.speed < TOUCH_CONFIG.petMaxSpeed;
    if (!a.petting && slow && t - a.t0 >= TOUCH_CONFIG.longPressMs) {
      a.petting = true;
      a.following = true;
      this.emit({ type: 'petStart' });
      this.emit({ type: 'follow', x: a.x, y: a.y });
    }
    if (a.petting && slow) {
      a.petSec += dt;
      this.emit({ type: 'pet', sec: a.petSec });
    }
  }

  get holding() { return this.a !== null; }

  private tap(x: number, y: number, t: number) {
    const { w, h } = this.viewport();
    const zone = Math.min(w, h) * UI_CONFIG.cornerZone;
    const nearX = x < zone || x > w - zone;
    const nearY = y < zone || y > h - zone;
    if (nearX && nearY) {
      this.lastTap = null;
      this.emit({ type: 'corner', x, y });
      return;
    }
    const prev = this.lastTap;
    if (prev && t - prev.t < TOUCH_CONFIG.doubleTapMs + TOUCH_CONFIG.tapMaxMs && Math.hypot(x - prev.x, y - prev.y) < 80) {
      this.lastTap = null;
      this.emit({ type: 'doubleTap', x, y });
      return;
    }
    this.lastTap = { x, y, t };
    this.emit({ type: 'tap', x, y });
  }

  private endActive(emitRelease: boolean) {
    const a = this.a;
    this.a = null;
    if (a && emitRelease && (a.following || a.petting)) this.emit({ type: 'release', petted: a.petting && a.petSec > 0.3 });
  }
}
