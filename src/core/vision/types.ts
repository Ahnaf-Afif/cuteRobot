// Numbers-only vision results. No image data ever leaves the vision module.

export interface FaceObservation {
  /** face box centre in the camera image, 0..1 (x NOT mirrored: 0 = image left) */
  cx: number;
  cy: number;
  /** face box size as a fraction of the image width / height */
  w: number;
  h: number;
  /** head rotation in degrees (see poseFromMatrix for the conventions) */
  yaw: number;
  pitch: number;
  roll: number;
  /** 0..1 average of both eyes' blink blendshapes */
  eyesClosed: number;
  /** 0..1 average of mouthSmileLeft/Right */
  smile: number;
  /** 0..1 how far the eyes look down (eyeLookDown blendshapes): high = reading a book on the desk */
  lookDown?: number;
  // ---- face gestures (blendshape scores 0..1; optional so tests and old data still work) ----
  /** eyebrows raised (browInnerUp + browOuterUp) */
  brows?: number;
  cheekPuff?: number;
  /** kiss mouth (mouthPucker) */
  pucker?: number;
  jawOpen?: number;
  /** scrunched nose (noseSneer) */
  sneer?: number;
  /** mouth pulled to one side: mouthLeft − mouthRight (−1..1) */
  mouthSide?: number;
  /** sad mouth (mouthFrown) */
  frown?: number;
  /** each eye on its own (the user's left / right eye, as MediaPipe names them) */
  blinkL?: number;
  blinkR?: number;
  /** a few landmarks (normalised x,y pairs) for the debug overlay only */
  points?: number[];
}

export interface PhoneObservation {
  score: number;
  /** box in normalised image coordinates */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** hand signs the gesture model knows (a wave is a moving open palm, found later) */
export type HandSign = 'none' | 'palm' | 'fist' | 'pointUp' | 'thumbUp' | 'thumbDown' | 'victory' | 'love';

export interface HandObservation {
  sign: HandSign;
  score: number;
  /** hand centre in the camera image, 0..1 (not mirrored) */
  x: number;
  y: number;
  /** hand size: larger side of its box as a fraction of the image */
  size: number;
}

export interface VisionResult {
  /** performance.now() of the frame */
  t: number;
  face: FaceObservation | null;
  /** undefined = phone detector did not run on this frame */
  phone?: PhoneObservation | null;
  /** undefined = hand model did not run on this frame; null = no hand */
  hand?: HandObservation | null;
  /** mean scene brightness 0..1 (fallback light sensor) */
  brightness: number;
  /** inference time for this frame, ms */
  inferMs: number;
}

const DEG = 180 / Math.PI;

/**
 * Head pose from MediaPipe's 4×4 facial transformation matrix (column-major).
 * Decomposes R = Ry(yaw) · Rx(pitch) · Rz(roll).
 * Returned in degrees, in the CAMERA's frame (signs are calibrated against
 * the user's posture later, so only consistency matters here).
 */
export function poseFromMatrix(m: ArrayLike<number>): { yaw: number; pitch: number; roll: number } {
  // column-major: element (row r, col c) = m[c * 4 + r]
  const R = (r: number, c: number) => m[c * 4 + r];
  const s = Math.max(-1, Math.min(1, -R(1, 2)));
  const pitch = Math.asin(s);
  const yaw = Math.atan2(R(0, 2), R(2, 2));
  const roll = Math.atan2(R(1, 0), R(1, 1));
  return { yaw: yaw * DEG, pitch: pitch * DEG, roll: roll * DEG };
}

/** Mean luma (0..1) of RGBA pixels. */
export function meanBrightness(rgba: ArrayLike<number>): number {
  let s = 0;
  const n = Math.floor(rgba.length / 4);
  for (let i = 0; i < n; i++) {
    const j = i * 4;
    s += 0.2126 * rgba[j] + 0.7152 * rgba[j + 1] + 0.0722 * rgba[j + 2];
  }
  return n ? s / n / 255 : 0;
}
