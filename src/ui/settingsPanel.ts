import {
  ALERT_SOUNDS, BG_COLOR_PRESETS, EYE_COLOR_PRESETS, LAYOUT_MODES, PURE_BLACK, SESSION_TYPES,
  type Settings, type SettingsStore,
} from '../core/settings';
import { toDigits } from '../core/time/format';
import { t } from './i18n';
import { toast } from './toast';

type Sync = (s: Settings) => void;

/** Full-screen black settings panel with a live eye preview on top. */
export class SettingsPanel {
  readonly el = document.createElement('div');
  readonly preview = document.createElement('canvas');
  private body = document.createElement('div');
  private syncs: Sync[] = [];
  private lang: string;
  isOpen = false;

  constructor(
    private store: SettingsStore,
    private actions: {
      openGallery: () => void; toggleDebug: () => void; onClose: () => void; testSound: () => void; testRobotSound: () => void;
      openHistory: () => void; openOnboarding: () => void; canInstall: () => boolean; install: () => void;
    },
  ) {
    this.el.className = 'panel';
    this.el.style.display = 'none';
    this.preview.className = 'preview';
    this.lang = store.get().uiLang;
    this.build();
    store.subscribe((s) => {
      if (!this.isOpen) return;
      if (s.uiLang !== this.lang) { this.lang = s.uiLang; this.build(); return; }
      for (const f of this.syncs) f(s);
    });
    // keep touches inside the panel from reaching the robot
    for (const ev of ['pointerdown', 'pointerup', 'pointermove'] as const) {
      this.el.addEventListener(ev, (e) => e.stopPropagation());
    }
  }

  open() {
    this.isOpen = true;
    this.lang = this.store.get().uiLang;
    this.build();
    this.el.style.display = '';
  }

  close() {
    this.isOpen = false;
    this.el.style.display = 'none';
    this.actions.onClose();
  }

