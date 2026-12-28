import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import type { JSONReport, JSONReportSuite } from '@playwright/test/reporter';
import { LIMITS } from '../config';

export interface TestFailure {
  title: string;
  error: string;
}

export interface TestRun {
  passed: number;
  failures: TestFailure[];
}

export interface RunOptions {
  /** Only tests whose title matches this regular expression. */
  grep?: string;
  /** Run each test this many times, one after another. */
  repeat?: number;
}

export type RunTests = (root: string, file: string, reportPath: string, options?: RunOptions) => Promise<TestRun>;

export const stripAnsi = (text: string): string => text.replace(/\u001b\[[0-9;]*m/g, '');

/** Results come from Playwright's own JSON report, never from a model's account of them. */
export function parseReport(report: JSONReport): TestRun {
  const run: TestRun = { passed: 0, failures: [] };
  const visit = (suite: JSONReportSuite, parents: string[]): void => {
    for (const spec of suite.specs) {
      const title = [...parents, spec.title].join(' › ');
      for (const t of spec.tests) {
        const result = t.results.at(-1);
        if (t.status === 'expected' && result?.status === 'passed') {
          run.passed += 1;
          continue;
        }
        const messages = result?.errors.map((e) => e.message ?? '').filter(Boolean) ?? [];
        run.failures.push({ title, error: stripAnsi(messages.join('\n\n')) || `status: ${result?.status ?? t.status}` });
      }
    }
    for (const child of suite.suites ?? []) visit(child, [...parents, child.title]);
  };
  for (const suite of report.suites) visit(suite, []);
  for (const e of report.errors) run.failures.push({ title: 'loading the test file', error: stripAnsi(e.message ?? 'unknown error') });
  if (run.passed + run.failures.length === 0) run.failures.push({ title: 'loading the test file', error: 'no tests were found' });
  return run;
}

/** Run one test file with Playwright and read its JSON report. */
export const runPlaywright: RunTests = async (root, file, reportPath, { grep, repeat } = {}) => {
  // The tests need no secrets, so don't hand generated code the credentials.
  const { ANTHROPIC_API_KEY: _key, CLAUDE_CODE_OAUTH_TOKEN: _token, ...env } = process.env;
  const output = await new Promise<string>((resolve, reject) => {
    const cli = path.join(root, 'node_modules/@playwright/test/cli.js');
    const child = spawn(process.execPath, [
      cli, 'test', file, '--reporter=json',
      ...(grep ? ['--grep', grep] : []),
      ...(repeat ? [`--repeat-each=${repeat}`, '--workers=1'] : []),
    ], {
      cwd: root,
      env: { ...env, PLAYWRIGHT_JSON_OUTPUT_FILE: reportPath },
      timeout: LIMITS.testRunTimeoutMs,
    });
    let text = '';
    child.stdout.on('data', (chunk) => (text += chunk));
    child.stderr.on('data', (chunk) => (text += chunk));
    child.on('error', reject);
    child.on('close', () => resolve(text));
  });
  if (!fs.existsSync(reportPath)) {
    return { passed: 0, failures: [{ title: 'starting Playwright', error: stripAnsi(output) || 'no report was written (timeout?)' }] };
  }
  return parseReport(JSON.parse(fs.readFileSync(reportPath, 'utf8')) as JSONReport);
};

/** Network and browser errors, and what shop/server.ts says when the shop doesn't start. */
export const ENVIRONMENT_ERROR =
  /net::ERR_|ENOTFOUND|ECONNREFUSED|ECONNRESET|EAI_AGAIN|Executable doesn't exist|distribution 'chrome' is not found|the shop (did not start|needs Python|could not be emptied|is not downloaded)/;

/** True when every failure is a network/browser problem, which no change to the test can fix. */
export const isEnvironmentFailure = (run: TestRun): boolean =>
  run.failures.length > 0 && run.failures.every((f) => ENVIRONMENT_ERROR.test(f.error));

/** What to tell a person: with the error itself, because a wrong address looks like a network failure. */
export function environmentMessage(run: TestRun): string {
  const line = run.failures[0].error.split('\n').find((l) => ENVIRONMENT_ERROR.test(l)) ?? '';
  return `the network or the browser failed, not the test: ${line.trim()}`;
}
