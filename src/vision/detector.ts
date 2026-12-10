// Runs the MediaPipe models on one frame and reduces the output to numbers.
// Used inside the vision Web Worker (and on the main thread as a fallback).
import { FaceLandmarker, GestureRecognizer, ObjectDetector, type FaceLandmarkerResult } from '@mediapipe/tasks-vision';
type WasmFileset = Parameters<typeof FaceLandmarker.createFromOptions>[0];
import { meanBrightness, poseFromMatrix, type FaceObservation, type HandObservation, type HandSign, type PhoneObservation, type VisionResult } from '../core/vision/types';

const SIGNS: Record<string, HandSign> = {
  Open_Palm: 'palm', Closed_Fist: 'fist', Pointing_Up: 'pointUp', Thumb_Up: 'thumbUp',
  Thumb_Down: 'thumbDown', Victory: 'victory', ILoveYou: 'love',
};

export interface DetectorInit {
  /** absolute URL of the folder holding mediapipe/wasm and mediapipe/models */
  base: string;
  /** skip the GPU delegate (debug switch: ?vision=cpu) */
  cpuOnly?: boolean;
}

/** landmark indices kept for the debug overlay: eye corners, nose tip, mouth corners, chin, forehead */
const DEBUG_POINTS = [33, 133, 362, 263, 1, 61, 291, 152, 10];

export class Detector {
  delegate: 'GPU' | 'CPU' = 'GPU';
  phoneError = '';
  handError = '';
  private hands: GestureRecognizer | null = null;
  private constructor(private face: FaceLandmarker, private phone: ObjectDetector | null, private lumaCtx: OffscreenCanvasRenderingContext2D | null) {}

  static async create(init: DetectorInit): Promise<Detector> {
    // MediaPipe loads its WASM loader with import() and reads the global ModuleFactory,
    // then clears it. A second import() of the same URL is served from the module cache
    // and does not set it again, so a second task failed with "ModuleFactory not set".
    // We import the loader once ourselves and hand the (reusable) factory to every task.
    const wasm = `${init.base}mediapipe/wasm/vision_wasm_module_internal`;
    const factory = (await import(/* @vite-ignore */ `${wasm}.js`)).default;
    const fileset: WasmFileset = { wasmLoaderPath: '', wasmBinaryPath: `${wasm}.wasm` };
    const g = self as unknown as { ModuleFactory?: unknown };
    const withFactory = <T>(fn: () => Promise<T>) => { g.ModuleFactory = factory; return fn(); };
    const faceOpts = (delegate: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetPath: `${init.base}mediapipe/models/face_landmarker.task`, delegate },
      runningMode: 'VIDEO' as const,
      numFaces: 1,
      outputFaceBlendshapes: true,
      outputFacialTransformationMatrixes: true,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    let delegate: 'GPU' | 'CPU' = init.cpuOnly ? 'CPU' : 'GPU';
    let face: FaceLandmarker;
    try {
      face = await withFactory(() => FaceLandmarker.createFromOptions(fileset, faceOpts(delegate)));
    } catch (e) {
      if (delegate === 'CPU') throw e;
      delegate = 'CPU';
      face = await withFactory(() => FaceLandmarker.createFromOptions(fileset, faceOpts('CPU')));
    }
    let phone: ObjectDetector | null = null;
    let phoneError = '';
    const phoneOpts = (d: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetPath: `${init.base}mediapipe/models/efficientdet_lite0.tflite`, delegate: d },
      runningMode: 'VIDEO' as const,
      maxResults: 1,
      scoreThreshold: 0.25,
      categoryAllowlist: ['cell phone'],
    });
    for (const d of delegate === 'GPU' ? (['GPU', 'CPU'] as const) : (['CPU'] as const)) {
      try {
        phone = await withFactory(() => ObjectDetector.createFromOptions(fileset, phoneOpts(d)));
        break;
      } catch (e) {
        phoneError = String((e as Error)?.message ?? e); // face features still work without phone detection
      }
    }
    let lumaCtx: OffscreenCanvasRenderingContext2D | null = null;
    try { lumaCtx = new OffscreenCanvas(32, 24).getContext('2d', { willReadFrequently: true }); } catch { /* no brightness */ }
    const d = new Detector(face, phone, lumaCtx);
    d.delegate = delegate;
    d.phoneError = phoneError;
    // hand signs (wave, thumbs up…): optional, the rest works without it
    const handOpts = (dl: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetPath: `${init.base}mediapipe/models/gesture_recognizer.task`, delegate: dl },
      runningMode: 'VIDEO' as const,
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    for (const dl of delegate === 'GPU' ? (['GPU', 'CPU'] as const) : (['CPU'] as const)) {
      try {
        d.hands = await withFactory(() => GestureRecognizer.createFromOptions(fileset, handOpts(dl)));
        d.handError = '';
        break;
      } catch (e) {
        d.handError = String((e as Error)?.message ?? e);
      }
    }
    return d;
  }

  get hasPhoneDetector() { return this.phone !== null; }
  get hasHands() { return this.hands !== null; }

  private lastTs = 0;

  /** Process one frame. The caller owns (and closes) the bitmap. */
  process(frame: ImageBitmap, t: number, runPhone: boolean, runHand = false): VisionResult {
    const start = performance.now();
    // MediaPipe needs strictly increasing timestamps
    const ts = Math.max(this.lastTs + 1, Math.round(t));
    this.lastTs = ts;
    const fr = this.face.detectForVideo(frame, ts);
    const face = reduceFace(fr);

    let phone: PhoneObservation | null | undefined;
    if (runPhone && this.phone) {
      const det = this.phone.detectForVideo(frame, ts).detections[0];
      const bb = det?.boundingBox;
      phone = det && bb ? {
        score: det.categories[0]?.score ?? 0,
        x: bb.originX / frame.width, y: bb.originY / frame.height,
        w: bb.width / frame.width, h: bb.height / frame.height,
      } : null;
    }

    let hand: HandObservation | null | undefined;
    if (runHand && this.hands) {
      const hr = this.hands.recognizeForVideo(frame, ts);
      const lm = hr.landmarks?.[0];
      if (lm && lm.length) {
        let minX = 1, minY = 1, maxX = 0, maxY = 0;
        for (const p of lm) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        const g = hr.gestures?.[0]?.[0];
        hand = {
          sign: (g && SIGNS[g.categoryName]) || 'none',
          score: g?.score ?? 0,
          x: (minX + maxX) / 2, y: (minY + maxY) / 2,
          size: Math.max(maxX - minX, maxY - minY),
        };
      } else hand = null;
    }

    let brightness = 0;
    if (this.lumaCtx) {
      this.lumaCtx.drawImage(frame, 0, 0, 32, 24);
      brightness = meanBrightness(this.lumaCtx.getImageData(0, 0, 32, 24).data);
    }
    return { t, face, phone, hand, brightness, inferMs: performance.now() - start };
  }

  close() {
    this.face.close();
    this.phone?.close();
    this.hands?.close();
  }
}

