import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { expect, it } from 'vitest';

/** The project tests one shop, Mosaic Market. The names are in two parts, so that this file doesn't match. */
it.each([['sauce', 'demo'], ['back', 'trace.io'], ['swag', 'labs']])('no file mentions the old shop: %s%s', (a, b) => {
  const search = spawnSync('git', ['grep', '-il', '--untracked', '-F', a + b], { cwd: path.resolve(__dirname, '..'), encoding: 'utf8' });
  expect(search.stdout).toBe('');
  expect(search.status, search.stderr).toBe(1); // 1 is "nothing found"; anything else means that git didn't search
});
