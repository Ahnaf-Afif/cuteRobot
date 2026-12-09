// DOM pieces of Focus Mode. All black surfaces, eye colour at low intensity.
import type { SessionType, Settings } from '../core/settings';
import { formatDuration, toDigits } from '../core/time/format';
import { t } from './i18n';
import { button } from './settingsPanel';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

/** keep touches on this element away from the robot's canvas */
function shield(e: HTMLElement) {
  for (const ev of ['pointerdown', 'pointerup', 'pointermove'] as const) e.addEventListener(ev, (x) => x.stopPropagation());
}

// ---------------- start screen ----------------

export class StartSheet {
  readonly el = el('div', 'panel focus-start');
  isOpen = false;

  constructor() {
    this.el.style.display = 'none';
    shield(this.el);
  }

  open(s: Settings, onPick: (type: SessionType) => void, onSettings: () => void) {
    const L = t();
    this.el.innerHTML = '';
    const head = el('div', 'panel-head');
    head.append(el('h2', '', '📚 ' + L.startStudy), button(L.close + ' ✕', () => this.close(), 'primary'));
    const body = el('div', 'panel-body');
    const inner = el('div', 'inner');
    inner.append(el('p', 'focus-q', L.focusChoose));
    const cards = el('div', 'cards');
    const d = (n: number) => toDigits(n, s.digits);
    const desc: Record<SessionType, string> = {
      free: L.typeFreeDesc,
      pomodoro: L.typePomodoroDesc.replace('{f}', d(s.pomodoroFocusMin)).replace('{b}', d(s.pomodoroBreakMin)),
      target: L.typeTargetDesc.replace('{t}', formatDuration(s.targetMin * 60_000, s.uiLang, s.digits)),
    };
    const icons: Record<SessionType, string> = { free: '⏱', pomodoro: '🍅', target: '🎯' };
    for (const type of ['free', 'pomodoro', 'target'] as const) {
      const c = el('button', 'card' + (s.focusType === type ? ' on' : ''));
      c.append(el('span', 'card-icon', icons[type]), el('span', 'card-title', L.typeNames[type]), el('span', 'card-desc', desc[type]));
      c.addEventListener('click', (e) => { e.stopPropagation(); this.close(); onPick(type); });
      cards.append(c);
    }
    inner.append(cards, button('⚙ ' + L.focusSettings, () => { this.close(); onSettings(); }));
    body.append(inner);
    this.el.append(head, body);
    this.el.style.display = '';
    this.isOpen = true;
  }

  close() {
    this.isOpen = false;
    this.el.style.display = 'none';
  }
}

// ---------------- calibration ----------------

export class CalibrationView {
  readonly el = el('div', '', '');
  private title = el('div', 'calib-title');
  private sub = el('div', 'calib-sub');
  private bar = el('div', 'calib-bar');
  private fill = el('div', 'calib-fill');

  constructor() {
    this.el.id = 'calib';
    this.el.style.display = 'none';
    this.bar.append(this.fill);
    this.el.append(this.title, this.sub, this.bar);
  }

  show(title: string, sub: string, progress: number | null) {
    this.el.style.display = '';
    this.title.textContent = title;
    this.sub.textContent = sub;
    this.bar.style.visibility = progress === null ? 'hidden' : '';
    this.fill.style.width = `${Math.round((progress ?? 0) * 100)}%`;
  }

  hide() { this.el.style.display = 'none'; }
}

// ---------------- session HUD ----------------

export interface HudData {
  label: string;
  big: string;
  sub: string;
  clock: string;
  status: string;
  cx: number;
  cy: number;
  sizePx: number;
  color: string;
  opacity: number;
}

export class FocusHud {
  readonly el = el('div');
  private parts = {
    label: el('div', 'hud-label'),
    big: el('div', 'hud-big'),
    sub: el('div', 'hud-sub'),
    status: el('div', 'hud-status'),
    clock: el('div', 'hud-clock'),
  };
  private last = '';

