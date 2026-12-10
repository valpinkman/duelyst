import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(path.join(process.cwd(), 'package.json'));
const { PNG } = require('pngjs');
const pixelmatch = (m => m.default || m)(require('pixelmatch'));
const dir = process.argv[2];
for (const n of ['crop-mine', 'crop-opp', 'panels-nocanvas']) {
  const a = PNG.sync.read(fs.readFileSync(path.join(dir, `base-${n}.png`)));
  const b = PNG.sync.read(fs.readFileSync(path.join(dir, `pr-${n}.png`)));
  const d = new PNG({ width: a.width, height: a.height });
  const px = pixelmatch(a.data, b.data, d.data, a.width, a.height, { threshold: 0.1 });
  fs.writeFileSync(path.join(dir, `diff-${n}.png`), PNG.sync.write(d));
  console.log(`${n} ${a.width}x${a.height} vs ${b.width}x${b.height}: ${px} px = ${(100 * px / (a.width * a.height)).toFixed(3)} %`);
}
