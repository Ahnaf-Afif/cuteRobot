// Vite build plugin: writes dist/sw.js from scripts/sw-template.js with the
// list of files to cache for offline use and a version hash of the build.
// Plain JS (Node runs it at build time; the app's tsconfig has no Node types).
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

/** @param {string} dir @param {string} [root] @param {string[]} [out] @returns {string[]} */
function walk(dir, root = dir, out = []) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, root, out);
    else out.push(relative(root, p).split('\\').join('/'));
  }
  return out;
}

/** @returns {import('vite').Plugin} */
export function pwaPlugin() {
  let outDir = 'dist';
  let root = process.cwd();
  return {
    name: 'robo-pwa',
    apply: 'build',
    /** @param {import('vite').ResolvedConfig} c */
    configResolved(c) {
      root = c.root;
      outDir = resolve(c.root, c.build.outDir);
    },
    closeBundle() {
      const files = walk(outDir).sort();
      const models = files.filter((f) => f.startsWith('mediapipe/'));
      const shell = files.filter((f) => !f.startsWith('mediapipe/') && f !== 'sw.js' && !f.endsWith('.map'));
      const h = createHash('sha256');
      for (const f of shell) h.update(f).update(readFileSync(join(outDir, f)));
      const version = h.digest('hex').slice(0, 12);
      const mh = createHash('sha256');
      for (const f of models) mh.update(f).update(readFileSync(join(outDir, f)));
      const modelVersion = mh.digest('hex').slice(0, 12);
      const sw = readFileSync(resolve(root, 'scripts/sw-template.js'), 'utf8')
        .replace('__VERSION__', version)
        .replace('__MODEL_VERSION__', modelVersion)
        .replace('__SHELL_FILES__', JSON.stringify(['./index.html', ...shell.filter((f) => f !== 'index.html').map((f) => './' + f)]))
        .replace('__MODEL_FILES__', JSON.stringify(models.map((f) => './' + f)));
      writeFileSync(join(outDir, 'sw.js'), sw);
      this.info?.(`sw.js: ${shell.length} app files + ${models.length} model files, version ${version}`);
    },
  };
}
