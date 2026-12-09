import { UI_CONFIG } from '../config';

let host: HTMLElement | null = null;
const shown = new Set<string>();

/** Small dismissible note. `once` keys are shown only once per page load. */
export function toast(text: string, opts: { once?: string; ms?: number } = {}) {
  if (opts.once) {
    if (shown.has(opts.once)) return;
    shown.add(opts.once);
  }
  if (!host) {
    host = document.createElement('div');
    host.id = 'toasts';
    document.body.appendChild(host);
  }
  const el = document.createElement('div');
  el.className = 'toast';
  const span = document.createElement('span');
  span.textContent = text;
  const x = document.createElement('button');
  x.textContent = '✕';
  x.setAttribute('aria-label', 'close');
  el.append(span, x);
  const remove = () => el.remove();
  x.addEventListener('pointerup', (e) => { e.stopPropagation(); remove(); });
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
  host.appendChild(el);
  setTimeout(remove, opts.ms ?? UI_CONFIG.toastMs);
}
