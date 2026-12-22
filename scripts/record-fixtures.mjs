// Records again the answers of the official services that the end-to-end tests use.
// Usage: node scripts/record-fixtures.mjs (it builds the app first, unless E2E_DIST names a build).
// The new recordings replace the old ones only if every test passes with them.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const target = join(root, 'tests/fixtures/e2e');
const fresh = mkdtempSync(join(tmpdir(), 'monte-fixtures-'));
const LIMIT = 3 * 1024 * 1024;

if (
  !process.env.E2E_DIST &&
  spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' }).status !== 0
) {
  process.exit(1);
}

const run = (record) =>
  spawnSync(
    'npx',
    ['playwright', 'test', '--retries=0', ...(record ? ['--workers=1'] : ['--repeat-each=2'])],
    {
      cwd: root,
      stdio: 'inherit',
      env: { ...process.env, E2E_FIXTURES: fresh, ...(record ? { E2E_RECORD: '1' } : {}) },
    },
  ).status === 0;

// A slow service can make a test fail while recording: the second pass only asks for what is still missing.
// Repeating the tests with the recordings finds the requests that are made only sometimes.
const recorded = run(true) || run(true);
if (!recorded || !existsSync(join(fresh, 'index.json')) || !run(false)) {
  console.error(`The tests do not pass with the new answers, kept in ${fresh}. Nothing was replaced.`);
  process.exit(1);
}
const size = readdirSync(fresh).reduce((sum, name) => sum + statSync(join(fresh, name)).size, 0);
if (size > LIMIT) {
  console.error(`The new recordings take ${size} bytes, over the limit of ${LIMIT}. They are in ${fresh}.`);
  process.exit(1);
}
for (const name of readdirSync(target)) if (name !== 'README.md') rmSync(join(target, name));
cpSync(fresh, target, { recursive: true });
rmSync(fresh, { recursive: true });
console.log(`Recorded ${(size / 1024).toFixed(0)} KB.`);
