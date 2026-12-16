// Copies the BlinkID engine files (Wasm, worker, models) into public/resources so
// Vite serves them in dev and includes them in the build. Runs before `dev` and `build`.
import { cpSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = join(root, 'node_modules', '@microblink', 'blinkid', 'dist', 'resources');
const target = join(root, 'public', 'resources');
const versionFile = join(target, '.blinkid-version');

if (!existsSync(source)) {
  console.warn('[blinkid] @microblink/blinkid is not installed; skipping resource copy.');
  process.exit(0);
}

const { version } = JSON.parse(readFileSync(join(root, 'node_modules', '@microblink', 'blinkid', 'package.json'), 'utf8'));
if (existsSync(versionFile) && readFileSync(versionFile, 'utf8').trim() === version) {
  process.exit(0);
}

cpSync(source, target, { recursive: true, force: true });
writeFileSync(versionFile, version);
console.log(`[blinkid] Copied BlinkID ${version} resources to public/resources`);
