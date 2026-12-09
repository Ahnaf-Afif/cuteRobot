// History screen: today's total, streak, last 7 days as a small column chart
// (with a table view), stored locally only.
import { clampLightness } from '../core/color';
import type { HistoryStore } from '../core/focus/history';
import { bestDayMs, lastDays, streakDays } from '../core/focus/stats';
import type { Settings } from '../core/settings';
import { formatDuration, toDigits } from '../core/time/format';
import { t } from './i18n';
import { button } from './settingsPanel';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

export class HistoryView {
  readonly el = el('div', 'panel history');
  isOpen = false;

  constructor(private history: HistoryStore, private settings: () => Settings, private onStart: () => void) {
    this.el.style.display = 'none';
    for (const ev of ['pointerdown', 'pointerup', 'pointermove'] as const) this.el.addEventListener(ev, (x) => x.stopPropagation());
  }

  open() {
    this.isOpen = true;
    this.build();
    this.el.style.display = '';
  }

  close() {
    this.isOpen = false;
    this.el.style.display = 'none';
  }

  private build() {
    const S = this.settings();
    const L = t();
    const D = S.digits;
    const dur = (ms: number) => formatDuration(ms, S.uiLang, D);
    const recs = this.history.all();
    const now = new Date();
    const days = lastDays(recs, now, 7);
    const streak = streakDays(recs, now, S.streakTargetMin);
    const targetMs = S.streakTargetMin * 60_000;

    this.el.innerHTML = '';
    const head = el('div', 'panel-head');
    head.append(el('h2', '', '📊 ' + L.historyTitle), button(L.close + ' ✕', () => this.close(), 'primary'));
    const body = el('div', 'panel-body');
    const inner = el('div', 'inner');
    body.append(inner);
    this.el.append(head, body);

    if (!recs.length) {
      inner.append(el('p', 'history-empty', L.historyEmpty), button('📚 ' + L.startStudy, () => { this.close(); this.onStart(); }, 'primary big'));
      return;
    }

    // ---- stat tiles ----
    const today = days[6].focusedMs;
    const tiles = el('div', 'tiles');
    const tile = (label: string, value: string, sub = '') => {
      const x = el('div', 'tile');
      x.append(el('div', 'tile-label', label), el('div', 'tile-value', value));
      if (sub) x.append(el('div', 'tile-sub', sub));
      tiles.append(x);
    };
    tile(L.todayLabel, dur(today), streak.todayDone ? L.streakTodayDone : L.streakTodayLeft.replace('{t}', dur(Math.max(0, targetMs - today))));
    tile('🔥 ' + L.streak, (streak.days === 1 ? L.streakDay1 : L.streakDays.replace('{n}', toDigits(streak.days, D))), L.streakSub.replace('{t}', dur(targetMs)));
    tile(L.week, dur(days.reduce((s, d) => s + d.focusedMs, 0)));
    tile(L.bestDay, dur(bestDayMs(recs)));
    inner.append(tiles);

    // ---- 7-day column chart ----
    inner.append(el('h3', 'chart-title', L.week));
    inner.append(this.chart(days, targetMs, S));

    // ---- table view (same numbers, for reading / accessibility) ----
    const det = el('details', 'history-table');
    det.append(el('summary', '', L.showTable));
    const table = el('table');
    const hr = el('tr');
    hr.append(el('th', '', L.colDay), el('th', '', L.colTime), el('th', '', L.colSessions));
    table.append(hr);
    for (const d of [...days].reverse()) {
      const tr = el('tr');
      tr.append(el('td', '', this.dayName(d.day, now, true)), el('td', '', dur(d.focusedMs)), el('td', '', toDigits(d.sessions, D)));
      table.append(tr);
    }
    det.append(table);
    inner.append(det);

    inner.append(el('p', 'history-note', L.historyPrivate));
    inner.append(button('🗑 ' + L.clearHistory, () => {
      if (confirm(L.clearConfirm)) { this.history.clear(); this.build(); }
    }));
  }

  private dayName(day: Date, now: Date, long = false) {
    const L = t();
    const same = day.toDateString() === now.toDateString();
    if (same) return L.todayLabel;
    const name = L.weekdaysShort[day.getDay()];
    return long ? `${name} ${toDigits(day.getDate(), this.settings().digits)}` : name;
  }

  private chart(days: ReturnType<typeof lastDays>, targetMs: number, S: Settings) {
    const L = t();
    const now = new Date();
    const dur = (ms: number) => formatDuration(ms, S.uiLang, S.digits);
    // bars: the eye colour's hue, lightness kept in the dark-mode chart band
    const barColor = clampLightness(S.eyeColor, 0.49, 0.69);
    const maxMs = Math.max(...days.map((d) => d.focusedMs));
    const scale = Math.max(maxMs, targetMs * 1.25, 30 * 60_000);
    const maxIdx = maxMs > 0 ? days.findIndex((d) => d.focusedMs === maxMs) : -1;

    const wrap = el('div', 'chart');
    const plot = el('div', 'plot');
    const goal = el('div', 'goal');
    goal.style.bottom = `${(targetMs / scale) * 100}%`;
    goal.append(el('span', '', `${L.goal} ${dur(targetMs)}`));
    plot.append(goal);

    const tip = el('div', 'chart-tip');
    tip.style.display = 'none';
    const showTip = (slot: HTMLElement, d: (typeof days)[number]) => {
      tip.innerHTML = '';
      tip.append(el('strong', '', dur(d.focusedMs)), el('span', '', ' · ' + this.dayName(d.day, now, true)));
      tip.style.display = '';
      const r = slot.getBoundingClientRect();
      const p = wrap.getBoundingClientRect();
      tip.style.left = `${r.left - p.left + r.width / 2}px`;
    };

    days.forEach((d, i) => {
      const slot = el('button', 'slot');
      slot.setAttribute('aria-label', `${this.dayName(d.day, now, true)}: ${dur(d.focusedMs)}`);
      const bar = el('div', 'bar');
      bar.style.height = `${(d.focusedMs / scale) * 100}%`;
      bar.style.background = barColor;
      if (d.focusedMs === 0) bar.classList.add('empty');
      // label selectively: today and the best day only
      if ((i === 6 || i === maxIdx) && d.focusedMs > 0) {
        const v = el('div', 'bar-value', dur(d.focusedMs));
        v.style.bottom = `calc(${(d.focusedMs / scale) * 100}% + 6px)`;
        slot.append(v);
      }
      slot.append(bar);
      for (const ev of ['pointerenter', 'pointerdown', 'focus'] as const) slot.addEventListener(ev, () => showTip(slot, d));
      slot.addEventListener('pointerleave', () => { tip.style.display = 'none'; });
      slot.addEventListener('blur', () => { tip.style.display = 'none'; });
      plot.append(slot);
    });

    const axis = el('div', 'axis');
    for (const d of days) axis.append(el('span', d.day.toDateString() === now.toDateString() ? 'today' : '', this.dayName(d.day, now)));
    wrap.append(tip, plot, axis);
    return wrap;
  }
}
