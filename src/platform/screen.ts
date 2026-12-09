// Browser screen helpers: wake lock, fullscreen, safe storage.
import type { StorageLike } from '../core/settings';

export function safeLocalStorage(): StorageLike | null {
  try {
    const k = '__robo_test__';
    window.localStorage.setItem(k, '1');
    window.localStorage.removeItem(k);
    return window.localStorage;
  } catch {
    return null;
  }
}

export type WakeLockStatus = 'active' | 'unsupported' | 'insecure' | 'failed';

/** Keeps the screen on while the page is visible; re-acquires after tab switches. */
export class WakeLockKeeper {
  private sentinel: WakeLockSentinel | null = null;
  private wanted = false;
  status: WakeLockStatus = 'failed';

  constructor() {
    document.addEventListener('visibilitychange', () => {
      if (this.wanted && document.visibilityState === 'visible') void this.acquire();
    });
  }

  async enable(): Promise<WakeLockStatus> {
    this.wanted = true;
    return this.acquire();
  }

  private async acquire(): Promise<WakeLockStatus> {
    if (!window.isSecureContext) return (this.status = 'insecure');
    if (!('wakeLock' in navigator)) return (this.status = 'unsupported');
    if (this.sentinel && !this.sentinel.released) return (this.status = 'active');
    try {
      this.sentinel = await navigator.wakeLock.request('screen');
      this.sentinel.addEventListener('release', () => { this.sentinel = null; });
      return (this.status = 'active');
    } catch {
      return (this.status = 'failed');
    }
  }
}

export function fullscreenSupported(): boolean {
  return !!document.documentElement.requestFullscreen;
}

export function isFullscreen(): boolean {
  return !!document.fullscreenElement;
}

export async function enterFullscreen(): Promise<boolean> {
  if (isFullscreen()) return true;
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    return true;
  } catch {
    return false;
  }
}

export async function toggleFullscreen(): Promise<boolean> {
  try {
    if (isFullscreen()) { await document.exitFullscreen(); return true; }
    return enterFullscreen();
  } catch {
    return false;
  }
}

/** Is this an installed PWA / standalone window (fullscreen already)? */
export function isStandalone(): boolean {
  try {
    return matchMedia('(display-mode: fullscreen)').matches || matchMedia('(display-mode: standalone)').matches;
  } catch {
    return false;
  }
}