  constructor() {
    this.el.id = 'focus-hud';
    this.el.style.display = 'none';
    const p = this.parts;
    this.el.append(p.label, p.big, p.sub, p.status, p.clock);
  }

  show() { this.el.style.display = ''; }
  hide() { this.el.style.display = 'none'; this.last = ''; }

  update(d: HudData) {
    const key = [d.label, d.big, d.sub, d.clock, d.status].join('|');
    if (key !== this.last) {
      this.last = key;
      const p = this.parts;
      p.label.textContent = d.label;
      p.big.textContent = d.big;
      p.sub.textContent = d.sub;
      p.sub.style.display = d.sub ? '' : 'none';
      p.status.textContent = d.status;
      p.clock.textContent = d.clock;
    }
    // position/colour: only touch the DOM when something changed (this runs every frame)
    const look = `${d.cx.toFixed(1)}|${d.cy.toFixed(1)}|${d.sizePx.toFixed(1)}|${d.color}|${d.opacity.toFixed(3)}`;
    if (look === this.lastLook) return;
    this.lastLook = look;
    const s = this.el.style;
    s.left = `${d.cx.toFixed(1)}px`;
    s.top = `${d.cy.toFixed(1)}px`;
    s.fontSize = `${d.sizePx.toFixed(1)}px`;
    s.color = d.color;
    s.opacity = d.opacity.toFixed(3);
  }
  private lastLook = '';
}

// ---------------- phone question ----------------

export class PhoneAsk {
  readonly el = el('div');
  isOpen = false;

  constructor() {
    this.el.id = 'phone-ask';
    this.el.style.display = 'none';
    shield(this.el);
  }

  open(onAnswer: (studying: boolean) => void) {
    const L = t();
    this.el.innerHTML = '';
    const row = el('div', 'ask-buttons');
    row.append(
      button('📖 ' + L.phoneYes, () => { this.close(); onAnswer(true); }, 'primary big'),
      button('📵 ' + L.phoneNo, () => { this.close(); onAnswer(false); }, 'big'),
    );
    this.el.append(el('div', 'ask-q', '📱 ' + L.phoneQuestion), row);
    this.el.style.display = '';
    this.isOpen = true;
  }

  close() {
    this.isOpen = false;
    this.el.style.display = 'none';
  }
}

// ---------------- celebration banner ----------------

export class Celebration {
  readonly el = el('div');
  private timer = 0;

  constructor() {
    this.el.id = 'celebrate';
    this.el.style.display = 'none';
  }

  show(text: string, ms: number) {
    clearTimeout(this.timer);
    this.el.textContent = text;
    this.el.style.display = 'none';
    void this.el.offsetWidth; // restart the pop animation
    this.el.style.display = '';
    this.timer = window.setTimeout(() => this.hide(), ms);
  }

  hide() {
    clearTimeout(this.timer);
    this.el.style.display = 'none';
  }
}

// ---------------- summary ----------------

export class SummaryView {
  readonly el = el('div', 'panel focus-summary');
  isOpen = false;

  constructor() {
    this.el.style.display = 'none';
    shield(this.el);
  }

  open(title: string, rows: [string, string][], comment: string, onOk: () => void, onHistory?: () => void) {
    const L = t();
    this.el.innerHTML = '';
    const inner = el('div', 'summary-inner');
    inner.append(el('h2', '', title));
    const table = el('div', 'summary-rows');
    for (const [k, v] of rows) {
      const r = el('div', 'summary-row');
      r.append(el('span', 'k', k), el('span', 'v', v));
      table.append(r);
    }
    const actions = el('div', 'summary-actions');
    actions.append(button(L.ok, () => { this.close(); onOk(); }, 'primary big'));
    if (onHistory) actions.append(button(L.viewHistory, () => { this.close(); onOk(); onHistory(); }, 'big'));
    inner.append(table, el('p', 'summary-comment', comment), actions);
    this.el.append(inner);
    this.el.style.display = '';
    this.isOpen = true;
  }

  close() {
    this.isOpen = false;
    this.el.style.display = 'none';
  }
}
