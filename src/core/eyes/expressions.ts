import { defaultFace, type EyeParams, type FaceParams } from './params';

/** Procedural animation layered on top of the static preset. */
export type AnimKind =
  | 'none' | 'bounce' | 'bigBounce' | 'pulse' | 'search' | 'lookAround' | 'dizzy'
  | 'yawn' | 'zzz' | 'tremble' | 'nod' | 'float';

/** How the idle blinker treats this expression. */
export type BlinkMode = 'normal' | 'slow' | 'rare' | 'none';

export interface Expression {
  name: ExpressionName;
  /** applied to both eyes, then left/right overrides */
  eyes?: Partial<EyeParams>;
  left?: Partial<EyeParams>;
  right?: Partial<EyeParams>;
  face?: Partial<Omit<FaceParams, 'left' | 'right'>>;
  anim?: AnimKind;
  blink?: BlinkMode;
  /** spring stiffness used when tweening INTO this expression */
  stiffness?: number;
  /** pseudo-expressions that are actions on the current face */
  action?: 'blink' | 'doubleBlink';
}

export const EXPRESSION_NAMES = [
  'neutral', 'blink', 'doubleBlink', 'happy', 'veryHappy', 'love', 'excited', 'surprised',
  'curious', 'skeptical', 'annoyed', 'angry', 'sad', 'worried', 'sleepy', 'sleeping', 'yawn',
  'dizzy', 'winkLeft', 'winkRight', 'squint', 'bored', 'searching', 'focused', 'proud',
  'pleading', 'crossEyed', 'knockedOut', 'silly', 'puffy', 'stare',
] as const;

export type ExpressionName = (typeof EXPRESSION_NAMES)[number];

