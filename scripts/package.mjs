// Zips the built extension into memecam-<version>.zip, the file the Chrome Web
// Store takes. Run through `npm run package`, which builds first.
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = resolve(root, 'dist');
const { version } = JSON.parse(readFileSync(resolve(dist, 'manifest.json'), 'utf8'));
const archive = resolve(root, `memecam-${version}.zip`);

rmSync(archive, { force: true });
// -X drops extra file attributes, so the archive does not depend on who built it.
execFileSync('zip', ['-qrX', archive, '.', '-x', '*.DS_Store'], { cwd: dist, stdio: 'inherit' });
console.log(archive);
