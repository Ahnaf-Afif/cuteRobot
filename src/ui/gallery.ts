import { UI_CONFIG } from '../config';
import type { Behavior } from '../core/behavior/behavior';
import type { EyeEngine } from '../core/eyes/engine';
import { EXPRESSION_NAMES } from '../core/eyes/expressions';
import { exprLabel, t } from './i18n';
import { button } from './settingsPanel';

/** Cycles through every expression for testing. */
export class Gallery {
  private bar = document.createElement('div');
  private name = document.createElement('div');
  private playBtn: HTMLButtonElement;
  private i = 0;
  private timer = 0;
  private playing = true;
  isOpen = false;

  constructor(private behavior: Behavior, private engine: EyeEngine) {
    this.bar.id = 'gallerybar';
    this.bar.style.display = 'none';
    this.name.className = 'name';
    this.playBtn = button('⏸', () => this.togglePlay());
    this.bar.append(
      button('◀', () => this.step(-1)),
      this.name,
      button('▶', () => this.step(1)),
      this.playBtn,
      button('✕', () => this.close()),
    );
    for (const ev of ['pointerdown', 'pointerup'] as const) this.bar.addEventListener(ev, (e) => e.stopPropagation());
    document.body.append(this.bar);
  }

  open() {
    this.isOpen = true;
    this.behavior.idleEnabled = false;
    this.bar.style.display = '';
    this.i = 0;
    this.playing = true;
    this.show();
  }

  close() {
    this.isOpen = false;
    clearTimeout(this.timer);
    this.bar.style.display = 'none';
    this.behavior.idleEnabled = true;
    this.behavior.clear('reaction');
  }

  toggle() { if (this.isOpen) this.close(); else this.open(); }

  step(d: number) {
    const n = EXPRESSION_NAMES.length;
    this.i = (this.i + d + n) % n;
    this.show();
  }

  private togglePlay() {
    this.playing = !this.playing;
    this.show();
  }

  private show() {
    clearTimeout(this.timer);
    const name = EXPRESSION_NAMES[this.i];
    this.name.textContent = `${t().galleryTitle}: ${exprLabel(name)}  (${this.i + 1}/${EXPRESSION_NAMES.length})`;
    this.playBtn.textContent = this.playing ? '⏸' : '▶▶';
    if (name === 'blink') { this.behavior.request('reaction', 'neutral', undefined, { gaze: { x: 0, y: 0 } }); this.engine.blink(); }
    else if (name === 'doubleBlink') { this.behavior.request('reaction', 'neutral', undefined, { gaze: { x: 0, y: 0 } }); this.engine.blink(true); }
    else this.behavior.request('reaction', name, undefined, { gaze: { x: 0, y: 0 } });
    if (this.playing) this.timer = window.setTimeout(() => this.step(1), UI_CONFIG.galleryStepMs);
  }
}
