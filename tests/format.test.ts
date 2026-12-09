import { describe, expect, it } from 'vitest';
import { formatBanglaDate, formatClock, formatDate, partOfDayBn, toBangla, toDigits } from '../src/core/time/format';

describe('digits', () => {
  it('converts to Bangla digits', () => {
    expect(toDigits('10:25', 'bn')).toBe('১০:২৫');
    expect(toDigits(2026, 'bn')).toBe('২০২৬');
    expect(toDigits('0123456789', 'bn')).toBe('০১২৩৪৫৬৭৮৯');
    expect(toDigits('10:25', 'en')).toBe('10:25');
  });
});

describe('clock', () => {
  const d = new Date(2026, 11, 9, 14, 5, 7);
  it('12h Bangla with part of day', () => {
    expect(formatClock(d, { h24: false, seconds: false, digits: 'bn', lang: 'bn' }))
      .toEqual({ hm: '২:০৫', sec: '', period: 'দুপুর' });
  });
  it('24h English with seconds', () => {
    expect(formatClock(d, { h24: true, seconds: true, digits: 'en', lang: 'en' }))
      .toEqual({ hm: '14:05', sec: '07', period: '' });
  });
  it('midnight and noon in 12h', () => {
    expect(formatClock(new Date(2026, 0, 1, 0, 0), { h24: false, seconds: false, digits: 'en', lang: 'en' }).hm).toBe('12:00');
    expect(formatClock(new Date(2026, 0, 1, 12, 30), { h24: false, seconds: false, digits: 'en', lang: 'en' }).period).toBe('PM');
  });
  it('part of day words', () => {
    expect(partOfDayBn(5)).toBe('ভোর');
    expect(partOfDayBn(9)).toBe('সকাল');
    expect(partOfDayBn(16)).toBe('বিকেল');
    expect(partOfDayBn(19)).toBe('সন্ধ্যা');
    expect(partOfDayBn(23)).toBe('রাত');
    expect(partOfDayBn(2)).toBe('রাত');
  });
});

describe('Gregorian date', () => {
  it('Bangla names and digits (spec example)', () => {
    expect(formatDate(new Date(2026, 11, 9), 'bn', 'bn')).toBe('বুধবার, ৯ ডিসেম্বর ২০২৬');
  });
  it('English', () => {
    expect(formatDate(new Date(2026, 11, 9), 'en', 'en')).toBe('Wednesday, 9 December 2026');
  });
});

describe('Bangla calendar (Bangladesh revised 2019)', () => {
  const bd = (y: number, m: number, d: number) => toBangla(new Date(y, m - 1, d));
  it('Pohela Boishakh is 14 April', () => {
    expect(bd(2026, 4, 14)).toEqual({ day: 1, month: 0, year: 1433 });
    expect(bd(2026, 4, 13)).toEqual({ day: 30, month: 11, year: 1432 });
  });
  it('national day anchors', () => {
    expect(bd(2025, 12, 16)).toEqual({ day: 1, month: 8, year: 1432 }); // 1 Poush
    expect(bd(2026, 2, 21)).toEqual({ day: 8, month: 10, year: 1432 }); // 8 Falgun
    expect(bd(2026, 3, 26)).toEqual({ day: 12, month: 11, year: 1432 }); // 12 Chaitra
    expect(bd(2024, 2, 21)).toEqual({ day: 8, month: 10, year: 1430 }); // leap year
    expect(bd(2024, 3, 26)).toEqual({ day: 12, month: 11, year: 1430 });
    expect(bd(2026, 5, 8)).toEqual({ day: 25, month: 0, year: 1433 }); // 25 Boishakh (Rabindra Jayanti)
    expect(bd(2026, 5, 25)).toEqual({ day: 11, month: 1, year: 1433 }); // 11 Jyoishtho (Nazrul Jayanti)
  });
  it('Falgun has 30 days in a leap year, 29 otherwise', () => {
    expect(bd(2024, 3, 14)).toEqual({ day: 30, month: 10, year: 1430 }); // 30 Falgun (leap)
    expect(bd(2024, 3, 15)).toEqual({ day: 1, month: 11, year: 1430 });
    expect(bd(2026, 3, 14)).toEqual({ day: 29, month: 10, year: 1432 });
    expect(bd(2026, 3, 15)).toEqual({ day: 1, month: 11, year: 1432 });
  });
  it('every day of several years maps to a valid, consecutive date', () => {
    let prev = toBangla(new Date(2019, 0, 1));
    for (let i = 1; i < 365 * 8; i++) {
      const cur = toBangla(new Date(2019, 0, 1 + i));
      const sameMonth = cur.month === prev.month && cur.year === prev.year && cur.day === prev.day + 1;
      const nextMonth = cur.day === 1 && (cur.month === prev.month + 1 || (prev.month === 11 && cur.month === 0 && cur.year === prev.year + 1));
      expect(sameMonth || nextMonth).toBe(true);
      prev = cur;
    }
  });
  it('formats', () => {
    expect(formatBanglaDate(new Date(2026, 11, 9), 'bn')).toBe('২৪ অগ্রহায়ণ ১৪৩৩ বঙ্গাব্দ');
  });
});
