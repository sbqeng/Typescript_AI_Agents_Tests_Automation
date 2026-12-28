import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { requireSandbox, sandboxRunner } from '../tools/sandbox';

/** `npm run sandbox -- tests/e2e "test_name"`: run part of the suite in the sandbox, without any agent. */
async function main(): Promise<number> {
  const [file = 'tests', grep] = process.argv.slice(2);
  requireSandbox();
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sandbox-'));
  const run = await sandboxRunner()(path.resolve(__dirname, '..'), file, path.join(folder, 'report.json'), { grep });
  for (const f of run.failures) console.log(`✗ ${f.title}\n${f.error}\n`);
  console.log(`${run.passed} passed, ${run.failures.length} failed`);
  console.log(`\nSites asked for:\n${fs.readFileSync(path.join(folder, 'report-sites.txt'), 'utf8') || '(none)'}`);
  console.log(`\nReport: ${folder}`);
  return run.failures.length ? 1 : 0;
}

process.once('SIGINT', () => process.exit(130));

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(`\nError: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  },
);
