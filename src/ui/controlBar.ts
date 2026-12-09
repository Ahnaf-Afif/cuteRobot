import { UI_CONFIG } from '../config';
import { t } from './i18n';
import { button } from './settingsPanel';

export interface ControlActions {
  startStudy: () => void;
  settings: () => void;
  layout: () => void;
  fullscreen: () => void;
}

/** Minimal control bar that appears on a corner tap / two-finger tap and fades out. */
export class ControlBar {
  readonly el = document.createElement('div');
  private hideTimer = 0;

  constructor(private actions: ControlActions) {
    this.el.id = 'controlbar';
    for (const ev of ['pointerdown', 'pointerup', 'pointermove'] as const) {
      this.el.addEventListener(ev, (e) => { e.stopPropagation(); if (ev !== 'pointermove') this.bump(); });
    }
    this.build();
  }

  build() {
    const L = t();
    this.el.innerHTML = '';
    this.el.append(
      button('📚 ' + L.startStudy, this.actions.startStudy, 'primary'),
      button('⚙ ' + L.settings, () => { this.hide(); this.actions.settings(); }),
      button('▦ ' + L.layout, this.actions.layout),
      button('⛶ ' + L.fullscreen, this.actions.fullscreen),
    );
  }

  get visible() { return this.el.classList.contains('show'); }

  show() {
    this.el.classList.add('show');
    this.bump();
  }

  hide() {
    clearTimeout(this.hideTimer);
    this.el.classList.remove('show');
  }

  private bump() {
    clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => this.hide(), UI_CONFIG.controlBarHideMs);
  }
}
