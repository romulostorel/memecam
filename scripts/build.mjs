// Builds the extension into dist/.
//
// Three Vite builds, because the outputs have different module constraints:
//   1. Extension pages + service worker: ES modules, shared chunks are fine.
//   2. page.js    (MAIN world content script): one self-contained classic script.
//   3. content.js (ISOLATED world content script): one self-contained classic script.
//
// Content scripts cannot use `import`, and the MAIN world one must patch
// getUserMedia synchronously at document_start, so both are emitted as IIFEs
// with every dependency inlined.
import { rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { build } from 'vite';

const root = resolve(import.meta.dirname, '..');
const outDir = resolve(root, 'dist');
const watch = process.argv.includes('--watch') ? {} : null;
const target = 'chrome111';

/** @type {import('vite').InlineConfig} */
const pages = {
  root,
  configFile: false,
  base: './',
  publicDir: resolve(root, 'public'),
  build: {
    outDir,
    emptyOutDir: false,
    target,
    watch,
    modulePreload: false,
    rolldownOptions: {
      input: {
        popup: resolve(root, 'popup.html'),
        library: resolve(root, 'library.html'),
        'service-worker': resolve(root, 'src/background/service-worker.ts'),
      },
      output: {
        // The manifest references the service worker by a fixed name.
        entryFileNames: (chunk) =>
          chunk.name === 'service-worker' ? 'service-worker.js' : 'assets/[name]-[hash].js',
      },
    },
  },
};

/**
 * @param {string} name
 * @param {string} entry
 * @returns {import('vite').InlineConfig}
 */
const contentScript = (name, entry) => ({
  root,
  configFile: false,
  publicDir: false,
  build: {
    outDir,
    emptyOutDir: false,
    target,
    watch,
    // Kept readable: these files run inside a third-party page and get debugged there.
    minify: false,
    lib: {
      entry: resolve(root, entry),
      formats: ['iife'],
      name: `memecam_${name}`,
      fileName: () => `${name}.js`,
    },
  },
});

rmSync(outDir, { recursive: true, force: true });

await build(pages);
await build(contentScript('page', 'src/page/main.ts'));
await build(contentScript('content', 'src/content/main.ts'));
