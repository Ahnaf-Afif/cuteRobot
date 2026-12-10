// Small speech bubble above the robot's eyes ("Hi! 👋"). Fades out by itself.
import type { Layout } from '../core/layout';

export class SpeechBubble {
  readonly el = document.createElement('div');
  private timer = 0;
  private until = 0;
  /** lowest allowed bubble bottom (its own height, below any toast); re-measured now and then */
  private minY = 60;
  private measured = 0;

  constructor() {
    this.el.id = 'bubble';
    this.el.setAttribute('aria-live', 'polite');
  }

  get visible() { return performance.now() < this.until; }

  show(text: string, ms = 2200) {
    this.el.textContent = text;
    this.el.classList.add('show');
    this.until = performance.now() + ms;
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), ms);
  }

  hide() {
    clearTimeout(this.timer);
    this.until = 0;
    this.el.classList.remove('show');
  }

  /** follow the eyes (and the burn-in drift); called every frame while visible */
  place(layout: Layout, drift: { x: number; y: number }, brightness: number) {
    if (!this.visible) return;
    const x = layout.eyeCx + drift.x;
    const now = performance.now();
    if (now - this.measured > 200) {
      this.measured = now;
      // the bubble hangs above its anchor point: keep all of it on screen and out from under toasts
      const toasts = document.getElementById('toasts');
      const top = toasts && toasts.childElementCount ? toasts.getBoundingClientRect().bottom + 10 : 8;
      this.minY = top + (this.el.offsetHeight || 50) + 10;
    }
    const y = Math.max(this.minY, layout.eyeCy + drift.y - layout.unit * 0.78);
    const s = this.el.style;
    const left = `${x.toFixed(1)}px`, top = `${y.toFixed(1)}px`;
    if (s.left !== left) s.left = left;
    if (s.top !== top) s.top = top;
    const op = String(Math.max(0.35, brightness).toFixed(2));
    if (s.getPropertyValue('--bubble-op') !== op) s.setProperty('--bubble-op', op);
  }
}
