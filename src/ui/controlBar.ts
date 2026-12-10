import { UI_CONFIG } from '../config';
import { t } from './i18n';
import { button } from './settingsPanel';

export interface ControlActions {
  startStudy: () => void;
  settings: () => void;
  history: () => void;
  play: () => void;
  layout: () => void;
  fullscreen: () => void;
  /** during a study session */
  togglePause: () => void;
  finish: () => void;
  session: () => { active: boolean; paused: boolean; inBreak: boolean };
  /** master sound switch */
  soundOn: () => boolean;
  toggleSound: () => void;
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
        this.soundButton(),
        button('⛶ ' + L.fullscreen, a.fullscreen),
      );
      return;
    }
    this.el.append(
      button('📚 ' + L.startStudy, () => { this.hide(); a.startStudy(); }, 'primary'),
      button('🎮 ' + L.play, () => { this.hide(); a.play(); }),
      button('📊 ' + L.history, () => { this.hide(); a.history(); }),
      button('⚙ ' + L.settings, () => { this.hide(); a.settings(); }),
      button('▦ ' + L.layout, a.layout),
      this.soundButton(),
      button('⛶ ' + L.fullscreen, a.fullscreen),
    );
  }

  private soundButton() {
    const L = t();
    const on = this.actions.soundOn();
    return button(on ? '🔊 ' + L.soundBtnOn : '🔇 ' + L.soundBtnOff, () => { this.actions.toggleSound(); this.build(); });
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
