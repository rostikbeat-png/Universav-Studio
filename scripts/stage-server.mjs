import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';

// Keep import.meta.url relative paths identical in the compiled tree.
const output = new URL('../.server-build/', import.meta.url);
mkdirSync(new URL('dist/', output), { recursive: true });
for (const path of ['dist/Studio.html', 'server/render_vst.py']) {
  copyFileSync(new URL('../' + path, import.meta.url), new URL(path, output));
}
writeFileSync(new URL('package.json', output), '{"private":true,"type":"module"}\n');
