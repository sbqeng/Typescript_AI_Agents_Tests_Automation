import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { debugTest, findTest } from '../agents/orchestrator/debug_flow';
import { LIMITS } from '../config';
import { checkOnlyChanges, expectationChanges } from '../tools/checks';
import { lineDiff } from '../tools/diff';
import { paramsPath, type TestFiles } from '../tools/test_files';
import { RunLog } from '../tools/run_log';
import { runPlaywright, type RunTests, type TestRun } from '../tools/test_runner';

const REPO = path.resolve(__dirname, '..');
const FILE = 'tests/unit/test_rounding.ts';

/** src/utils/tax.ts of the project copy: a small rule for the made-up tests. */
const TAX = 'export const calculateTax = (subtotal: number): number => Math.round(subtotal * 8) / 100;\n';

const CODE = `import { calculateTax } from '../../src/utils/tax';
import { expect, testsFrom } from '../cases';

const test = testsFrom('unit/rounding.yaml');

test.each('rounds tax', async ({ data }) => {
  expect(calculateTax(data.subtotal)).toBe(data.expected);
});

test('other', async ({ data }) => {
  expect(calculateTax(data.subtotal)).toBe(data.expected);
});
`;
const params = (expected: number, other = 1.6): string => `# Rule: Tax is 8%, rounded to cents.
rounds tax:
  ten: { subtotal: 10, expected: ${expected} }

# Rule: Another rule.
other:
  subtotal: 20
  expected: ${other}
`;
const files = (expected: number, other?: number): TestFiles => ({ code: CODE, params: params(expected, other) });
/** An answer with only the YAML file: the code stays as it is. */
const block = (expected: number, other?: number): string => `\`\`\`yaml\n${params(expected, other)}\`\`\``;
const triage = (category: string, fix = ''): string => `CATEGORY: ${category}\nROOT_CAUSE: Because.\nCHANGE: something\n${fix}`;
const verdict = (confirmed: boolean, reason = 'the evidence shows it'): string => JSON.stringify({ confirmed, reason });
const review = (approved: boolean, reason = 'fits the rule', asProposed = false): string => JSON.stringify({ approved, reason, asProposed, steps: approved ? ['change 1 to 0.8'] : [] });

const failed = (n: number, passed = 0): TestRun => ({
  passed,
  failures: Array.from({ length: n }, () => ({ title: 'rounds tax: ten', error: 'expected 1, received 0.8' })),
});
const GREEN: TestRun = { passed: 5, failures: [] };

function scripted(answers: string[] = []) {
  const queue = [...answers];
  return new MockLanguageModelV4({
    doGenerate: async () => {
      const text = queue.shift();
      if (text === undefined) throw new Error('model called more often than scripted');
      return {
        content: [{ type: 'text', text }],
        finishReason: { unified: 'stop', raw: undefined },
        usage: {
          inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 5, text: 5, reasoning: undefined },
        },
        warnings: [],
      };
    },
  });
}

let root: string;
beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'debug-'));
  for (const item of ['src', 'tests', 'shop', 'skills', 'tsconfig.json', 'playwright.config.ts']) {
    fs.cpSync(path.join(REPO, item), path.join(root, item), { recursive: true });
  }
  fs.writeFileSync(path.join(root, 'src/utils/tax.ts'), TAX);
  fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(root, 'node_modules'));
  fs.writeFileSync(target(), CODE);
  fs.writeFileSync(valuesFile(), params(1));
});
afterEach(() => {
  // Whatever happens, no temporary test file may stay behind.
  for (const dir of ['tests/unit', 'tests/params/unit']) expect(fs.readdirSync(path.join(root, dir)).filter((f) => f.includes('debug_'))).toEqual([]);
  fs.rmSync(root, { recursive: true, force: true });
});
const target = (): string => path.join(root, FILE);
const valuesFile = (): string => path.join(root, paramsPath(FILE));
const values = (): string => fs.readFileSync(valuesFile(), 'utf8');

function run(
  answers: { planner?: string[]; executor?: string[]; debugger?: string[]; verifier?: string[] },
  results: TestRun[] | RunTests,
  options: { save?: boolean; runs?: number; test?: string } = {},
) {
  const queue = Array.isArray(results) ? [...results] : [];
  const models = {
    planner: scripted(answers.planner),
    executor: scripted(answers.executor),
    debugger: scripted(answers.debugger),
    verifier: scripted(answers.verifier),
  };
  const runTests: RunTests = Array.isArray(results)
    ? async () => {
        const next = queue.shift();
        if (!next) throw new Error('more runs than expected');
        return next;
      }
    : results;
  const log = new RunLog(root, 'debug', () => {});
  return { models, log, outcome: debugTest({ root, test: options.test ?? 'rounds tax', runs: options.runs ?? 5, save: options.save ?? false, models, log, runTests }) };
}
/** The usual fix: the debugger's file is right, so the executor isn't asked. */
const GOOD = { debugger: [triage('TEST_DEFECT', block(0.8))], planner: [review(true, 'fits the rule', true)] };

