import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, PURE_BLACK, sanitize, SettingsStore, type StorageLike } from '../src/core/settings';

class MemStorage implements StorageLike {
  data = new Map<string, string>();
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) { this.data.set(k, v); }
  removeItem(k: string) { this.data.delete(k); }
}

describe('settings', () => {
  it('defaults to pure black background', () => {
    expect(DEFAULT_SETTINGS.bgColor).toBe('#000000');
    expect(new SettingsStore(null).get().bgColor).toBe(PURE_BLACK);
  });

  it('is English-only, also for settings saved in Bangla by older versions', () => {
    expect(DEFAULT_SETTINGS.uiLang).toBe('en');
    const s = sanitize({ uiLang: 'bn', digits: 'bn', showBanglaDate: true });
    expect([s.uiLang, s.digits, s.showBanglaDate]).toEqual(['en', 'en', false]);
  });

  it('persists and reloads', () => {
    const mem = new MemStorage();
    const a = new SettingsStore(mem);
    a.set({ eyeColor: '#ff6fc8', bgColor: '#0a0f1e', clock24h: true });
    const b = new SettingsStore(mem);
    expect(b.get().eyeColor).toBe('#FF6FC8');
    expect(b.get().bgColor).toBe('#0A0F1E');
    expect(b.get().clock24h).toBe(true);
  });

  it('survives corrupt storage and throwing storage', () => {
    const mem = new MemStorage();
    mem.setItem('robo.settings.v1', '{not json');
    expect(new SettingsStore(mem).get()).toEqual(DEFAULT_SETTINGS);
    const broken: StorageLike = {
      getItem() { throw new Error('blocked'); },
      setItem() { throw new Error('full'); },
      removeItem() { throw new Error('x'); },
    };
    const s = new SettingsStore(broken);
    expect(() => s.set({ glow: false })).not.toThrow();
    expect(s.get().glow).toBe(false);
  });

  it('sanitizes invalid values', () => {
    const s = sanitize({ eyeColor: 'red', glowStrength: 9, layout: 'weird', playfulness: 7, clockColor: 'follow' });
    expect(s.eyeColor).toBe(DEFAULT_SETTINGS.eyeColor);
    expect(s.glowStrength).toBe(1);
    expect(s.layout).toBe('eyesClock');
    expect(s.playfulness).toBe(DEFAULT_SETTINGS.playfulness);
    expect(s.clockColor).toBe('follow');
  });

  it('export / import JSON', () => {
    const a = new SettingsStore(null);
    a.set({ eyeColor: '#45FF8A', digits: 'en' });
    const json = a.exportJson();
    const b = new SettingsStore(null);
    expect(b.importJson(json)).toBe(true);
    expect(b.get()).toEqual(a.get());
    expect(b.importJson('nope')).toBe(false);
  });

  it('reset returns to defaults', () => {
    const s = new SettingsStore(new MemStorage());
    s.set({ bgColor: '#10061A', glow: false });
    s.reset();
    expect(s.get()).toEqual(DEFAULT_SETTINGS);
  });
});
