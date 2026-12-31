import { spawn, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { JSONReport } from '@playwright/test/reporter';
import { LIMITS } from '../config';
import { shopFolder, shopProblem } from '../shop/server';
import { parseReport, stripAnsi, type RunTests, type TestRun } from './test_runner';

/**
 * Runs tests in a closed container instead of on your machine: sandbox/README.md says what a test
 * can and can't reach there. Everything that comes back was written by code we don't trust, so it
 * is only ever read as text, up to a limit.
 */

const SANDBOX_DIR = path.resolve(__dirname, '..', 'sandbox');
const COMPOSE_FILE = path.join(SANDBOX_DIR, 'compose.yaml');
const MAX_REPORT_BYTES = 50 * 1024 * 1024;
const MAX_LOG_CHARS = 20_000;

/** The pinned images (Playwright, then Python), read from compose.yaml so that they are written in one place. */
export const sandboxImages = (): string[] => {
  const images = [...fs.readFileSync(COMPOSE_FILE, 'utf8').matchAll(/^\s*image:\s*(\S+)/gm)].map((m) => m[1]);
  if (!images.length) throw new Error(`${COMPOSE_FILE} names no image`);
  return images;
};

const works = (docker: string, ...args: string[]): boolean => spawnSync(docker, args, { stdio: 'ignore', timeout: 30_000 }).status === 0;

/** Why Docker can't be used here, or undefined when it can. */
export function dockerProblem(docker = 'docker'): string | undefined {
  if (!works(docker, 'info')) return 'Docker is not running, or this user may not use it.';
  if (!works(docker, 'compose', 'version')) return 'Docker Compose is not installed.';
  return undefined;
}

export const missingImages = (docker = 'docker'): string[] => sandboxImages().filter((image) => !works(docker, 'image', 'inspect', image));

/** Why the sandbox can't run here, or undefined when it can. */
export function sandboxProblem(docker?: string): string | undefined {
  return dockerProblem(docker) ?? (missingImages(docker).length ? 'not all Docker images are downloaded yet.' : shopProblem());
}

/** Stops the command when the sandbox can't run. It never runs the tests outside instead. */
export function requireSandbox(docker?: string): void {
  const problem = sandboxProblem(docker);
  if (problem) throw new Error(`The tests run in Docker, but ${problem}\nTo check and download everything, run:\n  npm run setup\nTo run directly on this machine instead, without its protection, put SANDBOX=off in front of the command.`);
}

/** Read a report that untrusted code may have written. Anything but a real report is one failure. */
export function readReport(text: string, log: string): TestRun {
  const failure = (error: string): TestRun => ({ passed: 0, failures: [{ title: 'starting Playwright in the sandbox', error }] });
  if (!text.trim()) return failure(stripAnsi(log).trim() || 'no report was written');
  try {
    return parseReport(JSON.parse(text) as JSONReport);
  } catch {
    return failure('the report could not be read');
  }
}

/**
 * Playwright in the container; its report goes to stdout and everything else to stderr. The relay
 * gets no output: a Node process sharing stdout makes it non-blocking, and cat then stops at 64 KB.
 */
const SCRIPT = 'node /sandbox/relay.mjs >/dev/null 2>&1 & timeout -k 10 "$0" node node_modules/@playwright/test/cli.js test "$@" 1>&2; node /sandbox/pages.mjs 1>&2; cat /tmp/report.json';

export const sandboxRunner = (timeoutMs = LIMITS.testRunTimeoutMs): RunTests => async (root, file, reportPath, { grep, repeat } = {}) => {
  const project = `agents-sandbox-${randomBytes(4).toString('hex')}`;
  const compose = ['compose', '--project-name', project, '--env-file', '/dev/null', '--file', COMPOSE_FILE];
  const env = { ...process.env, PROJECT_ROOT: fs.realpathSync(root), SHOP_FOLDER: shopFolder() };
  const started = Date.now();
  let startLog = '';
  const remove = (): void => void spawnSync('docker', [...compose, 'down', '--timeout', '0', '--volumes', '--remove-orphans'], { env, stdio: 'ignore' });

  process.once('exit', remove); // Ctrl+C
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn('docker', [
        ...compose, 'run', '--name', project, '--no-TTY', '--quiet', 'runner',
        'sh', '-c', SCRIPT, String(Math.ceil(timeoutMs / 1000)),
        file, '--reporter=json', '--output=/tmp/test-results',
        ...(grep ? ['--grep', grep] : []),
        ...(repeat ? [`--repeat-each=${repeat}`, '--workers=1'] : ['--workers=2']),
      ], { env, stdio: ['ignore', 'ignore', 'pipe'] });
      // The container stops itself at the limit. This is for when it doesn't.
      const stop = setTimeout(remove, timeoutMs + 60_000);
      child.stderr.setEncoding('utf8').on('data', (chunk: string) => (startLog = (startLog + chunk).slice(-MAX_LOG_CHARS)));
      child.on('error', reject);
      child.on('close', () => {
        clearTimeout(stop);
        resolve();
      });
    });
    // Docker's log is limited in size (compose.yaml), so a test can't fill the memory here.
    const output = spawnSync('docker', ['logs', project], { encoding: 'utf8', maxBuffer: MAX_REPORT_BYTES });
    const report = output.error ? '' : output.stdout;
    if (report.trim()) fs.writeFileSync(reportPath, report);
    const sites = spawnSync('docker', [...compose, 'logs', '--no-log-prefix', 'proxy'], { env, encoding: 'utf8' }).stdout ?? '';
    fs.writeFileSync(reportPath.replace(/\.json$/, '-sites.txt'), sites.split('\n').filter((l) => /^(allowed|refused|failed) /.test(l)).join('\n'));
    // Our own clock, because the test could fake anything that the container says.
    const stopped = Date.now() - started >= timeoutMs;
    return readReport(report, stopped ? `the run was stopped at the time limit (${timeoutMs / 1000} s)` : startLog);
  } finally {
    process.off('exit', remove);
    remove();
  }
};
