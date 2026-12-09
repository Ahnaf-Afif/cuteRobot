// First-run introduction: 3 short screens (what the robot does; privacy and
// permissions one by one; add to home screen). Can be reopened from Settings.
import { notifyPermission, requestNotifyPermission } from '../platform/alerts';
import { canInstall, onInstallChange, promptInstall } from '../platform/pwa';
import type { StorageLike } from '../core/settings';
import { isStandalone } from '../platform/screen';
import { t } from './i18n';
import { button } from './settingsPanel';

const DONE_KEY = 'robo.onboarded.v1';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}

type PermState = 'unknown' | 'granted' | 'denied' | 'insecure';

export interface OnboardingDeps {
  storage: StorageLike | null;
  /** turn motion reactions on (needs a tap on iPad-style browsers) */
  enableMotion: () => Promise<boolean>;
  onClose: () => void;
}

const motionNeedsPermission = () =>
  typeof DeviceMotionEvent !== 'undefined' &&
  typeof (DeviceMotionEvent as unknown as { requestPermission?: unknown }).requestPermission === 'function';

export class Onboarding {
  readonly el = el('div', 'panel onboarding');
  isOpen = false;
  private page = 0;
  private perms: Record<'camera' | 'notify' | 'motion', PermState> = { camera: 'unknown', notify: 'unknown', motion: 'unknown' };

  constructor(private d: OnboardingDeps) {
    this.el.style.display = 'none';
    for (const ev of ['pointerdown', 'pointerup', 'pointermove'] as const) this.el.addEventListener(ev, (x) => x.stopPropagation());
    onInstallChange(() => { if (this.isOpen && this.page === 2) this.build(); });
  }

  /** first run only */
  get needed() {
    try { return this.d.storage?.getItem(DONE_KEY) !== '1'; } catch { return false; }
  }

  open() {
    this.page = 0;
    this.isOpen = true;
    void this.readPerms().then(() => { if (this.isOpen) this.build(); });
    this.build();
    this.el.style.display = '';
  }

  close() {
    this.isOpen = false;
    this.el.style.display = 'none';
    try { this.d.storage?.setItem(DONE_KEY, '1'); } catch { /* private mode */ }
    this.d.onClose();
  }

  private async readPerms() {
    const n = notifyPermission();
    this.perms.notify = n === 'granted' ? 'granted' : n === 'denied' ? 'denied' : n === 'unsupported' ? 'insecure' : 'unknown';
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) { this.perms.camera = 'insecure'; return; }
    try {
      const st = await navigator.permissions.query({ name: 'camera' as PermissionName });
      this.perms.camera = st.state === 'granted' ? 'granted' : st.state === 'denied' ? 'denied' : 'unknown';
    } catch { /* not supported: stays unknown */ }
  }

  private async ask(kind: 'camera' | 'notify' | 'motion') {
    if (kind === 'camera') {
      try {
        // only to show the browser's permission prompt; the stream is closed at once
        const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
        s.getTracks().forEach((tr) => tr.stop());
        this.perms.camera = 'granted';
      } catch { this.perms.camera = 'denied'; }
    } else if (kind === 'notify') {
      const r = await requestNotifyPermission();
      this.perms.notify = r === 'granted' ? 'granted' : r === 'unsupported' ? 'insecure' : 'denied';
    } else {
      this.perms.motion = (await this.d.enableMotion()) ? 'granted' : 'denied';
    }
    if (this.isOpen) this.build();
  }

  private build() {
    const L = t();
    this.el.innerHTML = '';
    const inner = el('div', 'ob-inner');
    const list = (items: string[]) => {
      const ul = el('ul');
      for (const s of items) ul.append(el('li', '', s));
      return ul;
    };

    if (this.page === 0) {
      inner.append(el('h2', '', L.ob1Title), list(L.ob1Points));
    } else if (this.page === 1) {
      inner.append(el('h2', '', L.ob2Title), list(L.ob2Points), el('p', '', L.ob2Perms));
      const row = (kind: 'camera' | 'notify' | 'motion', name: string, why: string) => {
        const r = el('div', 'perm');
        const txt = el('div', 'perm-text');
        txt.append(el('div', 'perm-name', name), el('div', 'perm-why', why));
        r.append(txt);
        const st = this.perms[kind];
        if (st === 'granted') r.append(el('span', 'perm-state', L.permGranted));
        else if (st === 'denied') r.append(el('span', 'perm-state', L.permDenied));
        else if (st === 'insecure') r.append(el('span', 'perm-state', L.permNeedsHttps));
        else r.append(button(L.permAllow, () => void this.ask(kind), 'primary'));
        inner.append(r);
      };
      row('camera', L.permCamera, L.permCameraWhy);
      row('notify', L.permNotify, L.permNotifyWhy);
      if (motionNeedsPermission()) row('motion', L.permMotion, L.permMotionWhy);
    } else {
      inner.append(el('h2', '', L.ob3Title));
      if (isStandalone()) inner.append(el('p', '', L.ob3Installed));
      else {
        inner.append(el('p', '', L.ob3Text));
        if (canInstall()) inner.append(button(L.install, () => void promptInstall(), 'primary big'));
        else inner.append(el('p', '', L.ob3Manual));
      }
      inner.append(el('p', '', L.ob3Tip));
    }

    const nav = el('div', 'ob-nav');
    const dots = el('div', 'dots');
    for (let i = 0; i < 3; i++) dots.append(el('i', i === this.page ? 'on' : ''));
    const right = el('div', 'ob-actions');
    if (this.page < 2) {
      right.append(button(L.obSkip, () => this.close()), button(L.obNext, () => { this.page++; this.build(); }, 'primary'));
    } else {
      right.append(button(L.obDone, () => this.close(), 'primary big'));
    }
    nav.append(dots, right);
    inner.append(nav);
    this.el.append(inner);
  }
}
