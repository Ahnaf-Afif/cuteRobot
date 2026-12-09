// Browser sensor glue. Every function fails soft: missing APIs or denied
// permissions return a status instead of throwing. Only numbers leave here.
import { SOUND_CONFIG } from '../config';
import type { MotionSample } from '../core/input/motion';
import { rmsDb } from '../core/input/sound';

export type SensorStatus = 'ok' | 'unsupported' | 'denied' | 'insecure' | 'waiting';

export function screenAngle(): number {
  try {
    if (screen.orientation && typeof screen.orientation.angle === 'number') return screen.orientation.angle;
  } catch { /* ignore */ }
  const w = (window as unknown as { orientation?: number }).orientation;
  return typeof w === 'number' ? w : 0;
}

// ---------------- motion ----------------

export class MotionSensor {
  status: SensorStatus = 'waiting';
  private handler = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (!a || a.x == null || a.y == null || a.z == null) return;
    this.status = 'ok';
    const l = e.acceleration;
    this.onSample({ t: performance.now(), ax: a.x, ay: a.y, az: a.z, lx: l?.x, ly: l?.y, lz: l?.z });
  };
  private on = false;

  constructor(private onSample: (s: MotionSample) => void) {}

  /** Call from a user gesture where possible (iOS needs it for the permission prompt). */
  async start(): Promise<SensorStatus> {
    if (this.on) return this.status;
    if (typeof DeviceMotionEvent === 'undefined') return (this.status = 'unsupported');
    const req = (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> }).requestPermission;
    if (typeof req === 'function') {
      try {
        if ((await req()) !== 'granted') return (this.status = 'denied');
      } catch {
        return (this.status = 'denied');
      }
    }
    window.addEventListener('devicemotion', this.handler);
    this.on = true;
    return this.status;
  }

  stop() {
    window.removeEventListener('devicemotion', this.handler);
    this.on = false;
    this.status = 'waiting';
  }
}

// ---------------- battery ----------------

interface BatteryManagerLike extends EventTarget { level: number; charging: boolean }

export async function watchBattery(cb: (level: number, charging: boolean) => void): Promise<SensorStatus> {
  const nav = navigator as unknown as { getBattery?: () => Promise<BatteryManagerLike> };
  if (typeof nav.getBattery !== 'function') return 'unsupported';
  try {
    const bm = await nav.getBattery();
    const fire = () => cb(bm.level, bm.charging);
    bm.addEventListener('levelchange', fire);
    bm.addEventListener('chargingchange', fire);
    fire();
    return 'ok';
  } catch {
    return 'unsupported';
  }
}

// ---------------- ambient light ----------------

export function watchAmbientLight(cb: (lux: number) => void): SensorStatus {
  const Ctor = (window as unknown as { AmbientLightSensor?: new (o: { frequency: number }) => EventTarget & { illuminance: number; start(): void } }).AmbientLightSensor;
  if (!Ctor) return 'unsupported';
  try {
    const s = new Ctor({ frequency: 1 });
    s.addEventListener('reading', () => cb(s.illuminance));
    s.addEventListener('error', () => { /* permission or hardware missing: stay on fallback */ });
    s.start();
    return 'ok';
  } catch {
    return 'unsupported';
  }
}

// ---------------- microphone level ----------------

/**
 * Computes only the loudness level (dBFS) from the microphone. Nothing is
 * recorded, stored or sent anywhere.
 */
export class MicMeter {
  status: SensorStatus = 'waiting';
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private timer = 0;

  constructor(private onLevel: (t: number, db: number) => void) {}

  get running() { return this.stream !== null; }

  async start(): Promise<SensorStatus> {
    if (this.stream) return 'ok';
    if (!window.isSecureContext) return (this.status = 'insecure');
    if (!navigator.mediaDevices?.getUserMedia) return (this.status = 'unsupported');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
        video: false,
      });
    } catch (e) {
      this.stream = null;
      return (this.status = (e as DOMException)?.name === 'NotFoundError' ? 'unsupported' : 'denied');
    }
    try {
      this.ctx = new AudioContext();
      const src = this.ctx.createMediaStreamSource(this.stream);
      const an = this.ctx.createAnalyser();
      an.fftSize = 1024;
      src.connect(an); // analyser only, never connected to the speakers
      const buf = new Float32Array(an.fftSize);
      this.timer = window.setInterval(() => {
        if (document.hidden) return;
        an.getFloatTimeDomainData(buf);
        this.onLevel(performance.now(), rmsDb(buf));
      }, SOUND_CONFIG.intervalMs);
      void this.ctx.resume();
    } catch {
      this.stop();
      return (this.status = 'unsupported');
    }
    return (this.status = 'ok');
  }

  /** AudioContext may start suspended until a user gesture. */
  resume() { void this.ctx?.resume().catch(() => {}); }

  stop() {
    clearInterval(this.timer);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.status = 'waiting';
  }
}
