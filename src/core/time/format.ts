// Clock and date formatting: Bangla / English digits, Gregorian date with
// Bangla or English names, and the Bangladesh revised (2019) Bangla calendar.

export type Digits = 'bn' | 'en';
export type Lang = 'bn' | 'en';

const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

export function toDigits(s: string | number, digits: Digits): string {
  const str = String(s);
  return digits === 'bn' ? str.replace(/[0-9]/g, (d) => BN_DIGITS[+d]) : str;
}

const pad2 = (n: number) => (n < 10 ? '0' : '') + n;

export const BN_WEEKDAYS = ['রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'];
export const EN_WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর',
];
export const EN_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];
export const BANGLA_MONTHS = [
  'বৈশাখ', 'জ্যৈষ্ঠ', 'আষাঢ়', 'শ্রাবণ', 'ভাদ্র', 'আশ্বিন',
  'কার্তিক', 'অগ্রহায়ণ', 'পৌষ', 'মাঘ', 'ফাল্গুন', 'চৈত্র',
];

export interface ClockOptions { h24: boolean; seconds: boolean; digits: Digits; lang: Lang }

export interface ClockParts {
  /** "10:25" (digits applied) */
  hm: string;
  /** "30" or "" */
  sec: string;
  /** "সকাল" / "AM" in 12h mode, "" in 24h */
  period: string;
}

/** Bangla part-of-day word for an hour 0..23. */
export function partOfDayBn(hour: number): string {
  if (hour >= 4 && hour < 6) return 'ভোর';
  if (hour >= 6 && hour < 12) return 'সকাল';
  if (hour >= 12 && hour < 15) return 'দুপুর';
  if (hour >= 15 && hour < 18) return 'বিকেল';
  if (hour >= 18 && hour < 20) return 'সন্ধ্যা';
  return 'রাত';
}

export function formatClock(d: Date, o: ClockOptions): ClockParts {
  const H = d.getHours();
  let h = H;
  let period = '';
  if (!o.h24) {
    h = H % 12 === 0 ? 12 : H % 12;
    period = o.lang === 'bn' ? partOfDayBn(H) : H < 12 ? 'AM' : 'PM';
  }
  const hm = `${o.h24 ? pad2(h) : h}:${pad2(d.getMinutes())}`;
  return {
    hm: toDigits(hm, o.digits),
    sec: o.seconds ? toDigits(pad2(d.getSeconds()), o.digits) : '',
    period,
  };
}

/** "বুধবার, ৯ ডিসেম্বর ২০২৬" / "Wednesday, 9 December 2026" */
export function formatDate(d: Date, lang: Lang, digits: Digits): string {
  const wd = (lang === 'bn' ? BN_WEEKDAYS : EN_WEEKDAYS)[d.getDay()];
  const mo = (lang === 'bn' ? BN_MONTHS : EN_MONTHS)[d.getMonth()];
  return `${wd}, ${toDigits(d.getDate(), digits)} ${mo} ${toDigits(d.getFullYear(), digits)}`;
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export interface BanglaDate { day: number; month: number; year: number }

/**
 * Bangladesh revised Bangla calendar (in use since 1426 / 2019):
 * - 1 Boishakh = 14 April
 * - Boishakh … Ashwin: 31 days; Kartik … Poush, Magh, Chaitra: 30 days
 * - Falgun: 29 days, 30 in a Gregorian leap year (the year containing that Falgun's February)
 * Known anchors: 16 Dec = 1 Poush, 21 Feb = 8 Falgun, 26 Mar = 12 Chaitra.
 * The date changes at midnight (civil calendar).
 */
export function toBangla(d: Date): BanglaDate {
  const y = d.getFullYear();
  const startThis = Date.UTC(y, 3, 14);
  const today = Date.UTC(y, d.getMonth(), d.getDate());
  const startYear = today >= startThis ? y : y - 1;
  const start = Date.UTC(startYear, 3, 14);
  let offset = Math.round((today - start) / 86400000);
  const falgun = isLeap(startYear + 1) ? 30 : 29;
  const lengths = [31, 31, 31, 31, 31, 31, 30, 30, 30, 30, falgun, 30];
  let m = 0;
  while (m < 11 && offset >= lengths[m]) { offset -= lengths[m]; m++; }
  return { day: offset + 1, month: m, year: startYear - 593 };
}

/** "২৪ অগ্রহায়ণ ১৪৩৩ বঙ্গাব্দ" */
export function formatBanglaDate(d: Date, digits: Digits): string {
  const b = toBangla(d);
  return `${toDigits(b.day, digits)} ${BANGLA_MONTHS[b.month]} ${toDigits(b.year, digits)} বঙ্গাব্দ`;
}

// ---------------- durations (Focus Mode) ----------------

/** Stopwatch style: "25:00", "1:05:09". */
export function formatTimer(ms: number, digits: Digits): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const str = h > 0 ? `${h}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
  return toDigits(str, digits);
}

/** Words: "১ ঘণ্টা ২০ মিনিট", "45 min", "৩৬ সেকেন্ড" (under a minute). Rounds down. */
export function formatDuration(ms: number, lang: Lang, digits: Digits): string {
  if (ms >= 1000 && ms < 60000) return `${toDigits(Math.floor(ms / 1000), digits)} ${lang === 'bn' ? 'সেকেন্ড' : 's'}`;
  const mins = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const H = lang === 'bn' ? 'ঘণ্টা' : 'h';
  const M = lang === 'bn' ? 'মিনিট' : 'min';
  const parts: string[] = [];
  if (h > 0) parts.push(`${toDigits(h, digits)} ${H}`);
  if (m > 0 || h === 0) parts.push(`${toDigits(m, digits)} ${M}`);
  return parts.join(' ');
}