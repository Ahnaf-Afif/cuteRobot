import type { FaceObservation, PhoneObservation } from '../core/vision/types';

export interface PreviewSource {
  /** live camera video (display only), or null when the camera is off */
  preview: HTMLVideoElement | null;
  last: { face: FaceObservation | null; phone?: PhoneObservation | null } | null;
}

const PREVIEW_W = 192;
const PREVIEW_H = 144;
const PREVIEW_FPS = 10;

/**
 * Developer overlay (keyboard D, or Settings → ডেভেলপার): a small camera preview
 * with the face box / landmarks / phone box, plus a block of live numbers.
 * The preview is only drawn on screen; frames are never kept or sent anywhere.
 */
export class DebugOverlay {
  readonly el: HTMLDivElement;
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private text: HTMLPreElement;
  private lastDraw = 0;
  private lastPhone: PhoneObservation | null = null;
  visible = false;

  constructor() {
    this.el = document.createElement('div');
    this.el.id = 'debug';
    this.el.style.display = 'none';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'debug-cam';
    this.ctx = this.canvas.getContext('2d');
    this.text = document.createElement('pre');
    this.el.append(this.canvas, this.text);
  }

  toggle() { this.setVisible(!this.visible); }

  setVisible(on: boolean) {
    this.visible = on;
    this.el.style.display = on ? '' : 'none';
    if (!on && this.ctx) this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  setText(s: string) { if (this.visible) this.text.textContent = s; }

  /** Call every frame; redraws the preview at PREVIEW_FPS while visible. */
  draw(now: number, src: PreviewSource, accent: string) {
    if (!this.visible || !this.ctx || now - this.lastDraw < 1000 / PREVIEW_FPS) return;
    this.lastDraw = now;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = Math.round(PREVIEW_W * dpr);
    const H = Math.round(PREVIEW_H * dpr);
    const c = this.canvas;
    if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
    const g = this.ctx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#000000';
    g.fillRect(0, 0, W, H);

    const v = src.preview;
    if (!v) {
      this.lastPhone = null;
      g.fillStyle = accent;
      g.globalAlpha = 0.6;
      g.font = `${Math.round(12 * dpr)}px ui-monospace, monospace`;
      g.textAlign = 'center';
      g.fillText('camera off', W / 2, H / 2);
      g.globalAlpha = 1;
      return;
    }

    // fit the video into the box (letterbox), mirrored like a selfie view
    const s = Math.min(W / v.videoWidth, H / v.videoHeight);
    const vw = v.videoWidth * s;
    const vh = v.videoHeight * s;
    const ox = (W - vw) / 2;
    const oy = (H - vh) / 2;
    g.save();
    g.translate(ox + vw, oy);
    g.scale(-1, 1);
    g.drawImage(v, 0, 0, vw, vh);
    g.restore();

    // normalised image coords → mirrored preview coords
    const px = (x: number) => ox + (1 - x) * vw;
    const py = (y: number) => oy + y * vh;
    g.lineWidth = Math.max(1, 1.5 * dpr);

    const f = src.last?.face;
    if (f) {
      g.strokeStyle = accent;
      g.strokeRect(px(f.cx + f.w / 2), py(f.cy - f.h / 2), f.w * vw, f.h * vh);
      g.fillStyle = accent;
      const p = f.points ?? [];
      for (let i = 0; i + 1 < p.length; i += 2) {
        g.beginPath();
        g.arc(px(p[i]), py(p[i + 1]), 2 * dpr, 0, Math.PI * 2);
        g.fill();
      }
    }
    // the phone detector runs ~1×/s: keep its last box until the next run
    if (src.last && src.last.phone !== undefined) this.lastPhone = src.last.phone;
    const ph = this.lastPhone;
    if (ph) {
      g.strokeStyle = '#ff5a5a';
      g.strokeRect(px(ph.x + ph.w), py(ph.y), ph.w * vw, ph.h * vh);
      g.fillStyle = '#ff5a5a';
      g.font = `${Math.round(10 * dpr)}px ui-monospace, monospace`;
      g.textAlign = 'left';
      g.fillText(`phone ${ph.score.toFixed(2)}`, px(ph.x + ph.w) + 2 * dpr, py(ph.y) + 11 * dpr);
    }
  }
}
