import { execFileSync } from 'node:child_process';
import path from 'node:path';
import type { JSONReport } from '@playwright/test/reporter';

/** Compare test ids of the legacy pytest suite with the TypeScript suite, one by one. */

const ROOT = path.resolve(__dirname, '..');
const run = (command: string, args: string[], cwd: string): string =>
  execFileSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });

// tests/e2e/test_login.py::TestLogin::test_x[chromium-id] -> e2e/test_login::TestLogin::test_x[id]
const python = run(path.join(ROOT, 'venv/bin/pytest'), ['--collect-only', '-q'], path.join(ROOT, 'legacy'))
  .split('\n')
  .filter((line) => line.includes('::'))
  .map((line) => line.replace(/^tests\//, '').replace('.py::', '::').replace('[chromium-', '['));

const report = JSON.parse(
  run(process.execPath, ['node_modules/@playwright/test/cli.js', 'test', '--list', '--reporter=json'], ROOT),
) as JSONReport;
const typescript = report.suites.flatMap((file) =>
  (file.suites ?? []).flatMap((d) => d.specs.map((s) => `${file.file.replace(/\.ts$/, '')}::${d.title}::${s.title}`)),
);

const missing = python.filter((id) => !typescript.includes(id));
const added = typescript.filter((id) => !python.includes(id));
console.log(`pytest: ${python.length}   playwright: ${typescript.length}`);
for (const id of missing) console.log(`MISSING in TypeScript: ${id}`);
for (const id of added) console.log(`new in TypeScript:     ${id}`);
console.log(missing.length === 0 ? 'Parity: every pytest test has a TypeScript twin.' : `Parity: ${missing.length} missing.`);
process.exitCode = missing.length === 0 ? 0 : 1;
