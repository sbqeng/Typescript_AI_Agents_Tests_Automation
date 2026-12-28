import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { sandboxMode, sandboxSetting } from '../config';
import { requireSandbox, sandboxRunner } from '../tools/sandbox';

/**
 * `npm test`: the suite on this machine, or in the sandbox when SANDBOX=docker is set.
 * `npm run sandbox -- tests/e2e "test_name"`: always in the sandbox.
 */
const root = path.resolve(__dirname, '..');

function runHere(args: string[]): number {
  const cli = path.join(root, 'node_modules/@playwright/test/cli.js');
  return spawnSync(process.execPath, [cli, 'test', ...args], { cwd: root, stdio: 'inherit' }).status ?? 1;
}

/** A file or folder and a test name: the only choices the sandbox offers. */
export function sandboxArgs(args: string[]): { file: string; grep?: string } {
  try {
    const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { grep: { type: 'string', short: 'g' } } });
    if (positionals.length > 2) throw new Error('Give one file or folder.');
    return { file: positionals[0] ?? 'tests', grep: values.grep ?? positionals[1] };
  } catch (error) {
    throw new Error(`${(error as Error).message}\nThe sandbox takes one file or folder, and --grep. For other options, put SANDBOX=off in front of the command; the tests then run on this machine.`);
  }
}

/** `npm test SANDBOX=off` would look for a test file with that name. */
export function checkSettingPlace(args: string[]): void {
  const setting = args.find((a) => a.startsWith('SANDBOX='));
  if (setting) throw new Error(`Put the setting before the command: ${setting} npm test`);
}

async function runInSandbox(args: string[]): Promise<number> {
  const { file, grep } = sandboxArgs(args);
  requireSandbox();
  console.log('Running in the sandbox...');
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'sandbox-'));
  const run = await sandboxRunner()(root, file, path.join(folder, 'report.json'), { grep });
  for (const f of run.failures) console.log(`✗ ${f.title}\n${f.error}\n`);
  console.log(`${run.passed} passed, ${run.failures.length} failed`);
  console.log(`\nSites asked for:\n${fs.readFileSync(path.join(folder, 'report-sites.txt'), 'utf8') || '(none)'}`);
  console.log(`\nReport: ${folder}`);
  return run.failures.length ? 1 : 0;
}

async function main(): Promise<number> {
  const args = process.argv.slice(2);
  checkSettingPlace(args);
  if (args[0] === '--sandbox') return runInSandbox(args.slice(1));
  return sandboxMode({ SANDBOX: sandboxSetting(root) }) === 'docker' ? runInSandbox(args) : runHere(args);
}

if (require.main === module) {
  process.once('SIGINT', () => process.exit(130));
  main().then(
    (code) => process.exit(code),
    (error: unknown) => {
      console.error(`\nError: ${error instanceof Error ? error.message : String(error)}`);
      process.exit(1);
    },
  );
}
