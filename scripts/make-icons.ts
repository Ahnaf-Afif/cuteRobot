// Draws the app icons (two glowing eyes on pure black) into public/icons/.
// Run: npx vite-node scripts/make-icons.ts   (the PNGs are committed)
import { mkdirSync, writeFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';

const COLOR = '#3FD0FF';
const out = 'public/icons';
mkdirSync(out, { recursive: true });

/** scale = eye size relative to the icon (maskable icons keep a safe margin) */
function draw(size: number, scale: number, rounded: boolean) {
  const c = createCanvas(size, size);
  const g = c.getContext('2d');
  g.fillStyle = '#000000';
  if (rounded) {
    g.beginPath();
    g.roundRect(0, 0, size, size, size * 0.22);
    g.fill();
  } else g.fillRect(0, 0, size, size);
  const w = size * 0.25 * scale;
  const h = size * 0.375 * scale;
  const gap = size * 0.16 * scale;
  const cy = size / 2;
  g.shadowColor = COLOR;
  g.shadowBlur = size * 0.06 * scale;
  g.fillStyle = COLOR;
  for (const cx of [size / 2 - gap / 2 - w / 2, size / 2 + gap / 2 + w / 2]) {
    g.beginPath();
    g.roundRect(cx - w / 2, cy - h / 2, w, h, w * 0.44);
    g.fill();
  }
  return c.toBuffer('image/png');
}

writeFileSync(`${out}/icon-192.png`, draw(192, 1, true));
writeFileSync(`${out}/icon-512.png`, draw(512, 1, true));
writeFileSync(`${out}/maskable-512.png`, draw(512, 0.78, false));
writeFileSync(`${out}/apple-touch-icon.png`, draw(180, 1, false));
console.log('icons written to', out);
