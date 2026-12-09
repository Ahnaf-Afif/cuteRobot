// Settings model, defaults, validation and persistence. Storage is injected so
// this works in tests and in a future native wrapper.

export type LayoutMode = 'eyesClock' | 'clockFocus' | 'eyesOnly';
export const LAYOUT_MODES: LayoutMode[] = ['eyesClock', 'clockFocus', 'eyesOnly'];
export type NightMode = 'auto' | 'on' | 'off';

export const PURE_BLACK = '#000000';

export const EYE_COLOR_PRESETS: { id: string; color: string }[] = [
  { id: 'blue', color: '#3FD0FF' },
  { id: 'cyan', color: '#2FFFF0' },
  { id: 'white', color: '#F2F7FF' },
  { id: 'green', color: '#45FF8A' },
  { id: 'purple', color: '#A77BFF' },
  { id: 'pink', color: '#FF6FC8' },
  { id: 'orange', color: '#FF9A3C' },
  { id: 'red', color: '#FF4B4B' },
  { id: 'yellow', color: '#FFE14D' },
];

export const BG_COLOR_PRESETS = ['#000000', '#0A0F1E', '#10061A', '#04140C', '#1A0A05'];

export interface Settings {
  eyeColor: string;
  bgColor: string;
  glow: boolean;
  glowStrength: number;   // 0..1
  eyeSize: number;        // 0.7..1.3
  brightness: number;     // 0.2..1
  nightMode: NightMode;
  nightBrightness: number; // 0.1..0.8, used while night mode is active
  layout: LayoutMode;
  clock24h: boolean;
  showSeconds: boolean;
  digits: 'bn' | 'en';
  showDate: boolean;
  showBanglaDate: boolean;
  /** 'follow' = eye colour (dimmed), otherwise a hex colour */
  clockColor: string;
  uiLang: 'bn' | 'en';
  playfulness: 0 | 1 | 2 | 3;
  burnInDrift: boolean;
  touchReactions: boolean;
  motionReactions: boolean;
  /** microphone level reactions; default off, explicit toggle */
  micEnabled: boolean;
  batteryReactions: boolean;
  /** mood follows time of day / idle time */
  timeMood: boolean;
  /** camera outside Focus Mode (face following etc.); default off to save battery */
  cameraAlwaysOn: boolean;
}

export const DEFAULT_SETTINGS: Readonly<Settings> = Object.freeze({
  eyeColor: '#3FD0FF',
  bgColor: PURE_BLACK,
  glow: true,
  glowStrength: 0.5,
  eyeSize: 1,
  brightness: 1,
  nightMode: 'auto',
  nightBrightness: 0.35,
  layout: 'eyesClock',
  clock24h: false,
  showSeconds: false,
  digits: 'bn',
  showDate: true,
  showBanglaDate: false,
  clockColor: 'follow',
  uiLang: 'bn',
  playfulness: 2,
  burnInDrift: true,
  touchReactions: true,
  motionReactions: true,
  micEnabled: false,
  batteryReactions: true,
  timeMood: true,
  cameraAlwaysOn: false,
});

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

const KEY = 'robo.settings.v1';
const HEX = /^#[0-9a-fA-F]{6}$/;

const num = (v: unknown, min: number, max: number, def: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
const bool = (v: unknown, def: boolean) => (typeof v === 'boolean' ? v : def);
const oneOf = <T extends string | number>(v: unknown, opts: readonly T[], def: T): T =>
  opts.includes(v as T) ? (v as T) : def;
const hex = (v: unknown, def: string) => (typeof v === 'string' && HEX.test(v) ? v.toUpperCase() : def);

/** Turn any (possibly corrupt or old) object into valid settings. */
export function sanitize(raw: unknown): Settings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  return {
    eyeColor: hex(r.eyeColor, d.eyeColor),
    bgColor: hex(r.bgColor, d.bgColor),
    glow: bool(r.glow, d.glow),
    glowStrength: num(r.glowStrength, 0, 1, d.glowStrength),
    eyeSize: num(r.eyeSize, 0.7, 1.3, d.eyeSize),
    brightness: num(r.brightness, 0.2, 1, d.brightness),
    nightMode: oneOf(r.nightMode, ['auto', 'on', 'off'] as const, d.nightMode),
    nightBrightness: num(r.nightBrightness, 0.1, 0.8, d.nightBrightness),
    layout: oneOf(r.layout, LAYOUT_MODES, d.layout),
    clock24h: bool(r.clock24h, d.clock24h),
    showSeconds: bool(r.showSeconds, d.showSeconds),
    digits: oneOf(r.digits, ['bn', 'en'] as const, d.digits),
    showDate: bool(r.showDate, d.showDate),
    showBanglaDate: bool(r.showBanglaDate, d.showBanglaDate),
    clockColor: r.clockColor === 'follow' ? 'follow' : hex(r.clockColor, d.clockColor),
    uiLang: oneOf(r.uiLang, ['bn', 'en'] as const, d.uiLang),
    playfulness: oneOf(r.playfulness, [0, 1, 2, 3] as const, d.playfulness),
    burnInDrift: bool(r.burnInDrift, d.burnInDrift),
    touchReactions: bool(r.touchReactions, d.touchReactions),
    motionReactions: bool(r.motionReactions, d.motionReactions),
    micEnabled: bool(r.micEnabled, d.micEnabled),
    batteryReactions: bool(r.batteryReactions, d.batteryReactions),
    timeMood: bool(r.timeMood, d.timeMood),
    cameraAlwaysOn: bool(r.cameraAlwaysOn, d.cameraAlwaysOn),
  };
}

export class SettingsStore {
  private value: Settings;
  private listeners = new Set<(s: Settings, prev: Settings) => void>();

  constructor(private storage: StorageLike | null) {
    this.value = this.load();
  }

  get(): Settings { return this.value; }

  set(patch: Partial<Settings>) {
    const prev = this.value;
    this.value = sanitize({ ...prev, ...patch });
    this.save();
    for (const l of this.listeners) l(this.value, prev);
  }

  reset() { this.set({ ...DEFAULT_SETTINGS }); }

  subscribe(fn: (s: Settings, prev: Settings) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  exportJson(): string { return JSON.stringify(this.value, null, 2); }

  /** Returns false if the text is not valid JSON. Unknown/invalid fields fall back to defaults. */
  importJson(text: string): boolean {
    try {
      const parsed = JSON.parse(text);
      if (!parsed || typeof parsed !== 'object') return false;
      this.set(sanitize({ ...this.value, ...parsed }));
      return true;
    } catch {
      return false;
    }
  }

  private load(): Settings {
    try {
      const s = this.storage?.getItem(KEY);
      return sanitize(s ? JSON.parse(s) : {});
    } catch {
      return sanitize({});
    }
  }

  private save() {
    try {
      this.storage?.setItem(KEY, JSON.stringify(this.value));
    } catch {
      /* storage full or blocked: keep working in memory */
    }
  }
}
