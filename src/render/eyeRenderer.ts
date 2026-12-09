import { EYE_CONFIG, RENDER_CONFIG } from '../config';
import type { EyeFx } from '../core/eyes/engine';
import type { EyeParams, FaceParams } from '../core/eyes/params';

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
export interface Layer { canvas: CanvasImageSource & { width: number; height: number }; ctx: Ctx }
export type LayerFactory = (w: number, h: number) => Layer;

export interface RenderOptions {
  eyeColor: string;
  bgColor: string;
  glow: boolean;
  glowStrength: number;
  /** 0..1 multiplier for eye brightness (night mode) */
  brightness: number;
}

/** Geometry in DEVICE pixels. */
export interface RenderGeom { width: number; height: number; cx: number; cy: number; unit: number }

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const browserLayerFactory: LayerFactory = (w, h) => {
  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(w, h);
    return { canvas, ctx: canvas.getContext('2d')! };
  }
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return { canvas, ctx: canvas.getContext('2d')! };
};

/**
 * Draws the face on a 2D canvas. Each eye is drawn into its own small layer
 * (shape + lids cut out with destination-out), then composited onto the main
 * canvas with an optional short glow. The background is a single opaque fill
 * of exactly bgColor (pure #000000 by default), so nothing tints it.
 */
export class EyeRenderer {
  private layers: [Layer | null, Layer | null] = [null, null];
  private layerSize = 0;

  constructor(private ctx: Ctx, private makeLayer: LayerFactory) {}

  draw(face: FaceParams, fx: EyeFx, g: RenderGeom, o: RenderOptions) {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.fillStyle = o.bgColor;
    ctx.fillRect(0, 0, g.width, g.height);

    const L = Math.max(8, Math.ceil(g.unit * 2.8));
    if (L !== this.layerSize) {
      this.layers = [this.makeLayer(L, L), this.makeLayer(L, L)];
      this.layerSize = L;
    }

    const [r, gr, b] = hexToRgb(o.eyeColor);
    const fcy = g.cy + face.dy * g.unit;
    const gx = face.gazeX * EYE_CONFIG.gazeRangeX * g.unit;
    const gy = face.gazeY * EYE_CONFIG.gazeRangeY * g.unit;
    const cosT = Math.cos(face.tilt);
    const sinT = Math.sin(face.tilt);
    const centers: { x: number; y: number }[] = [];

    for (let i = 0; i < 2; i++) {
      const left = i === 0;
      const e = left ? face.left : face.right;
      const m = left ? 1 : -1; // +x is the inner side for the left eye
      const lx = (left ? -1 : 1) * (face.spacing / 2) * g.unit + e.x * g.unit;
      const ly = e.y * g.unit;
      const ex = g.cx + lx * cosT - ly * sinT + gx;
      const ey = fcy + lx * sinT + ly * cosT + gy;
      centers.push({ x: ex, y: ey });

      const layer = this.layers[i]!;
      this.drawEye(layer.ctx, L, e, m, face.tilt, g.unit, fx.time, o.eyeColor);

      ctx.globalAlpha = Math.max(0, Math.min(1, o.brightness * e.alpha));
      if (o.glow && o.glowStrength > 0) {
        ctx.shadowColor = `rgba(${r},${gr},${b},${0.5 + 0.5 * o.glowStrength})`;
        ctx.shadowBlur = Math.min(RENDER_CONFIG.glowMaxPx, g.unit * RENDER_CONFIG.glowRadius * o.glowStrength);
      } else {
        ctx.shadowBlur = 0;
        ctx.shadowColor = 'rgba(0,0,0,0)';
      }
      ctx.drawImage(layer.canvas, Math.round(ex - L / 2), Math.round(ey - L / 2));
    }

    if (fx.zzz > 0.01) this.drawZzz(ctx, centers[1], g.unit, fx, o);
    ctx.restore();
  }

  private drawEye(c: Ctx, L: number, e: EyeParams, m: number, tilt: number, unit: number, time: number, color: string) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = 'source-over';
    c.globalAlpha = 1;
    c.clearRect(0, 0, L, L);
    c.translate(L / 2, L / 2);
    c.rotate(tilt + m * e.rot);

    const W = e.w * e.scale * unit;
    const H = e.h * e.scale * unit;
    const overlay = Math.max(e.heart, e.star, e.spiral, e.cross);
    c.fillStyle = color;
    c.strokeStyle = color;

    if (overlay < 1) {
      c.globalAlpha = 1 - overlay;
      roundRect(c, -W / 2, -H / 2, W, H, e.r * Math.min(W, H));
      c.fill();
    }
    const bw = Math.max(W, H * 0.9);
    if (e.heart > 0.01) { c.globalAlpha = e.heart; heart(c, bw * 1.05, H * 1.05); }
    if (e.star > 0.01) { c.globalAlpha = e.star; sparkle(c, bw, H, time); }
    if (e.spiral > 0.01) { c.globalAlpha = e.spiral; spiral(c, bw, H, time, m); }
    if (e.cross > 0.01) { c.globalAlpha = e.cross; cross(c, bw, H); }

