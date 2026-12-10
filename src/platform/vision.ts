// Camera + vision pipeline. Frames are analysed in a Web Worker and thrown away
// immediately; only numbers (VisionResult) come back. Nothing is stored or sent.
import { VISION_CONFIG as C } from '../config';
import type { VisionResult } from '../core/vision/types';
import type { FromWorker, ToWorker } from '../vision/vision.worker';

export type VisionStatus = 'off' | 'loading' | 'running' | 'paused' | 'denied' | 'unsupported' | 'insecure' | 'error';

interface InitInfo { delegate: 'GPU' | 'CPU'; phone: boolean; phoneError: string; hands: boolean; handError: string }

interface Backend {
  init(base: string, cpuOnly: boolean): Promise<InitInfo>;
  process(bitmap: ImageBitmap, t: number, phone: boolean, hand: boolean): Promise<VisionResult>;
}

/** Preferred: analysis in a Web Worker. */
function workerBackend(): Backend {
  const w = new Worker(new URL('../vision/vision.worker.ts', import.meta.url), { type: 'module' });
  let nextId = 1;
  const pending = new Map<number, { ok: (v: never) => void; fail: (e: Error) => void }>();
  w.onmessage = (e: MessageEvent<FromWorker>) => {
    const m = e.data;
    const p = pending.get(m.id);
    if (!p) return;
    pending.delete(m.id);
    if (m.type === 'error') p.fail(new Error(m.message));
    else if (m.type === 'ready') p.ok({ delegate: m.delegate, phone: m.phone, phoneError: m.phoneError, hands: m.hands, handError: m.handError } as never);
    else p.ok(m.result as never);
  };
  w.onerror = (e) => {
    // the worker itself failed: reject everything that is waiting
    for (const p of pending.values()) p.fail(new Error(e.message || 'worker error'));
    pending.clear();
  };
  type Msg = ToWorker extends infer U ? (U extends ToWorker ? Omit<U, 'id'> : never) : never;
  const call = <T>(msg: Msg, transfer: Transferable[] = []) =>
    new Promise<T>((ok, fail) => {
      const id = nextId++;
      pending.set(id, { ok: ok as (v: never) => void, fail });
      w.postMessage({ ...msg, id }, transfer);
    });
  return {
    init: (base, cpuOnly) => call({ type: 'init', base, cpuOnly }),
    process: (bitmap, t, phone, hand) => call({ type: 'frame', bitmap, t, phone, hand }, [bitmap]),
  };
}

/** Fallback: same detector on the main thread (only if workers fail). */
function mainThreadBackend(): Backend {
  let det: import('../vision/detector').Detector | null = null;
  return {
    async init(base, cpuOnly) {
      const { Detector } = await import('../vision/detector');
      det = await Detector.create({ base, cpuOnly });
      return { delegate: det.delegate, phone: det.hasPhoneDetector, phoneError: det.phoneError, hands: det.hasHands, handError: det.handError };
    },
    async process(bitmap, t, phone, hand) {
      try { return det!.process(bitmap, t, phone, hand); } finally { bitmap.close(); }
    },
  };
}

export class VisionService {
  status: VisionStatus = 'off';
  /** where the models run, for the debug overlay */
  info = { backend: '-', delegate: '-', phone: false, phoneError: '', hands: false, handError: '' };
  /** measured analysis rate and last inference time */
  fps = 0;
  inferMs = 0;
  last: VisionResult | null = null;
  /** upper limit for the analysis rate (lower outside study sessions / in battery saver) */
  maxFps: number = C.faceFps;
  /** run the hand-sign model too (play time; off during a study session) */
  wantHands = false;

  private backend: Backend | null = null;
  private ready: Promise<void> | null = null;
  private stream: MediaStream | null = null;
  private video: HTMLVideoElement | null = null;
  private wanted = false;
  private timer = 0;
  private interval = 1000 / C.faceFps;
  private lastPhone = 0;
  private lastHand = 0;
  private count = 0;
  private countT = 0;

  constructor(private onResult: (r: VisionResult) => void) {
    document.addEventListener('visibilitychange', () => {
      if (!this.wanted) return;
      if (document.hidden) this.pauseCamera();
      else void this.openCamera();
    });
  }

  /** The live camera video, for the on-screen debug preview only (never stored). */
  get preview(): HTMLVideoElement | null {
    const v = this.video;
    return this.status === 'running' && v && v.readyState >= 2 && v.videoWidth > 0 ? v : null;
  }

