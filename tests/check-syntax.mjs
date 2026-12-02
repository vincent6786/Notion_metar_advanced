// Fails if any project .js file has a syntax error or a JSON config is invalid.
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const jsFiles = ['api', 'public', 'tests']
    .flatMap(dir => readdirSync(dir).filter(f => /\.(m?js|cjs)$/.test(f)).map(f => join(dir, f)));
const jsonFiles = ['vercel.json', 'package.json', 'api/package.json', 'public/manifest.json'];

let failed = 0;
for (const f of jsFiles) {
    try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
    catch (e) { failed++; console.error(`✖ ${f}\n${e.stderr}`); }
}
for (const f of jsonFiles) {
    try { JSON.parse(readFileSync(f, 'utf8')); }
    catch (e) { failed++; console.error(`✖ ${f}: ${e.message}`); }
}
console.log(`${jsFiles.length} JS + ${jsonFiles.length} JSON files checked, ${failed} failed`);
process.exit(failed ? 1 : 0);
