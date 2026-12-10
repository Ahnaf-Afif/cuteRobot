/// <reference lib="webworker" />
// Vision Web Worker: keeps MediaPipe off the main thread so the eyes never stutter.
import { Detector } from './detector';

/** every request carries an id; the reply echoes it */
export type ToWorker =
  | { id: number; type: 'init'; base: string; cpuOnly: boolean }
  | { id: number; type: 'frame'; bitmap: ImageBitmap; t: number; phone: boolean; hand: boolean };

export type FromWorker =
  | { id: number; type: 'ready'; delegate: 'GPU' | 'CPU'; phone: boolean; phoneError: string; hands: boolean; handError: string }
  | { id: number; type: 'error'; message: string }
  | { id: number; type: 'result'; result: import('../core/vision/types').VisionResult };

const ctx = self as unknown as DedicatedWorkerGlobalScope;
let detector: Promise<Detector> | null = null;

const post = (m: FromWorker) => ctx.postMessage(m);
const errText = (err: unknown) => String((err as Error)?.message ?? err);

ctx.onmessage = async (e: MessageEvent<ToWorker>) => {
  const msg = e.data;
  if (msg.type === 'init') {
    try {
      detector ??= Detector.create({ base: msg.base, cpuOnly: msg.cpuOnly });
      const d = await detector;
      post({ id: msg.id, type: 'ready', delegate: d.delegate, phone: d.hasPhoneDetector, phoneError: d.phoneError, hands: d.hasHands, handError: d.handError });
    } catch (err) {
      detector = null;
      post({ id: msg.id, type: 'error', message: errText(err) });
    }
    return;
  }
  if (msg.type === 'frame') {
    try {
      if (!detector) throw new Error('not initialised');
      const d = await detector;
      post({ id: msg.id, type: 'result', result: d.process(msg.bitmap, msg.t, msg.phone, msg.hand) });
    } catch (err) {
      post({ id: msg.id, type: 'error', message: errText(err) });
    } finally {
      msg.bitmap.close(); // the frame is gone right after analysis
    }
  }
};