  /** Load models (once) and start the camera. */
  async start(): Promise<VisionStatus> {
    this.wanted = true;
    if (!window.isSecureContext) return (this.status = 'insecure');
    if (!navigator.mediaDevices?.getUserMedia || typeof createImageBitmap !== 'function') return (this.status = 'unsupported');
    if (this.status === 'running') return this.status;
    this.status = 'loading';
    try {
      await this.loadModels();
    } catch {
      return (this.status = 'error');
    }
    if (!this.wanted) return (this.status = 'off');
    return this.openCamera();
  }

  stop() {
    this.wanted = false;
    this.pauseCamera();
    this.status = 'off';
  }

  private loadModels(): Promise<void> {
    if (this.ready) return this.ready;
    const base = new URL('./', document.baseURI).href;
    // debug switch for devices with a broken/slow GPU delegate: add ?vision=cpu to the URL
    const cpuOnly = new URLSearchParams(location.search).get('vision') === 'cpu';
    this.ready = (async () => {
      try {
        this.backend = workerBackend();
        const r = await this.backend.init(base, cpuOnly);
        this.info = { backend: 'worker', ...r };
      } catch {
        this.backend = mainThreadBackend();
        const r = await this.backend.init(base, cpuOnly);
        this.info = { backend: 'main', ...r };
      }
    })();
    this.ready.catch(() => { this.ready = null; });
    return this.ready;
  }

  private async openCamera(): Promise<VisionStatus> {
    if (this.stream) return this.status;
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: C.cameraWidth }, height: { ideal: C.cameraHeight }, frameRate: { ideal: 15 } },
        audio: false,
      });
    } catch (e) {
      this.stream = null;
      const name = (e as DOMException)?.name;
      return (this.status = name === 'NotFoundError' || name === 'OverconstrainedError' ? 'unsupported' : 'denied');
    }
    if (!this.wanted || document.hidden) { this.pauseCamera(); return this.status; }
    const v = this.video ?? document.createElement('video');
    this.video = v;
    v.muted = true;
    v.playsInline = true;
    v.srcObject = this.stream;
    try { await v.play(); } catch { /* autoplay of muted video is allowed; ignore */ }
    this.status = 'running';
    this.schedule(0);
    return this.status;
  }

  private pauseCamera() {
    clearTimeout(this.timer);
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    if (this.video) this.video.srcObject = null;
    if (this.status === 'running') this.status = 'paused';
  }

  private schedule(ms: number) {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => void this.tick(), ms);
  }

  private async tick() {
    const v = this.video;
    if (!this.stream || !v || !this.backend) return;
    const t0 = performance.now();
    if (v.readyState < 2 || v.videoWidth === 0) { this.schedule(100); return; }
    let r: VisionResult | null = null;
    try {
      const bitmap = await createImageBitmap(v);
      const phone = this.info.phone && t0 - this.lastPhone >= C.phoneIntervalMs;
      if (phone) this.lastPhone = t0;
      // hands are expensive: a few times a second, and never in the same frame as the phone model
      const hand = !phone && this.wantHands && this.info.hands && t0 - this.lastHand >= C.handIntervalMs;
      if (hand) this.lastHand = t0;
      r = await this.backend.process(bitmap, t0, phone, hand);
    } catch {
      r = null; // one bad frame is fine
    }
    if (!this.stream) return; // stopped while busy
    if (r) {
      this.last = r;
      this.inferMs = r.inferMs;
      this.onResult(r);
      // adapt: if the device is struggling, analyse less often
      const target = 1000 / Math.max(1, Math.min(C.faceFps, this.maxFps));
      const slowest = Math.max(target, 1000 / C.minFps);
      if (r.inferMs > this.interval * C.loadLimit) this.interval = Math.min(slowest, this.interval * 1.25);
      else if (r.inferMs < this.interval * C.loadLimit * 0.5) this.interval = Math.max(target, this.interval * 0.9);
      if (this.interval < target) this.interval = target; // maxFps was lowered
    }
    this.count++;
    if (t0 - this.countT >= 2000) { this.fps = (this.count * 1000) / (t0 - this.countT); this.count = 0; this.countT = t0; }
    this.schedule(Math.max(0, this.interval - (performance.now() - t0)));
  }

  /** Dev/test helper: analyse a still image (e.g. a test photo) without the camera. */
  async analyseImage(src: ImageBitmapSource): Promise<VisionResult> {
    await this.loadModels();
    const bmp = await createImageBitmap(src);
    return this.backend!.process(bmp, performance.now(), this.info.phone, this.info.hands);
  }
}
