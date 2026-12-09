import { createCanvas, type SKRSContext2D } from '@napi-rs/canvas';
import { describe, expect, it } from 'vitest';
import { EyeEngine } from '../src/core/eyes/engine';
import { EXPRESSION_NAMES } from '../src/core/eyes/expressions';
import { DEFAULT_SETTINGS } from '../src/core/settings';
import { EyeRenderer, type LayerFactory } from '../src/render/eyeRenderer';

const factory: LayerFactory = (w, h) => {
  const c = createCanvas(w, h);
  return { canvas: c as never, ctx: c.getContext('2d') as never };
};

function setup(W = 1280, H = 800) {
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d') as SKRSContext2D;
  const renderer = new EyeRenderer(ctx as never, factory);
  const engine = new EyeEngine();
  const geom = { width: W, height: H, cx: W / 2, cy: H * 0.38, unit: Math.min(W, H) * 0.34 };
  return { ctx, renderer, engine, geom, W, H };
}

const px = (ctx: SKRSContext2D, x: number, y: number) => Array.from(ctx.getImageData(x, y, 1, 1).data);

describe('pure black background', () => {
  it('background pixels are exactly #000000 with default settings and maximum glow', () => {
    const { ctx, renderer, engine, geom, W, H } = setup();
    for (const glowStrength of [DEFAULT_SETTINGS.glowStrength, 1]) {
      for (const name of EXPRESSION_NAMES) {
        engine.setExpression(name);
        for (let i = 0; i < 30; i++) engine.update(1 / 60);
        renderer.draw(engine.output, engine.fx, geom, {
          eyeColor: DEFAULT_SETTINGS.eyeColor, bgColor: DEFAULT_SETTINGS.bgColor,
          glow: true, glowStrength, brightness: 1,
        });
        // corners, edges, and the area below the eyes where the clock lives
        const samples: [number, number][] = [
          [0, 0], [W - 1, 0], [0, H - 1], [W - 1, H - 1],
          [W / 2, 2], [2, H / 2], [W - 3, H / 2], [W / 2, H - 2],
          [W * 0.1, H * 0.85], [W * 0.5, H * 0.92], [W * 0.9, H * 0.85],
          [W * 0.05, H * 0.38], [W * 0.95, H * 0.38],
        ];
        for (const [x, y] of samples) expect(px(ctx, Math.floor(x), Math.floor(y)), `${name} @${x},${y}`).toEqual([0, 0, 0, 255]);
      }
    }
  });

  it('eyes are actually drawn (centre of an eye is lit)', () => {
    const { ctx, renderer, engine, geom } = setup();
    for (let i = 0; i < 30; i++) engine.update(1 / 60);
    renderer.draw(engine.output, engine.fx, geom, {
      eyeColor: '#3FD0FF', bgColor: '#000000', glow: true, glowStrength: 0.5, brightness: 1,
    });
    const leftEyeX = Math.round(geom.cx - geom.unit * 0.725);
    const [r, g, b] = px(ctx, leftEyeX, Math.round(geom.cy));
    expect(g).toBeGreaterThan(150);
    expect(b).toBeGreaterThan(200);
    expect(r).toBeLessThan(120);
  });

  it('uses a custom background colour when chosen', () => {
    const { ctx, renderer, engine, geom } = setup();
    renderer.draw(engine.output, engine.fx, geom, {
      eyeColor: '#3FD0FF', bgColor: '#0A0F1E', glow: false, glowStrength: 0, brightness: 1,
    });
    expect(px(ctx, 0, 0)).toEqual([10, 15, 30, 255]);
  });
});
