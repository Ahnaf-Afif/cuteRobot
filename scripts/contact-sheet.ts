// Dev tool: renders every expression into one PNG for a quick visual check.
// Usage: npx vite-node scripts/contact-sheet.ts <out.png>
import { createCanvas } from '@napi-rs/canvas';
import { writeFileSync } from 'node:fs';
import { EyeEngine } from '../src/core/eyes/engine';
import { EXPRESSION_NAMES } from '../src/core/eyes/expressions';
import { EyeRenderer, type LayerFactory } from '../src/render/eyeRenderer';

const CW = 320, CH = 200, COLS = 6;
const frames = Number(process.argv[3] ?? 90);
const rows = Math.ceil(EXPRESSION_NAMES.length / COLS);
const sheet = createCanvas(CW * COLS, CH * rows);
const sctx = sheet.getContext('2d');
sctx.fillStyle = '#000';
sctx.fillRect(0, 0, sheet.width, sheet.height);
const factory: LayerFactory = (w, h) => {
  const c = createCanvas(w, h);
  return { canvas: c as never, ctx: c.getContext('2d') as never };
};

EXPRESSION_NAMES.forEach((name, i) => {
  const c = createCanvas(CW, CH);
  const ctx = c.getContext('2d');
  const r = new EyeRenderer(ctx as never, factory);
  const e = new EyeEngine();
  e.setExpression(name);
  for (let k = 0; k < frames; k++) e.update(1 / 60);
  r.draw(e.output, e.fx, { width: CW, height: CH, cx: CW / 2, cy: CH * 0.48, unit: 66 }, {
    eyeColor: '#3FD0FF', bgColor: '#000000', glow: true, glowStrength: 0.5, brightness: 1,
  });
  ctx.fillStyle = '#888';
  ctx.font = '14px sans-serif';
  ctx.fillText(name, 8, CH - 10);
  sctx.drawImage(c, (i % COLS) * CW, Math.floor(i / COLS) * CH);
});
writeFileSync(process.argv[2] ?? 'contact-sheet.png', sheet.toBuffer('image/png'));
console.log('written');
