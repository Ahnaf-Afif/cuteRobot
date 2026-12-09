import { describe, expect, it } from 'vitest';
import { meanBrightness, poseFromMatrix } from '../src/core/vision/types';

const rad = (d: number) => (d * Math.PI) / 180;
type M3 = number[][];
const mul = (a: M3, b: M3): M3 => a.map((row, i) => b[0].map((_, j) => row.reduce((s, _v, k) => s + a[i][k] * b[k][j], 0)));
const Ry = (a: number): M3 => [[Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [-Math.sin(a), 0, Math.cos(a)]];
const Rx = (a: number): M3 => [[1, 0, 0], [0, Math.cos(a), -Math.sin(a)], [0, Math.sin(a), Math.cos(a)]];
const Rz = (a: number): M3 => [[Math.cos(a), -Math.sin(a), 0], [Math.sin(a), Math.cos(a), 0], [0, 0, 1]];

/** 3×3 rotation + translation → 4×4 column-major array, like MediaPipe's Matrix.data */
function toColumnMajor(R: M3, tx = 0, ty = 0, tz = -40): number[] {
  const out: number[] = [];
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    if (c < 3 && r < 3) out.push(R[r][c]);
    else if (c === 3) out.push([tx, ty, tz, 1][r]);
    else out.push(0);
  }
  return out;
}

describe('head pose from transformation matrix', () => {
  it('identity → looking straight', () => {
    const p = poseFromMatrix(toColumnMajor([[1, 0, 0], [0, 1, 0], [0, 0, 1]]));
    expect(p.yaw).toBeCloseTo(0);
    expect(p.pitch).toBeCloseTo(0);
    expect(p.roll).toBeCloseTo(0);
  });

  it('recovers yaw, pitch and roll separately and combined', () => {
    for (const [y, x, z] of [[30, 0, 0], [0, -25, 0], [0, 0, 15], [-35, 20, -10], [40, -30, 12]]) {
      const R = mul(mul(Ry(rad(y)), Rx(rad(x))), Rz(rad(z)));
      const p = poseFromMatrix(toColumnMajor(R));
      expect(p.yaw).toBeCloseTo(y, 4);
      expect(p.pitch).toBeCloseTo(x, 4);
      expect(p.roll).toBeCloseTo(z, 4);
    }
  });
});

describe('brightness', () => {
  it('black, white, grey', () => {
    expect(meanBrightness(new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 255]))).toBe(0);
    expect(meanBrightness(new Uint8ClampedArray([255, 255, 255, 255]))).toBeCloseTo(1);
    expect(meanBrightness(new Uint8ClampedArray([128, 128, 128, 255]))).toBeCloseTo(0.502, 2);
  });
});