    // Lids: cut away with destination-out so any background colour works.
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'destination-out';
    c.fillStyle = '#000';
    if (e.lid > 0.001 || Math.abs(e.lidAngle) > 0.001) {
      const yAt = (x: number) => -H / 2 + e.lid * H + e.lidAngle * ((m * x) / (W / 2)) * H * 0.5;
      const X = W;
      c.beginPath();
      c.moveTo(-X, -L);
      c.lineTo(X, -L);
      c.lineTo(X, yAt(X));
      c.lineTo(-X, yAt(-X));
      c.closePath();
      c.fill();
    }
    if (e.smile > 0.001) {
      const rx = W * 0.62;
      const ry = H * 0.62;
      const cy = H / 2 - e.smile * H + ry;
      c.beginPath();
      c.ellipse(0, cy, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
    }
    c.globalCompositeOperation = 'source-over';

    if (e.tear > 0.01) {
      const p = (time % 2.4) / 2.4;
      const tx = -m * W * 0.3;
      const ty = H / 2 + unit * (0.06 + 0.5 * p);
      c.globalAlpha = e.tear * (p < 0.8 ? 0.9 : 0.9 * (1 - (p - 0.8) / 0.2));
      c.fillStyle = color;
      tear(c, tx, ty, unit * 0.09);
    }
  }

  private drawZzz(c: Ctx, eye: { x: number; y: number }, unit: number, fx: EyeFx, o: RenderOptions) {
    c.shadowBlur = 0;
    c.shadowColor = 'rgba(0,0,0,0)';
    c.fillStyle = o.eyeColor;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (let k = 0; k < 3; k++) {
      const p = ((fx.time * 0.33 + k / 3) % 1);
      const size = unit * (0.16 + 0.14 * p);
      c.globalAlpha = o.brightness * fx.zzz * Math.sin(Math.PI * p) * 0.9;
      c.font = `600 ${size}px "Noto Sans Bengali Variable", system-ui, sans-serif`;
      c.fillText('z', eye.x + unit * (0.45 + 0.35 * p), eye.y - unit * (0.4 + 0.7 * p));
    }
  }
}

export function roundRect(c: Ctx, x: number, y: number, w: number, h: number, r: number) {
  r = Math.max(0, Math.min(r, w / 2, h / 2));
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.arcTo(x + w, y, x + w, y + r, r);
  c.lineTo(x + w, y + h - r);
  c.arcTo(x + w, y + h, x + w - r, y + h, r);
  c.lineTo(x + r, y + h);
  c.arcTo(x, y + h, x, y + h - r, r);
  c.lineTo(x, y + r);
  c.arcTo(x, y, x + r, y, r);
  c.closePath();
}

function heart(c: Ctx, w: number, h: number) {
  const sx = w / 1.8;
  const sy = h / 1.7;
  const oy = -0.075;
  c.beginPath();
  c.moveTo(0, (0.9 + oy) * sy);
  c.bezierCurveTo(-1.4 * sx, (0 + oy) * sy, -0.65 * sx, (-1.05 + oy) * sy, 0, (-0.45 + oy) * sy);
  c.bezierCurveTo(0.65 * sx, (-1.05 + oy) * sy, 1.4 * sx, (0 + oy) * sy, 0, (0.9 + oy) * sy);
  c.closePath();
  c.fill();
}

function sparkle(c: Ctx, w: number, h: number, t: number) {
  const tw = 1 + 0.08 * Math.sin(t * 6);
  const R = Math.min(w, h * 1.1) * 0.62 * tw;
  const ry = R * Math.min(1, h / w + 0.15);
  const star4 = (cx: number, cy: number, rx: number, ryy: number) => {
    c.beginPath();
    c.moveTo(cx, cy - ryy);
    c.quadraticCurveTo(cx, cy, cx + rx, cy);
    c.quadraticCurveTo(cx, cy, cx, cy + ryy);
    c.quadraticCurveTo(cx, cy, cx - rx, cy);
    c.quadraticCurveTo(cx, cy, cx, cy - ryy);
    c.closePath();
    c.fill();
  };
  star4(0, 0, R, ry);
  const s = 0.28 * (1 + 0.3 * Math.sin(t * 5 + 1));
  star4(R * 0.72, -ry * 0.72, R * s, ry * s);
}

function spiral(c: Ctx, w: number, h: number, t: number, m: number) {
  const size = Math.min(w, h * 1.2);
  const maxR = size * 0.46;
  const turns = 3;
  c.save();
  c.scale(1, Math.min(1, h / w + 0.1));
  c.rotate(t * 5 * m);
  c.lineWidth = size * 0.085;
  c.lineCap = 'round';
  c.beginPath();
  const N = 90;
  for (let i = 0; i <= N; i++) {
    const th = (i / N) * turns * Math.PI * 2;
    const rr = (i / N) * maxR;
    const x = Math.cos(th) * rr;
    const y = Math.sin(th) * rr;
    if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
  }
  c.stroke();
  c.restore();
}

function cross(c: Ctx, w: number, h: number) {
  const size = Math.min(w, h * 1.2);
  const a = size * 0.36;
  const b = a * Math.min(1, h / w + 0.1);
  c.lineWidth = size * 0.16;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(-a, -b); c.lineTo(a, b);
  c.moveTo(a, -b); c.lineTo(-a, b);
  c.stroke();
}

function tear(c: Ctx, x: number, y: number, r: number) {
  c.beginPath();
  c.moveTo(x, y - r * 1.8);
  c.bezierCurveTo(x + r * 0.2, y - r * 1.1, x + r, y - r * 0.3, x + r, y + r * 0.2);
  c.arc(x, y + r * 0.2, r, 0, Math.PI);
  c.bezierCurveTo(x - r, y - r * 0.3, x - r * 0.2, y - r * 1.1, x, y - r * 1.8);
  c.closePath();
  c.fill();
}
