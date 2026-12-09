// Parametric eye model. All values are plain numbers so any two states can be
// interpolated. Sizes are in "eye units": 1 unit = the base eye height
// (computed by the layout from the screen's shorter side).

export interface EyeParams {
  /** width / height in eye units */
  w: number;
  h: number;
  /** corner radius as fraction of min(w, h); 0.5 = pill/circle */
  r: number;
  /** extra offset of this eye (eye units), on top of the global gaze */
  x: number;
  y: number;
  /** top lid coverage 0..1 (fraction of height hidden from the top) */
  lid: number;
  /** top lid slant; + = inner corner lower (angry), - = outer corner lower (sad) */
  lidAngle: number;
  /** bottom "smile" lid coverage 0..1: curved cut from below → happy ^ shape */
  smile: number;
  scale: number;
  /** rotation in radians; + = outer side up (mirrored per eye) */
  rot: number;
  /** overlay shapes 0..1 (crossfade with the base rounded rect) */
  heart: number;
  star: number;
  spiral: number;
  cross: number;
  /** extra drawn on top */
  tear: number;
  alpha: number;
}

export interface FaceParams {
  left: EyeParams;
  right: EyeParams;
  /** global gaze offset contributed by the expression, -1..1 */
  gazeX: number;
  gazeY: number;
  /** distance between eye centres as a multiple of eye height */
  spacing: number;
  /** whole-face tilt (radians) */
  tilt: number;
  /** whole-face vertical offset (eye units, + = down) */
  dy: number;
}

export const EYE_KEYS = [
  'w', 'h', 'r', 'x', 'y', 'lid', 'lidAngle', 'smile', 'scale', 'rot',
  'heart', 'star', 'spiral', 'cross', 'tear', 'alpha',
] as const satisfies readonly (keyof EyeParams)[];

export const FACE_KEYS = ['gazeX', 'gazeY', 'spacing', 'tilt', 'dy'] as const satisfies readonly (keyof FaceParams)[];

export const PARAM_COUNT = EYE_KEYS.length * 2 + FACE_KEYS.length;

export function defaultEye(): EyeParams {
  return {
    w: 0.82, h: 1, r: 0.28, x: 0, y: 0, lid: 0, lidAngle: 0, smile: 0, scale: 1, rot: 0,
    heart: 0, star: 0, spiral: 0, cross: 0, tear: 0, alpha: 1,
  };
}

export function defaultFace(): FaceParams {
  return { left: defaultEye(), right: defaultEye(), gazeX: 0, gazeY: 0, spacing: 1.45, tilt: 0, dy: 0 };
}

export function cloneFace(f: FaceParams): FaceParams {
  return { ...f, left: { ...f.left }, right: { ...f.right } };
}

/** Flatten into a numeric array (order: left eye, right eye, face). */
export function toArray(f: FaceParams, out = new Float64Array(PARAM_COUNT)): Float64Array {
  let i = 0;
  for (const k of EYE_KEYS) out[i++] = f.left[k];
  for (const k of EYE_KEYS) out[i++] = f.right[k];
  for (const k of FACE_KEYS) out[i++] = f[k];
  return out;
}

export function fromArray(a: ArrayLike<number>, out: FaceParams = defaultFace()): FaceParams {
  let i = 0;
  for (const k of EYE_KEYS) out.left[k] = a[i++];
  for (const k of EYE_KEYS) out.right[k] = a[i++];
  for (const k of FACE_KEYS) out[k] = a[i++];
  return out;
}