const list: Expression[] = [
  { name: 'neutral' },
  { name: 'blink', action: 'blink' },
  { name: 'doubleBlink', action: 'doubleBlink' },
  { name: 'happy', eyes: { smile: 0.55, w: 0.9, r: 0.42 }, face: { dy: -0.04 } },
  { name: 'veryHappy', eyes: { smile: 0.62, w: 0.95, r: 0.45, scale: 1.08 }, face: { dy: -0.06 }, anim: 'bigBounce' },
  { name: 'love', eyes: { heart: 1, scale: 1.08 }, anim: 'pulse', blink: 'rare' },
  { name: 'excited', eyes: { star: 1, scale: 1.12 }, anim: 'bounce', blink: 'rare' },
  { name: 'surprised', eyes: { w: 0.98, h: 1.12, r: 0.5, scale: 1.16 }, face: { dy: -0.06 }, blink: 'rare', stiffness: 320 },
  {
    name: 'curious',
    left: { scale: 1.16 }, right: { scale: 0.9, lid: 0.22, lidAngle: -0.1 },
    face: { tilt: 0.12, gazeX: 0.25, gazeY: -0.1 },
  },
  {
    name: 'skeptical',
    left: { lid: 0.52, lidAngle: 0.08 }, right: { lid: 0.3, lidAngle: -0.05 },
    face: { gazeX: 0.8 }, blink: 'rare',
  },
  { name: 'annoyed', eyes: { lid: 0.48, lidAngle: 0.1, h: 0.95 }, face: { gazeX: -0.35, gazeY: -0.05 }, blink: 'slow' },
  { name: 'angry', eyes: { lid: 0.34, lidAngle: 0.48, w: 0.9 }, face: { dy: 0.04 }, anim: 'tremble', blink: 'rare', stiffness: 260 },
  {
    name: 'sad', eyes: { lid: 0.3, lidAngle: -0.42, h: 0.95, w: 0.8 }, right: { tear: 1 },
    face: { gazeY: 0.45, dy: 0.08 }, blink: 'slow', stiffness: 90,
  },
  { name: 'worried', eyes: { lid: 0.16, lidAngle: -0.32, scale: 0.94 }, face: { gazeY: 0.1 }, anim: 'float' },
  { name: 'sleepy', eyes: { lid: 0.58, h: 0.95 }, face: { gazeY: 0.3, dy: 0.05 }, blink: 'slow', stiffness: 70 },
  { name: 'sleeping', eyes: { h: 0.09, w: 0.86, r: 0.5 }, face: { gazeY: 0.35, dy: 0.08 }, anim: 'zzz', blink: 'none', stiffness: 60 },
  { name: 'yawn', eyes: { lid: 0.22, smile: 0.38, h: 0.9, w: 0.92, r: 0.45 }, face: { dy: -0.08, tilt: -0.04 }, anim: 'yawn', blink: 'none', stiffness: 80 },
  { name: 'dizzy', eyes: { spiral: 1, scale: 1.05 }, anim: 'dizzy', blink: 'none' },
  { name: 'winkLeft', left: { h: 0.1, r: 0.5, w: 0.86 }, right: { smile: 0.5, w: 0.9, r: 0.42 }, face: { tilt: 0.06 }, blink: 'none', stiffness: 300 },
  { name: 'winkRight', right: { h: 0.1, r: 0.5, w: 0.86 }, left: { smile: 0.5, w: 0.9, r: 0.42 }, face: { tilt: -0.06 }, blink: 'none', stiffness: 300 },
  { name: 'squint', eyes: { smile: 0.6, lid: 0.32, w: 0.95, r: 0.45 }, face: { dy: -0.02 }, anim: 'float', blink: 'none' },
  { name: 'bored', eyes: { lid: 0.5, h: 0.95 }, face: { gazeY: 0.1 }, anim: 'lookAround', blink: 'slow' },
  { name: 'searching', eyes: { scale: 0.96, lid: 0.08 }, anim: 'search', blink: 'rare' },
  { name: 'focused', eyes: { lid: 0.34, lidAngle: 0.14, w: 0.94, h: 0.86 }, face: { gazeY: 0.05 }, blink: 'rare' },
  { name: 'proud', eyes: { smile: 0.5, lid: 0.12, w: 0.92, r: 0.42 }, face: { tilt: -0.07, dy: -0.08 }, anim: 'nod' },
  {
    name: 'pleading', eyes: { w: 0.95, h: 1.12, r: 0.5, scale: 1.16, lid: 0.08, lidAngle: -0.3 },
    face: { gazeY: -0.3, dy: -0.04 }, anim: 'float', blink: 'slow',
  },
  {
    name: 'crossEyed', left: { x: 0.2, rot: 0.1, lid: 0.1, lidAngle: -0.15 }, right: { x: -0.2, rot: 0.1, lid: 0.1, lidAngle: -0.15 },
    eyes: { scale: 0.9 }, face: { spacing: 1.5 }, anim: 'tremble', blink: 'rare', stiffness: 260,
  },
  { name: 'knockedOut', eyes: { cross: 1, scale: 0.95 }, face: { dy: 0.05 }, anim: 'dizzy', blink: 'none' },
  // play: making a face back (one eye squeezed shut, the other big and goofy)
  {
    name: 'silly', left: { h: 0.14, w: 0.92, r: 0.5, rot: 0.22, smile: 0.3 }, right: { scale: 1.26, r: 0.5, lid: 0, x: 0.05 },
    face: { tilt: 0.16, gazeX: -0.25, dy: -0.03 }, anim: 'tremble', blink: 'none', stiffness: 280,
  },
  // puffed cheeks: squashed, round eyes pushed apart
  { name: 'puffy', eyes: { w: 1.02, h: 0.78, r: 0.5, scale: 1.1, smile: 0.12 }, face: { spacing: 1.62, dy: -0.02 }, anim: 'pulse', blink: 'rare', stiffness: 220 },
  // staring contest: wide open, never blinks
  { name: 'stare', eyes: { w: 0.9, h: 1.08, r: 0.42, scale: 1.08, lid: 0.03 }, blink: 'none', stiffness: 200 },
];

export const EXPRESSIONS: Record<ExpressionName, Expression> = Object.fromEntries(
  list.map((e) => [e.name, e]),
) as Record<ExpressionName, Expression>;

export function isExpressionName(s: string): s is ExpressionName {
  return (EXPRESSION_NAMES as readonly string[]).includes(s);
}

/** Resolve a preset into full face params (gaze from the preset only). */
export function presetFace(name: ExpressionName): FaceParams {
  const e = EXPRESSIONS[name];
  const f = defaultFace();
  Object.assign(f.left, e.eyes, e.left);
  Object.assign(f.right, e.eyes, e.right);
  Object.assign(f, e.face);
  return f;
}
