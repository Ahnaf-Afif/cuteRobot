import { UI_CONFIG } from '../config';
import { t } from './i18n';
import { button } from './settingsPanel';

export interface ControlActions {
  startStudy: () => void;
  settings: () => void;
  history: () => void;
  layout: () => void;
  fullscreen: () => void;
  /** during a study session */
  togglePause: () => void;
  finish: () => void;
  session: () => { active: boolean; paused: boolean; inBreak: boolean };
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

  /** Rebuild the buttons (language changed, session started / paused / ended). */
  build() {
    const L = t();
    const a = this.actions;
    const ses = a.session();
    this.el.innerHTML = '';
    if (ses.active) {
      const pauseLabel = ses.paused ? '▶ ' + L.resume : ses.inBreak ? '⏭ ' + L.skipBreak : '⏸ ' + L.pause;
      this.el.append(
        button(pauseLabel, () => { a.togglePause(); this.build(); }, 'primary'),
        button('⏹ ' + L.finish, () => { this.hide(); a.finish(); }),
        button('⚙ ' + L.settings, () => { this.hide(); a.settings(); }),
        button('⛶ ' + L.fullscreen, a.fullscreen),
      );
      return;
    }
    this.el.append(
      button('📚 ' + L.startStudy, () => { this.hide(); a.startStudy(); }, 'primary'),
      button('📊 ' + L.history, () => { this.hide(); a.history(); }),
      button('⚙ ' + L.settings, () => { this.hide(); a.settings(); }),
      button('▦ ' + L.layout, a.layout),
      button('⛶ ' + L.fullscreen, a.fullscreen),
    );
  }

  get visible() { return this.el.classList.contains('show'); }

  show() {
    this.build();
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
