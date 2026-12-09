// Installable app (PWA): service worker registration, "Add to Home screen"
// prompt, and safe updates (a new version switches in only when nothing
// important is running, then the page reloads once).

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const UPDATED_KEY = 'robo.updated';

export function canInstall() { return deferred !== null; }

/** called when installability changes (prompt became available / app installed) */
export function onInstallChange(fn: () => void) { listeners.add(fn); return () => listeners.delete(fn); }

export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null;
  try {
    await e.prompt();
    const r = await e.userChoice;
    return r.outcome === 'accepted';
  } catch {
    return false;
  } finally {
    listeners.forEach((f) => f());
  }
}

export interface PwaOptions {
  /** is it OK to reload the page right now (no study session, no open panel)? */
  canReload: () => boolean;
}

/** true once after an update reload (show a small note) */
export function justUpdated(): boolean {
  try {
    const v = sessionStorage.getItem(UPDATED_KEY) === '1';
    sessionStorage.removeItem(UPDATED_KEY);
    return v;
  } catch {
    return false;
  }
}

export function initPwa(opts: PwaOptions) {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // we show our own button (onboarding / settings)
    deferred = e as InstallPromptEvent;
    listeners.forEach((f) => f());
  });
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()); });

  if (!('serviceWorker' in navigator) || !window.isSecureContext) return;
  let switching = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!switching) return; // first install: nothing to reload
    location.reload();
  });

  const activateWhenSafe = (w: ServiceWorker) => {
    const tryNow = () => {
      if (!opts.canReload()) { setTimeout(tryNow, 30_000); return; }
      switching = true;
      try { sessionStorage.setItem(UPDATED_KEY, '1'); } catch { /* ignore */ }
      w.postMessage('skipWaiting');
    };
    tryNow();
  };

  navigator.serviceWorker.register('./sw.js').then((reg) => {
    if (reg.waiting && navigator.serviceWorker.controller) activateWhenSafe(reg.waiting);
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && navigator.serviceWorker.controller) activateWhenSafe(w);
      });
    });
    // the app stays open for days: look for a new version now and then
    setInterval(() => { void reg.update().catch(() => {}); }, 6 * 60 * 60 * 1000);
  }).catch(() => { /* not fatal: works without offline support */ });
}
