import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

// The render code isn't run by the other tests (it needs a browser), so at
// least parse every file: this catches a syntax slip before the build does.
test('every source file parses', () => {
  const dirs = ['../src/', '../src/render/'].map((d) => new URL(d, import.meta.url));
  let n = 0;
  for (const dir of dirs) {
    for (const f of readdirSync(dir).filter((f) => f.endsWith('.js'))) {
      execFileSync(process.execPath, ['--check', fileURLToPath(new URL(f, dir))]);
      n++;
    }
  }
  assert.ok(n > 20);
});