function reduceFace(r: FaceLandmarkerResult): FaceObservation | null {
  const lm = r.faceLandmarks?.[0];
  if (!lm || lm.length === 0) return null;
  let minX = 1, minY = 1, maxX = 0, maxY = 0;
  for (const p of lm) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  const bs = r.faceBlendshapes?.[0]?.categories ?? [];
  const score = (name: string) => bs.find((c) => c.categoryName === name)?.score ?? 0;
  const m = r.facialTransformationMatrixes?.[0]?.data;
  const pose = m && m.length >= 16 ? poseFromMatrix(m) : { yaw: 0, pitch: 0, roll: 0 };
  const points: number[] = [];
  for (const i of DEBUG_POINTS) if (lm[i]) points.push(lm[i].x, lm[i].y);
  return {
    cx: (minX + maxX) / 2,
    cy: (minY + maxY) / 2,
    w: maxX - minX,
    h: maxY - minY,
    ...pose,
    eyesClosed: (score('eyeBlinkLeft') + score('eyeBlinkRight')) / 2,
    smile: (score('mouthSmileLeft') + score('mouthSmileRight')) / 2,
    lookDown: (score('eyeLookDownLeft') + score('eyeLookDownRight')) / 2,
    brows: (score('browInnerUp') + (score('browOuterUpLeft') + score('browOuterUpRight')) / 2) / 2,
    cheekPuff: score('cheekPuff'),
    pucker: score('mouthPucker'),
    jawOpen: score('jawOpen'),
    sneer: (score('noseSneerLeft') + score('noseSneerRight')) / 2,
    mouthSide: score('mouthLeft') - score('mouthRight'),
    frown: (score('mouthFrownLeft') + score('mouthFrownRight')) / 2,
    blinkL: score('eyeBlinkLeft'),
    blinkR: score('eyeBlinkRight'),
    points,
  };
}