  private build() {
    const s = this.store.get();
    const L = t();
    this.syncs = [];
    this.el.innerHTML = '';

    const head = div('panel-head');
    const h2 = document.createElement('h2');
    h2.textContent = L.settings;
    head.append(h2, button(L.close + ' ✕', () => this.close(), 'primary'));

    this.body = div('panel-body');
    const inner = div('inner');
    this.body.append(inner);
    this.el.append(head, this.preview, this.body);

    const set = (p: Partial<Settings>) => this.store.set(p);

    // ---- look ----
    inner.append(section(L.secLook,
      row(L.eyeColor, this.colorPicker(EYE_COLOR_PRESETS.map((p) => p.color), (st) => st.eyeColor, (c) => set({ eyeColor: c }))),
      row(L.bgColor, this.colorPicker(BG_COLOR_PRESETS, (st) => st.bgColor, (c) => set({ bgColor: c }))),
      row('', this.blackButton()),
      row(L.glow, this.toggle((st) => st.glow, (v) => set({ glow: v }))),
      row(L.glowStrength, this.slider(0, 1, 0.05, (st) => st.glowStrength, (v) => set({ glowStrength: v }))),
      row(L.eyeSize, this.slider(0.7, 1.3, 0.05, (st) => st.eyeSize, (v) => set({ eyeSize: v }))),
    ));

    // ---- brightness ----
    inner.append(section(L.secBrightness,
      row(L.brightness, this.slider(0.2, 1, 0.05, (st) => st.brightness, (v) => set({ brightness: v }))),
      row(L.nightMode, this.choice(
        [['auto', L.nightAuto], ['on', L.on], ['off', L.off]],
        (st) => st.nightMode, (v) => set({ nightMode: v as Settings['nightMode'] }),
      )),
      row(L.nightBrightness, this.slider(0.1, 0.8, 0.05, (st) => st.nightBrightness, (v) => set({ nightBrightness: v }))),
      row(L.burnIn, this.toggle((st) => st.burnInDrift, (v) => set({ burnInDrift: v }))),
    ));

    // ---- clock ----
    inner.append(section(L.secClock,
      row(L.layoutMode, this.choice(
        LAYOUT_MODES.map((m) => [m, L.layoutNames[m]] as [string, string]),
        (st) => st.layout, (v) => set({ layout: v as Settings['layout'] }),
      )),
      row(L.clockFormat, this.choice([['12', L.h12], ['24', L.h24]], (st) => (st.clock24h ? '24' : '12'), (v) => set({ clock24h: v === '24' }))),
      row(L.seconds, this.toggle((st) => st.showSeconds, (v) => set({ showSeconds: v }))),
      row(L.showDate, this.toggle((st) => st.showDate, (v) => set({ showDate: v }))),
      row(L.clockColor, this.clockColor()),
    ));

    // ---- behaviour ----
    inner.append(section(L.secBehavior,
      row(L.playfulness, this.choice(
        L.playNames.map((n, i) => [String(i), n] as [string, string]),
        (st) => String(st.playfulness), (v) => set({ playfulness: Number(v) as Settings['playfulness'] }),
      )),
    ));

    // ---- sound ----
    inner.append(section(L.secSound,
      row(L.soundOn, this.toggle((st) => st.soundOn, (v) => set({ soundOn: v }))),
      row(L.robotSounds, this.toggle((st) => st.robotSounds, (v) => { set({ robotSounds: v }); if (v) this.actions.testRobotSound(); })),
      row(L.robotVolume, this.slider(0, 1, 0.05, (st) => st.robotVolume, (v) => set({ robotVolume: v })),
        button(L.testSound, () => this.actions.testRobotSound())),
    ));

    // ---- focus mode ----
    inner.append(this.focusSection(set));

    // ---- touch & sensors ----
    inner.append(section(L.secSensors,
      row(L.touchReactions, this.toggle((st) => st.touchReactions, (v) => set({ touchReactions: v }))),
      row(L.motionReactions, this.toggle((st) => st.motionReactions, (v) => set({ motionReactions: v }))),
      row(L.micEnabled, this.toggle((st) => st.micEnabled, (v) => set({ micEnabled: v }))),
      row(L.batteryReactions, this.toggle((st) => st.batteryReactions, (v) => set({ batteryReactions: v }))),
      row(L.timeMood, this.toggle((st) => st.timeMood, (v) => set({ timeMood: v }))),
      row(L.cameraAlwaysOn, this.toggle((st) => st.cameraAlwaysOn, (v) => set({ cameraAlwaysOn: v }))),
      row(L.playReactions, this.toggle((st) => st.playReactions, (v) => set({ playReactions: v }))),
    ));

    // ---- other ----
    const file = document.createElement('input');
    file.type = 'file';
    file.accept = 'application/json,.json';
    file.style.display = 'none';
    file.addEventListener('change', async () => {
      const f = file.files?.[0];
      if (!f) return;
      const ok = this.store.importJson(await f.text());
      toast(ok ? L.importOk : L.importFailed);
      file.value = '';
    });
    inner.append(section(L.secOther,
      row('', button(L.openGallery, () => { this.close(); this.actions.openGallery(); })),
      row('', button(L.showOnboarding, () => { this.close(); this.actions.openOnboarding(); }),
        ...(this.actions.canInstall() ? [button(L.install, () => this.actions.install())] : [])),
      row('', button(L.exportSettings, () => this.exportFile()), button(L.importSettings, () => file.click()), file),
      row('', button(L.developer, () => this.actions.toggleDebug())),
      row('', button(L.reset, () => { if (confirm(L.resetConfirm)) this.store.reset(); })),
    ));

    for (const f of this.syncs) f(s);
  }