describe('debugTest', () => {
  it('reproduces, fixes and re-runs with real Playwright, and only shows the fix', async () => {
    const { outcome, models, log } = run(GOOD, runPlaywright, { runs: 3 });
    expect(await outcome).toMatchObject({
      status: 'proposed',
      message: expect.stringContaining('3 of 3'),
      cases: [{ title: expect.stringContaining('rounds tax: ten'), failed: 3, runs: 3 }],
      diff: expect.stringContaining('tests/params/unit/rounding.yaml\n  # Rule: Tax is 8%, rounded to cents.\n  rounds tax:\n-   ten: { subtotal: 10, expected: 1 }\n+   ten: { subtotal: 10, expected: 0.8 }'),
      expectationChanges: ['rounds tax: ten: expected: 1  →  0.8'],
      tokens: { input: 20, output: 10 },
    });
    expect(values()).toBe(params(1));
    expect(fs.readFileSync(log.path('proposal.yaml'), 'utf8')).toBe(params(0.8));
    const seen = JSON.stringify(models.debugger.doGenerateCalls[0].prompt);
    expect(seen).toContain('failed 3 of 3 runs (always fails)');
    expect(seen).toContain('Received: 0.8');
  });

  it('saves the fix with --fix', async () => {
    expect(await run(GOOD, [failed(5), GREEN], { save: true }).outcome).toMatchObject({ status: 'fixed' });
    expect(values()).toBe(params(0.8));
  });

  it('does not overwrite a file that was edited during the run', async () => {
    let calls = 0;
    const { outcome } = run(GOOD, async () => {
      calls += 1;
      if (calls === 1) return failed(5);
      fs.writeFileSync(valuesFile(), 'my edit');
      return GREEN;
    }, { save: true });
    expect(await outcome).toMatchObject({ status: 'proposed', message: expect.stringContaining('edited in the meantime') });
    expect(values()).toBe('my edit');
  });

  it.each([['rounds tax: ten', 2], ['rounds tax', 2], ['other', 2]])('runs only "%s", with real Playwright', async (test, passed) => {
    fs.writeFileSync(target(), `${CODE}\ntest('other rounds tax', async ({ data }) => {\n  expect(data.x).toBe(2);\n});\n`);
    fs.writeFileSync(valuesFile(), `${params(0.8)}\n# Rule: Not asked for.\nother rounds tax:\n  x: 1\n`);
    expect(await run({}, runPlaywright, { runs: 2, test }).outcome).toMatchObject({ status: 'healthy', message: `${test} passed every run (${passed} of ${passed})` });
  });

  it('uses no model when every run passes', async () => {
    expect(await run({}, [GREEN]).outcome).toMatchObject({ status: 'healthy', tokens: { input: 0 } });
  });

  it('tells the debugger when a test is flaky', async () => {
    const { outcome, models } = run({ debugger: [triage('APP_BUG')], verifier: [verdict(true)] }, [failed(2, 3)]);
    expect(await outcome).toMatchObject({ status: 'app_bug', cases: [{ failed: 2, runs: 5 }] });
    expect(JSON.stringify(models.debugger.doGenerateCalls[0].prompt)).toContain('failed 2 of 5 runs (FLAKY)');
    expect(JSON.stringify(models.verifier.doGenerateCalls[0].prompt)).toContain('failed 2 of 5 runs (FLAKY)');
  });

  it('sends a rejected fix and a failing fix back to the debugger', async () => {
    const { outcome, models } = run(
      {
        debugger: [triage('TEST_DEFECT', block(0.9)), triage('TEST_DEFECT', block(0.8)), triage('TEST_DEFECT', block(0.8))],
        planner: [review(false, 'hides the bug'), review(true), review(true)],
        executor: [block(0.7), block(0.8)],
      },
      [failed(5), failed(1, 4), GREEN],
    );
    expect(await outcome).toMatchObject({ status: 'proposed' });
    expect(JSON.stringify(models.debugger.doGenerateCalls[1].prompt)).toContain('hides the bug');
    expect(JSON.stringify(models.debugger.doGenerateCalls[2].prompt)).toContain('failed 1 of 5 runs (FLAKY)');
  });

  it('stops after the last round without changing the file', async () => {
    const n = LIMITS.debugAttempts;
    const { outcome } = run(
      { debugger: Array(n).fill(triage('TEST_DEFECT', block(0.9))), planner: Array(n).fill(review(false, 'no')) },
      [failed(5)],
      { save: true },
    );
    expect(await outcome).toMatchObject({ status: 'not_fixed', message: expect.stringContaining('rejected the fix: no') });
    expect(values()).toBe(params(1));
  });

  it('sends an unconfirmed verdict back to the debugger, and stops when none is confirmed', async () => {
    const n = LIMITS.debugAttempts;
    const { outcome, models } = run(
      { debugger: [triage('APP_BUG'), ...Array(n - 1).fill(triage('TEST_DEFECT'))], verifier: Array(n).fill(verdict(false, 'src/ looks right')) },
      [failed(5)],
    );
    expect(await outcome).toMatchObject({ status: 'undecided', message: expect.stringContaining('src/ looks right') });
    expect(models.verifier.doGenerateCalls).toHaveLength(2);
    expect(JSON.stringify(models.debugger.doGenerateCalls[1].prompt)).toContain('your verdict was not accepted: src/ looks right');
  });

  it('asks the executor when the debugger\'s file does not pass the checks, with the problems', async () => {
    const { outcome, models } = run(
      { ...GOOD, debugger: [triage('TEST_DEFECT', block(0.8, 1.7))], executor: [block(0.8)] },
      [failed(5), GREEN],
    );
    expect(await outcome).toMatchObject({ status: 'proposed' });
    expect(models.executor.doGenerateCalls).toHaveLength(1);
    expect(JSON.stringify(models.executor.doGenerateCalls[0].prompt)).toContain('other was changed; change only rounds tax');
  });

  it('makes the executor retry when it touches another test', async () => {
    const { outcome, models } = run({ ...GOOD, planner: [review(true)], executor: [block(0.8, 1.7), block(0.8)] }, [failed(5), GREEN]);
    expect(await outcome).toMatchObject({ status: 'proposed' });
    expect(JSON.stringify(models.executor.doGenerateCalls[1].prompt)).toContain('other was changed; change only rounds tax');
  });

  it('reports a cause outside the test file, and problems that are not the test', async () => {
    expect(await run({ debugger: [triage('TEST_DEFECT')], verifier: [verdict(true, 'src/ is wrong')] }, [failed(5)]).outcome).toMatchObject({
      status: 'diagnosed',
      message: 'Because. Suggested change: something Confirmed: src/ is wrong',
    });
    const offline = { passed: 0, failures: [{ title: 'rounds tax: ten', error: 'net::ERR_FAILED' }] };
    expect(await run({}, [offline]).outcome).toMatchObject({ status: 'environment', message: expect.stringContaining('net::ERR_FAILED') });
    const broken = { passed: 0, failures: [{ title: 'loading the test file', error: 'no tests were found' }] };
    expect(await run({}, [broken]).outcome).toMatchObject({ status: 'environment', message: 'loading the test file: no tests were found' });
  });
});

