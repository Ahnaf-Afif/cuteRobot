// Finished study sessions, stored locally only (numbers, no camera data).
import type { SessionType, StorageLike } from '../settings';

export interface SessionRecord {
  /** wall-clock times (ms since epoch) */
  start: number;
  end: number;
  type: SessionType;
  focusedMs: number;
  distractedMs: number;
  distractions: number;
  longestStreakMs: number;
}

const KEY = 'robo.history.v1';
const MAX_RECORDS = 1000;
const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0);

function clean(raw: unknown): SessionRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (!n(r.start) || !n(r.end)) return null;
  const type = r.type === 'pomodoro' || r.type === 'target' ? r.type : 'free';
  return {
    start: n(r.start), end: n(r.end), type,
    focusedMs: n(r.focusedMs), distractedMs: n(r.distractedMs),
    distractions: Math.round(n(r.distractions)), longestStreakMs: n(r.longestStreakMs),
  };
}

export class HistoryStore {
  private records: SessionRecord[];

  constructor(private storage: StorageLike | null) {
    this.records = this.load();
  }

  all(): readonly SessionRecord[] { return this.records; }

  add(r: SessionRecord) {
    const c = clean(r);
    if (!c) return;
    this.records.push(c);
    if (this.records.length > MAX_RECORDS) this.records.splice(0, this.records.length - MAX_RECORDS);
    this.save();
  }

  clear() {
    this.records = [];
    this.save();
  }

  /** longest focused time in one session */
  bestFocusedMs(): number {
    return this.records.reduce((m, r) => Math.max(m, r.focusedMs), 0);
  }

  /** total focused time of sessions that started on the same local day as `day` */
  dayTotalMs(day: Date): number {
    const y = day.getFullYear(), m = day.getMonth(), d = day.getDate();
    return this.records.reduce((sum, r) => {
      const s = new Date(r.start);
      return s.getFullYear() === y && s.getMonth() === m && s.getDate() === d ? sum + r.focusedMs : sum;
    }, 0);
  }

  private load(): SessionRecord[] {
    try {
      const s = this.storage?.getItem(KEY);
      const arr = s ? JSON.parse(s) : [];
      return Array.isArray(arr) ? arr.map(clean).filter((r): r is SessionRecord => r !== null) : [];
    } catch {
      return [];
    }
  }

  private save() {
    try { this.storage?.setItem(KEY, JSON.stringify(this.records)); } catch { /* storage full: keep in memory */ }
  }
}
