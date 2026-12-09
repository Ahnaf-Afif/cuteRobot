import type { Layout } from '../core/layout';
import type { Settings } from '../core/settings';
import { formatBanglaDate, formatClock, formatDate } from '../core/time/format';

/** DOM clock: big time, Bangla/English date, optional Bangla calendar date. */
export class ClockView {
  private last = '';
  private time = document.createElement('div');
  private date = document.createElement('div');
  private bdate = document.createElement('div');

  constructor(private el: HTMLElement) {
    this.time.className = 'time';
    this.date.className = 'date';
    this.bdate.className = 'bdate';
    el.append(this.time, this.date, this.bdate);
  }

  update(now: Date, s: Settings, layout: Layout, drift: { x: number; y: number }, brightness: number) {
    const c = layout.clock;
    const el = this.el;
    el.style.display = c.show ? '' : 'none';
    if (!c.show) return;

    const parts = formatClock(now, { h24: s.clock24h, seconds: s.showSeconds, digits: s.digits, lang: s.uiLang });
    const dateStr = s.showDate ? formatDate(now, s.uiLang, s.digits) : '';
    const bStr = s.showDate && s.showBanglaDate ? formatBanglaDate(now, s.digits) : '';
    const key = [parts.hm, parts.sec, parts.period, dateStr, bStr].join('|');
    if (key !== this.last) {
      this.last = key;
      this.time.innerHTML = '';
      this.time.append(parts.hm);
      if (parts.sec) this.time.append(span('sec', parts.sec));
      if (parts.period) this.time.append(span('period', parts.period));
      this.date.textContent = dateStr;
      this.bdate.textContent = bStr;
      this.date.style.display = dateStr ? '' : 'none';
      this.bdate.style.display = bStr ? '' : 'none';
    }

    el.style.left = `${c.cx + drift.x}px`;
    el.style.top = `${c.cy + drift.y}px`;
    el.style.fontSize = `${c.timePx}px`;
    this.date.style.fontSize = `${c.datePx}px`;
    this.bdate.style.fontSize = `${c.datePx * 0.9}px`;
    el.style.color = s.clockColor === 'follow' ? s.eyeColor : s.clockColor;
    // clock is a bit dimmer than the eyes so they stay the hero
    el.style.opacity = String(0.78 * brightness);
  }
}

function span(cls: string, text: string) {
  const s = document.createElement('span');
  s.className = cls;
  s.textContent = text;
  return s;
}