describe('helpers', () => {
  it('finds a test by name, with or without a case', () => {
    expect(findTest(REPO, 'invalid login: both empty')).toMatchObject({ file: 'tests/e2e/test_login.ts', name: 'invalid login', caseId: 'both empty' });
    expect(findTest(REPO, 'invalid login')).toMatchObject({ file: 'tests/e2e/test_login.ts', caseId: undefined });
    expect(() => findTest(REPO, 'nope')).toThrow('no test called "nope"');
    expect(() => findTest(REPO, 'invalid login: nope')).toThrow('"invalid login" has no case "nope". It has: locked account');
  });
  it('shows changed expectations and values, and nothing else', () => {
    expect(expectationChanges(files(1), files(1))).toEqual([]);
    expect(expectationChanges(files(1), { code: `${CODE}// words\n`, params: `# words\n\n${params(1)}` })).toEqual([]);
    expect(expectationChanges(files(1), files(0.8, 2))).toEqual(['rounds tax: ten: expected: 1  →  0.8', 'other: expected: 1.6  →  2']);
    expect(expectationChanges(files(1), { ...files(1), code: CODE.replace('toBe(data.expected)', 'toBe(1)') })).toEqual([
      'rounds tax: expect(calculateTax(data.subtotal)).toBe(data.expected)  →  expect(calculateTax(data.subtotal)).toBe(1)',
    ]);
  });
  it('allows a change to the named test only, in both files', () => {
    expect(checkOnlyChanges(files(1), files(0.8), 'rounds tax')).toEqual([]);
    expect(checkOnlyChanges(files(1), files(0.8), 'other')).toEqual(['rounds tax was changed; change only other']);
    expect(checkOnlyChanges(files(1), { ...files(1), code: CODE.replace('toBe(', 'toEqual(') }, 'other')).toEqual(['rounds tax was changed; change only other']);
  });
  it('prints removed lines before added ones', () => expect(lineDiff('a\nold\nc', 'a\nnew\nc')).toBe('  a\n- old\n+ new\n  c'));
});