  private exportFile() {
    const blob = new Blob([this.store.exportJson()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'robot-settings.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /** reopen scrolled to the Focus Mode section */
  openAtFocus() {
    this.open();
    this.el.querySelector('#sec-focus')?.scrollIntoView();
  }

  private focusSection(set: (p: Partial<Settings>) => void) {
    const L = t();
    const n = (min: number, max: number, step: number, k: NumKey) =>
      this.stepper(min, max, step, (st) => st[k], (v) => set({ [k]: v } as Partial<Settings>));
    const sec = section(L.secFocus,
      row(L.sessionType, this.choice(SESSION_TYPES.map((x) => [x, L.typeNames[x]] as [string, string]),
        (st) => st.focusType, (v) => set({ focusType: v as Settings['focusType'] }))),
      row(L.pomoFocus, n(5, 120, 5, 'pomodoroFocusMin')),
      row(L.pomoBreak, n(1, 30, 1, 'pomodoroBreakMin')),
      row(L.pomoLong, n(5, 60, 5, 'pomodoroLongBreakMin')),
      row(L.pomoLongEvery, n(2, 8, 1, 'pomodoroLongEvery')),
      row(L.targetMin, n(10, 600, 10, 'targetMin')),
      row(L.sensitivity, this.choice((['relaxed', 'normal', 'strict'] as const).map((x) => [x, L.sensNames[x]] as [string, string]),
        (st) => st.sensitivity, (v) => set({ sensitivity: v as Settings['sensitivity'] }))),
      row(L.graceSec, n(5, 120, 5, 'graceSec')),
      row(L.idleCheck, this.toggle((st) => st.idleCheck, (v) => set({ idleCheck: v }))),
      row(L.phonePolicy, this.choice((['ask', 'allowed', 'distraction'] as const).map((x) => [x, L.phoneNames[x]] as [string, string]),
        (st) => st.phonePolicy, (v) => set({ phonePolicy: v as Settings['phonePolicy'] }))),
      row(L.phoneAllowMin, n(5, 120, 5, 'phoneAllowMin')),
      row(L.alertLevelMax, this.choice(L.alertNames.map((x, i) => [String(i), x] as [string, string]),
        (st) => String(st.alertLevelMax), (v) => set({ alertLevelMax: Number(v) as Settings['alertLevelMax'] }))),
      row(L.alertLevel2Sec, n(10, 600, 10, 'alertLevel2Sec')),
      row(L.alertLevel3Sec, n(10, 1200, 10, 'alertLevel3Sec')),
      row(L.alertSoundOn, this.toggle((st) => st.alertSoundOn, (v) => set({ alertSoundOn: v }))),
      row(L.alertSound, this.choice(ALERT_SOUNDS.map((x) => [x, L.soundNames[x]] as [string, string]),
        (st) => st.alertSound, (v) => { set({ alertSound: v as Settings['alertSound'] }); this.actions.testSound(); }),
        button(L.testSound, () => this.actions.testSound())),
      row(L.alertVolume, this.slider(0, 1, 0.05, (st) => st.alertVolume, (v) => set({ alertVolume: v }))),
      row(L.vibration, this.toggle((st) => st.vibration, (v) => set({ vibration: v }))),
      row(L.notifications, this.toggle((st) => st.notifications, (v) => set({ notifications: v }))),
      row(L.awayNotifyMin, n(1, 120, 1, 'awayNotifyMin')),
      row(L.milestones, this.toggle((st) => st.milestones, (v) => set({ milestones: v }))),
      row(L.celebrationSound, this.toggle((st) => st.celebrationSound, (v) => set({ celebrationSound: v }))),
      row(L.streakTargetMin, n(5, 600, 5, 'streakTargetMin')),
      row('', button('📊 ' + L.viewHistory.replace(/^📊\s*/, ''), () => { this.close(); this.actions.openHistory(); })),
    );
    sec.id = 'sec-focus';
    return sec;
  }

  // ---------- control builders ----------

  /** [−] value [+] for whole numbers */
  private stepper(min: number, max: number, step: number, get: (s: Settings) => number, put: (v: number) => void) {
    const wrap = div('ctl stepper');
    const val = document.createElement('span');
    val.className = 'val';
    const change = (d: number) => put(Math.min(max, Math.max(min, get(this.store.get()) + d)));
    wrap.append(button('−', () => change(-step)), val, button('+', () => change(step)));
    this.syncs.push((s) => { val.textContent = toDigits(get(s), s.digits); });
    return wrap;
  }

  private colorPicker(colors: string[], get: (s: Settings) => string, put: (c: string) => void) {
    const wrap = div('ctl');
    const sw = colors.map((c) => {
      const b = document.createElement('button');
      b.className = 'swatch';
      b.style.background = c;
      b.title = c;
      b.addEventListener('click', () => put(c));
      wrap.append(b);
      return { b, c };
    });
    const input = document.createElement('input');
    input.type = 'color';
    input.title = t().custom;
    input.addEventListener('input', () => put(input.value.toUpperCase()));
    wrap.append(input);
    this.syncs.push((s) => {
      const v = get(s).toUpperCase();
      for (const { b, c } of sw) b.classList.toggle('sel', c.toUpperCase() === v);
      if (document.activeElement !== input) input.value = v.toLowerCase();
    });
    return wrap;
  }

  private blackButton() {
    const b = button(t().backToBlack + ' ⬛', () => this.store.set({ bgColor: PURE_BLACK }), 'primary');
    this.syncs.push((s) => { b.style.display = s.bgColor === PURE_BLACK ? 'none' : ''; });
    const label = document.createElement('span');
    label.textContent = '✓ ' + t().pureBlack;
    this.syncs.push((s) => { label.style.display = s.bgColor === PURE_BLACK ? '' : 'none'; });
    const w = div('ctl');
    w.append(label, b);
    return w;
  }

  private clockColor() {
    const wrap = div('ctl');
    const follow = button(t().followEye, () => this.store.set({ clockColor: 'follow' }));
    const input = document.createElement('input');
    input.type = 'color';
    input.addEventListener('input', () => this.store.set({ clockColor: input.value.toUpperCase() }));
    wrap.append(follow, input);
    this.syncs.push((s) => {
      follow.classList.toggle('on', s.clockColor === 'follow');
      if (document.activeElement !== input) input.value = (s.clockColor === 'follow' ? s.eyeColor : s.clockColor).toLowerCase();
    });
    return wrap;
  }

  private toggle(get: (s: Settings) => boolean, put: (v: boolean) => void) {
    const L = t();
    const b = button('', () => put(!get(this.store.get())));
    this.syncs.push((s) => {
      const v = get(s);
      b.textContent = v ? L.on : L.off;
      b.classList.toggle('on', v);
    });
    return b;
  }

  private slider(min: number, max: number, step: number, get: (s: Settings) => number, put: (v: number) => void) {
    const r = document.createElement('input');
    r.type = 'range';
    r.min = String(min);
    r.max = String(max);
    r.step = String(step);
    r.addEventListener('input', () => put(Number(r.value)));
    this.syncs.push((s) => { if (document.activeElement !== r) r.value = String(get(s)); });
    return r;
  }

  private choice(opts: [string, string][], get: (s: Settings) => string, put: (v: string) => void) {
    const wrap = div('ctl');
    const bs = opts.map(([v, label]) => {
      const b = button(label, () => put(v));
      wrap.append(b);
      return { b, v };
    });
    this.syncs.push((s) => { const cur = get(s); for (const { b, v } of bs) b.classList.toggle('on', v === cur); });
    return wrap;
  }
}

type NumKey = {
  [K in keyof Settings]: Settings[K] extends number ? K : never;
}[keyof Settings];

function div(cls: string) {
  const d = document.createElement('div');
  d.className = cls;
  return d;
}

export function button(text: string, onClick: () => void, extra = '') {
  const b = document.createElement('button');
  b.className = 'btn' + (extra ? ' ' + extra : '');
  b.textContent = text;
  b.addEventListener('click', (e) => { e.stopPropagation(); onClick(); });
  return b;
}

function section(title: string, ...rows: HTMLElement[]) {
  const s = div('sec');
  const h = document.createElement('h3');
  h.textContent = title;
  s.append(h, ...rows);
  return s;
}

function row(label: string, ...ctl: HTMLElement[]) {
  const r = div('row');
  if (label) {
    const l = document.createElement('label');
    l.textContent = label;
    r.append(l);
  }
  const c = div('ctl');
  c.append(...ctl);
  r.append(c);
  return r;
}
