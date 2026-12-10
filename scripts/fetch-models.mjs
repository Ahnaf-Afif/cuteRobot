// Copies MediaPipe WASM files into public/ and downloads the vision models once,
// so the app never needs the network at runtime.
// Usage: npm run models   (re-run after upgrading @mediapipe/tasks-vision)
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const wasmSrc = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const wasmDst = join(root, 'public', 'mediapipe', 'wasm');
const modelDst = join(root, 'public', 'mediapipe', 'models');

const MODELS = [
  {
    file: 'face_landmarker.task',
    url: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
  },
  {
    file: 'efficientdet_lite0.tflite',
    url: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite',
  },
  {
    // hand signs: wave, thumbs up/down, victory, I-love-you, fist, pointing up
    file: 'gesture_recognizer.task',
    url: 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
  },
];

mkdirSync(wasmDst, { recursive: true });
mkdirSync(modelDst, { recursive: true });

// only the ES-module build is used (FilesetResolver.forVisionTasks(base, true))
for (const f of readdirSync(wasmSrc).filter((n) => n.startsWith('vision_wasm_module_internal.'))) {
  copyFileSync(join(wasmSrc, f), join(wasmDst, f));
  console.log('wasm  ', f);
}

for (const m of MODELS) {
  const dst = join(modelDst, m.file);
  if (existsSync(dst) && statSync(dst).size > 100_000 && !process.argv.includes('--force')) {
    console.log('model ', m.file, '(already here)');
    continue;
  }
  const res = await fetch(m.url);
  if (!res.ok) throw new Error(`download failed ${res.status}: ${m.url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  writeFileSync(dst, buf);
  console.log('model ', m.file, `${(buf.length / 1e6).toFixed(1)} MB`);
}
