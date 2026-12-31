import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { sandboxMode, sandboxSetting } from '../config';
import { installShop, shopFolder } from '../shop/server';
import { dockerProblem, missingImages } from '../tools/sandbox';

/**
 * `npm run setup`: checks what this computer needs, then downloads the shop and the Docker images.
 * `SANDBOX=off npm run setup`: the same without Docker, for tests that run directly on this machine.
 * It installs no program, and running it again only does what is missing.
 */
const CHROME = [
  '/opt/google/chrome/chrome',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ...['PROGRAMFILES', 'PROGRAMFILES(X86)', 'LOCALAPPDATA'].map((name) => path.join(process.env[name] ?? '', 'Google/Chrome/Application/chrome.exe')),
];

export interface Check {
  name: string;
  /** What is wrong and how to fix it, or undefined when all is well. */
  problem?: string;
  /** Nothing needs it with this setting: a problem is shown, but doesn't stop the setup. */
  optional?: string;
}

/** The first line that a program prints, or undefined when it can't run. */
export function output(command: string, ...args: string[]): string | undefined {
  const run = spawnSync(command, args, { encoding: 'utf8', timeout: 30_000 });
  return run.status === 0 ? run.stdout.trim().split('\n')[0] : undefined;
}

/** "3.12.1" is at least [3, 12]. */
export function isAtLeast(version: string | undefined, [major, minor]: [number, number]): boolean {
  const [, a, b] = /(\d+)\.(\d+)/.exec(version ?? '') ?? [];
  return Number(a) > major || (Number(a) === major && Number(b) >= minor);
}

export function checks(mode: 'docker' | 'off', run = output, docker = dockerProblem, exists = fs.existsSync): Check[] {
  const here = mode === 'docker' ? 'only for tests with SANDBOX=off' : undefined;
  const python = run('python3', '--version');
  const dockerIssue = mode === 'docker' ? docker() : undefined;
  return [
    { name: 'Node.js 22 or later', problem: isAtLeast(process.versions.node, [22, 0]) ? undefined : `this is ${process.versions.node}. Install it from https://nodejs.org` },
    { name: 'git', problem: run('git', '--version') ? undefined : 'not found. Install it from https://git-scm.com' },
    ...(mode === 'docker' ? [{ name: 'Docker with Compose', problem: dockerIssue && `${dockerIssue} See "Set up Docker" in README.md` }] : []),
    { name: 'Python 3.12 or later', problem: isAtLeast(python, [3, 12]) ? undefined : `${python ? `python3 is ${python}` : 'python3 was not found'}. Install it from https://www.python.org`, optional: here && 'only for npm run shop and tests with SANDBOX=off' },
    { name: 'Google Chrome', problem: CHROME.some((file) => exists(file)) ? undefined : 'not found. Install it from https://www.google.com/chrome', optional: here },
    { name: 'Claude Code', problem: run('claude', '--version') ? undefined : 'not found. Install it from https://claude.com/claude-code', optional: 'only for npm run agent and npm run debug' },
  ];
}

export const showCheck = ({ name, problem, optional }: Check): string =>
  problem ? `${optional ? '⚠' : '✗'} ${name}: ${problem}${optional ? ` (${optional})` : ''}` : `✓ ${name}`;

async function main(): Promise<void> {
  const root = path.resolve(__dirname, '..');
  const mode = sandboxMode({ SANDBOX: sandboxSetting(root) });
  console.log(mode === 'docker' ? 'Setting up to run the tests in Docker.\n' : 'Setting up to run the tests on this machine (SANDBOX=off).\n');
  const results = checks(mode);
  for (const check of results) console.log(showCheck(check));
  if (results.some((c) => c.problem && !c.optional)) throw new Error('Fix what is marked ✗, then run npm run setup again.');

  await installShop();
  console.log(`✓ Mosaic Market, in ${path.relative(root, shopFolder())}`);
  if (mode === 'docker') {
    const missing = missingImages();
    if (missing.length) console.log('\nDownloading the Docker images. Playwright takes 3.7 GB on disk, Python 75 MB.');
    for (const image of missing) {
      if (spawnSync('docker', ['pull', image], { stdio: 'inherit' }).status !== 0) throw new Error(`${image} could not be downloaded. Run npm run setup again to continue.`);
    }
    console.log('✓ Docker images');
  }
  console.log(`\nReady. Run the tests:\n  ${mode === 'off' ? 'SANDBOX=off ' : ''}npm test`);
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(`\nError: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  });
}
