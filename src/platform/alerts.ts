// Focus Mode alerts: generated sounds (Web Audio, no files), vibration and
// system notifications. These are the ONLY sounds the app makes, and every one
// of them can be switched off in the settings.
import type { AlertSound } from '../core/settings';

type Wave = OscillatorType;

export class AlertAudio {
  private ctx: AudioContext | null = null;

  /** Call from a user gesture (the "start" tap): browsers only allow audio after one. */
  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
      }
      void this.ctx.resume();
    } catch { /* no audio: alerts stay silent */ }
  }

  get available() { return this.ctx !== null; }

  /** strength 1 = soft (level 2), 2 = stronger (level 3) */
  play(kind: AlertSound, strength: 1 | 2, volume: number) {
    const ctx = this.ctx;
    if (!ctx || volume <= 0) return;
    if (ctx.state === 'suspended') void ctx.resume();
    const v = Math.min(1, volume) * (strength === 2 ? 0.55 : 0.32);
    const repeats = strength === 2 ? 3 : 1;
    const gap = kind === 'bell' ? 1.1 : 0.75;
    for (let r = 0; r < repeats; r++) {
      const t = ctx.currentTime + 0.02 + r * gap;
      switch (kind) {
        case 'chime':
          this.tone(t, 880, 0.45, 'sine', v);
          this.tone(t + 0.16, 1318.5, 0.6, 'sine', v * 0.8);
          break;
        case 'bell':
          this.tone(t, 660, 1.2, 'sine', v);
          this.tone(t, 660 * 2.76, 0.5, 'sine', v * 0.25);
          this.tone(t, 660 * 5.4, 0.25, 'sine', v * 0.1);
          break;
        case 'soft':
          this.tone(t, 440, 0.7, 'triangle', v * 0.9, undefined, 0.08);
          this.tone(t + 0.25, 554.4, 0.8, 'triangle', v * 0.8, undefined, 0.08);
          break;
        case 'bubble':
          this.tone(t, 420, 0.18, 'sine', v, 900);
          this.tone(t + 0.2, 520, 0.2, 'sine', v, 1100);
          break;
      }
    }
  }

  /** short happy arpeggio (only if "celebration sound" is on; default off) */
  celebrate(volume: number) {
    const ctx = this.ctx;
    if (!ctx || volume <= 0) return;
    const v = Math.min(1, volume) * 0.25;
    const t = ctx.currentTime + 0.02;
    [523.3, 659.3, 784, 1046.5].forEach((f, i) => this.tone(t + i * 0.09, f, 0.35, 'sine', v));
  }

  private tone(t: number, freq: number, dur: number, type: Wave, gain: number, sweepTo?: number, attack = 0.01) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (sweepTo) o.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}

export function vibrate(pattern: number | number[]) {
  try { navigator.vibrate?.(pattern); } catch { /* tablets often have no vibration motor */ }
}

export type NotifyPermission = NotificationPermission | 'unsupported';

export function notifyPermission(): NotifyPermission {
  return typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
}

/** Ask once (needs a user gesture on some browsers). */
export async function requestNotifyPermission(): Promise<NotifyPermission> {
  if (typeof Notification === 'undefined' || !window.isSecureContext) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  try { return await Notification.requestPermission(); } catch { return 'denied'; }
}

/** System notification. Android Chrome only allows them through the service worker. */
export async function notify(title: string, body: string): Promise<boolean> {
  if (notifyPermission() !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, { body, tag: 'focus', icon: './icon.svg' });
      return true;
    }
  } catch { /* fall back below */ }
  try {
    new Notification(title, { body, tag: 'focus' });
    return true;
  } catch {
    return false;
  }
}

/** Minimal service worker (notifications now; offline caching comes in Phase 5). */
export function registerServiceWorker() {
  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register('./sw.js').catch(() => { /* not fatal */ });
}
