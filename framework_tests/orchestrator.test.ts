import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { orchestrate } from '../agents/orchestrator/write_flow';
import type { TestPlan } from '../agents/planner';
import { LIMITS } from '../config';
import { RunLog } from '../tools/run_log';
import { paramsPath, type TestFiles } from '../tools/test_files';
import { runPlaywright, type RunTests, type TestRun } from '../tools/test_runner';

/** The whole pipeline with scripted model answers, the real checks, and a throwaway project copy. */

const REPO = path.resolve(__dirname, '..');
const FILE = 'tests/unit/test_rounding.ts';

/** src/utils/tax.ts of the project copy: a small rule for the made-up tests. */
const TAX = 'export const calculateTax = (subtotal: number): number => Math.round(subtotal * 8) / 100;\n';

const PLAN: TestPlan = {
  tier: 'unit',
  file: FILE,
  summary: 'Tax rounding',
  tests: [{
    name: 'rounds tax',
    rule: 'Tax is rounded to cents',
    fixtures: [],
    cases: [{ id: 'ten', kind: 'positive', input: '10', expected: '0.8' }],
    steps: ['Calculate', 'Assert'],
  }],
  missingApi: [],
  alreadyCovered: '',
  openQuestion: '',
  notAllowed: '',
};

const CODE = `import { calculateTax } from '../../src/utils/tax';
import { expect, testsFrom } from '../cases';

const test = testsFrom('unit/rounding.yaml');

test.each('rounds tax', async ({ data }) => {
  expect(calculateTax(data.subtotal)).toBe(data.expected);
});
`;
const params = (expected: number, more = ''): string => `# Rule: Tax is rounded to cents.
rounds tax:
  ten: { subtotal: 10, expected: ${expected} }
${more}`;
const yaml = (text: string): string => `\`\`\`yaml\n${text}\`\`\``;
const block = (expected: number, code = CODE): string => `\`\`\`ts\n${code}\`\`\`\n${yaml(params(expected))}`;
const triage = (category: string, fix = ''): string => `CATEGORY: ${category}\nROOT_CAUSE: because\nCHANGE: something\n${fix}`;
const verdict = (confirmed: boolean, reason = 'the evidence shows it'): string => JSON.stringify({ confirmed, reason });

const GREEN: TestRun = { passed: 1, failures: [] };
/** Reruns of a planned test that still fails: one for each rerun the run makes. */
const reruns = (): TestRun[] => Array<TestRun>(LIMITS.flakyReruns).fill({ passed: 0, failures: [{ title: 'rounds tax: ten', error: 'expected 1, received 0.8' }] });
const RED: TestRun = { passed: 0, failures: [{ title: 'rounds tax: ten', error: 'expected 1, received 0.8' }] };

/** A model that gives these answers in order, and fails the test if it is called more often. */
function scripted(...answers: string[]) {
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
let lines: string[];

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'agents-'));
  for (const item of ['src', 'tests', 'shop', 'skills', 'tsconfig.json', 'playwright.config.ts']) {
    fs.cpSync(path.join(REPO, item), path.join(root, item), { recursive: true });
  }
  fs.writeFileSync(path.join(root, 'src/utils/tax.ts'), TAX);
  fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(root, 'node_modules'));
  lines = [];
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function run(
  script: { planner?: string[]; executor?: string[]; debugger?: string[]; verifier?: string[] },
  runs: TestRun[] | RunTests,
  goal = 'round tax',
) {
  const queue = Array.isArray(runs) ? [...runs] : [];
  const models = {
    planner: scripted(...(script.planner ?? [JSON.stringify(PLAN)])),
    executor: scripted(...(script.executor ?? [])),
    debugger: scripted(...(script.debugger ?? [])),
    verifier: scripted(...(script.verifier ?? [])),
  };
  const runTests: RunTests = Array.isArray(runs) ? async () => queue.shift() ?? RED : runs;
  const log = new RunLog(root, 'round tax', (line) => lines.push(line));
  return { models, log, outcome: orchestrate({ root, goal, models, log, runTests }) };
}

const target = (): string => path.join(root, FILE);
const valuesFile = (): string => path.join(root, paramsPath(FILE));
const saved = (): TestFiles => ({ code: fs.readFileSync(target(), 'utf8'), params: fs.readFileSync(valuesFile(), 'utf8') });
const nothingLeft = (): void => expect([target(), valuesFile()].filter((f) => fs.existsSync(f))).toEqual([]);
const put = (): void => {
  fs.writeFileSync(target(), CODE);
  fs.writeFileSync(valuesFile(), params(0.8));
};

describe('orchestrate', () => {
  it('plans, writes, runs with real Playwright, and keeps the passing test', async () => {
    const { outcome, log } = run({ executor: [block(0.8)] }, runPlaywright);
    expect(await outcome).toMatchObject({ status: 'passed', passed: 1, debugAttempts: 0, tokens: { input: 20, output: 10 } });
    expect(saved()).toEqual({ code: CODE, params: params(0.8) });
    expect(fs.readdirSync(log.dir)).toEqual(expect.arrayContaining(['plan-1.json', 'version-1.ts', 'version-1.yaml', 'report-1.json', 'summary.json', 'progress.log']));
  });

  it('debugs a real failing test until it passes', async () => {
    const { outcome, models } = run(
      { executor: [block(1)], debugger: [triage('TEST_DEFECT', block(0.8))], verifier: [verdict(true)] },
      runPlaywright,
    );
    expect(await outcome).toMatchObject({ status: 'passed', debugAttempts: 1 });
    expect(saved()).toEqual({ code: CODE, params: params(0.8) });
    // The debugger saw Playwright's own error, not a summary.
    expect(JSON.stringify(models.debugger.doGenerateCalls[0].prompt)).toContain('Received: 0.8');
  });

  it('sends the exact check problems back to the executor', async () => {
    const wrong = CODE.replace('calculateTax(data', 'calculateVat(data');
    const { outcome, models } = run({ executor: [block(0.8, wrong), block(0.8)] }, [GREEN]);
    expect(await outcome).toMatchObject({ status: 'passed' });
    expect(JSON.stringify(models.executor.doGenerateCalls[1].prompt)).toContain("Cannot find name 'calculateVat'");
  });

  it('never runs or saves code that keeps failing the checks', async () => {
    const answers = Array.from({ length: LIMITS.writeAttempts }, () => 'I would write a test here.');
    const { outcome } = run({ executor: answers }, async () => {
      throw new Error('must not run');
    });
    expect(await outcome).toMatchObject({ status: 'rejected' });
    nothingLeft();
  });

  it('stops at the debug limit and removes the failing test', async () => {
    const fixes = Array.from({ length: LIMITS.debugAttempts }, () => triage('TEST_DEFECT', block(1)));
    const { outcome } = run({ executor: [block(1)], debugger: fixes }, []);
    expect(await outcome).toMatchObject({ status: 'failed', debugAttempts: LIMITS.debugAttempts });
    nothingLeft();
  });

  it('does not run a fix that weakens the test', async () => {
    const weakened = CODE.replace('toBe(data.expected)', 'toMatchObject(data.expected)');
    const { outcome, models } = run(
      { executor: [block(1)], debugger: [triage('TEST_DEFECT', block(1, weakened)), triage('TEST_DEFECT', block(0.8))], verifier: [verdict(true)] },
      [RED, ...reruns(), GREEN],
    );
    expect(await outcome).toMatchObject({ status: 'passed', debugAttempts: 2 });
    expect(JSON.stringify(models.debugger.doGenerateCalls[1].prompt)).toContain('loosened to a partial one');
  });

  it('keeps a test that finds a site bug, failing, when it fails again on a rerun', async () => {
    const { outcome, models } = run({ executor: [block(1)], debugger: [triage('APP_BUG')], verifier: [verdict(true, 'received 0.8 breaks the rule')] }, [RED, RED]);
    expect(await outcome).toMatchObject({ status: 'app_bug', message: expect.stringContaining('stays in tests/'), failures: RED.failures });
    expect(saved().params).toContain('ten: { subtotal: 10, expected: 1 }');
    expect(JSON.stringify(models.verifier.doGenerateCalls[0].prompt)).toContain('the site is wrong (APP_BUG)');
  });

  it('sends a site-bug verdict the verifier does not confirm back to the debugger', async () => {
    const { outcome, models } = run(
      {
        executor: [block(1)],
        debugger: [triage('APP_BUG'), triage('TEST_DEFECT', block(0.8))],
        verifier: [verdict(false, 'the plan expects 0.8'), verdict(true)],
      },
      [RED, ...reruns(), GREEN],
    );
    expect(await outcome).toMatchObject({ status: 'passed', debugAttempts: 2 });
    expect(JSON.stringify(models.debugger.doGenerateCalls[1].prompt)).toContain('APP_BUG verdict was not accepted: the plan expects 0.8');
  });

  it('refuses a site-bug verdict on an error from the test code, without asking the verifier', async () => {
    const typo = { passed: 0, failures: [{ title: 'rounds tax: ten', error: 'TypeError: page.addToCart is not a function' }] };
    const { outcome, models } = run({ executor: [block(0.8)], debugger: [triage('APP_BUG'), triage('TEST_DEFECT', block(0.8))] }, [typo, ...reruns(), GREEN]);
    expect(await outcome).toMatchObject({ status: 'passed' });
    expect(JSON.stringify(models.debugger.doGenerateCalls[1].prompt)).toContain('every error comes from the test code');
  });

  it('tells the debugger which fixes it already proposed', async () => {
    const { outcome, models } = run(
      { executor: [block(1)], debugger: [triage('TEST_DEFECT', block(0.8)), triage('APP_BUG')], verifier: [verdict(true, 'the fix is right'), verdict(true, 'received 0.8 breaks the rule')] },
      [RED, RED],
    );
    expect(await outcome).toMatchObject({ status: 'app_bug' });
    expect(JSON.stringify(models.debugger.doGenerateCalls[1].prompt)).toContain('Do not propose these again:\\n- something');
  });

  it('accepts a network verdict only when an error shows a network problem', async () => {
    const slow = { passed: 0, failures: [{ title: 'rounds tax: ten', error: 'page.goto: Timeout 30000ms exceeded' }] };
    expect(await run({ executor: [block(0.8)], debugger: [triage('ENVIRONMENT')] }, [slow]).outcome).toMatchObject({ status: 'environment' });

    const limit = LIMITS.debugAttempts;
    const { outcome } = run({ executor: [block(1)], debugger: Array(limit).fill(triage('ENVIRONMENT')) }, [RED]);
    expect(await outcome).toMatchObject({ status: 'undecided', message: expect.stringContaining('no failure shows one') });
  });

  it('does not run a fix that changes an expected value unless the verifier confirms it', async () => {
    let runs = 0;
    const { outcome, models } = run(
      {
        executor: [block(1)],
        debugger: Array(LIMITS.debugAttempts).fill(triage('TEST_DEFECT', block(0.8))),
        verifier: Array(LIMITS.debugAttempts).fill(verdict(false, 'only matches the site')),
      },
      async () => {
        runs += 1;
        return RED;
      },
    );
    expect(await outcome).toMatchObject({ status: 'failed', message: expect.stringContaining('only matches the site') });
    expect(runs).toBe(1 + LIMITS.flakyReruns);
    expect(JSON.stringify(models.verifier.doGenerateCalls[0].prompt)).toContain('rounds tax: ten: expected: 1  →  0.8');
  });

  it('recognises a network failure without asking a model', async () => {
    const offline = { passed: 0, failures: [{ title: 't', error: 'net::ERR_INTERNET_DISCONNECTED' }] };
    expect(await run({ executor: [block(0.8)] }, [offline]).outcome).toMatchObject({
      status: 'environment', debugAttempts: 0, message: expect.stringContaining('net::ERR_INTERNET_DISCONNECTED'),
    });
  });

  it('stops before writing when the page objects lack something', async () => {
    const plan = { ...PLAN, missingApi: ['InventoryPage.openMenu'] };
    expect(await run({ planner: [JSON.stringify(plan)] }, []).outcome).toMatchObject({
      status: 'blocked',
      message: expect.stringContaining('InventoryPage.openMenu'),
    });
  });

  it('refuses a goal that no test may do, before writing anything', async () => {
    const plan = { ...PLAN, tests: [], missingApi: ['BasePage.openExternal'], notAllowed: 'It opens another site.' };
    const { outcome, models } = run({ planner: [JSON.stringify(plan)] }, [], 'open https://example.com and check its title');
    expect(await outcome).toMatchObject({ status: 'not_allowed', message: 'It opens another site.' });
    expect(models.planner.doGenerateCalls).toHaveLength(1);
    nothingLeft();
  });

  it('does not let the planner refuse a goal that shows no reason for it', async () => {
    const refused = JSON.stringify({ ...PLAN, tests: [], notAllowed: 'It opens another site.' });
    const { outcome, models } = run({ planner: [refused, JSON.stringify(PLAN)], executor: [block(0.8)] }, [GREEN]);
    expect(await outcome).toMatchObject({ status: 'passed' });
    expect(JSON.stringify(models.planner.doGenerateCalls[1].prompt)).toContain('names no other site, command or file');

    expect(await run({ planner: [refused, refused] }, []).outcome).toMatchObject({ status: 'invalid_plan' });
  });

  it('does not let the planner block a run on something that already exists', async () => {
    const plan = { ...PLAN, missingApi: ['SiteHeader.logout'] };
    const { outcome, models } = run({ planner: [JSON.stringify(plan), JSON.stringify(PLAN)], executor: [block(0.8)] }, [GREEN]);
    expect(await outcome).toMatchObject({ status: 'passed' });
    expect(JSON.stringify(models.planner.doGenerateCalls[1].prompt)).toContain('SiteHeader.logout, which already exists');
  });

  it('retries when the plan is not readable, and gives up cleanly at the limit', async () => {
    const cutOff = JSON.stringify(PLAN).slice(0, 80);
    const retried = run({ planner: [cutOff, JSON.stringify(PLAN)], executor: [block(0.8)] }, [GREEN]);
    expect(await retried.outcome).toMatchObject({ status: 'passed' });
    expect(JSON.stringify(retried.models.planner.doGenerateCalls[1].prompt)).toContain('not valid JSON');

    const gaveUp = run({ planner: [cutOff, ''] }, []);
    expect(await gaveUp.outcome).toMatchObject({ status: 'invalid_plan' });
    expect(fs.readFileSync(path.join(gaveUp.log.dir, 'plan-1-unreadable.txt'), 'utf8')).toBe(cutOff);
  });

  it('stops after one call when an existing test already covers the goal', async () => {
    put();
    const covered = JSON.stringify({ ...PLAN, tests: [], alreadyCovered: 'rounds tax: ten' });
    const { outcome, models } = run({ planner: [covered], verifier: [verdict(true, 'the rule checks the price')] }, []);
    expect(await outcome).toMatchObject({ status: 'already_covered', file: FILE });
    expect(models.planner.doGenerateCalls).toHaveLength(1);
    expect(models.verifier.doGenerateCalls).toHaveLength(1);
    expect(models.executor.doGenerateCalls).toHaveLength(0);
    expect(saved()).toEqual({ code: CODE, params: params(0.8) });
  });

  it('stays blocked, without a verifier call, when a goal needs page-object members', async () => {
    const plan = JSON.stringify({ ...PLAN, tests: [], missingApi: ['SiteHeader.teleport'] });
    const { outcome, models } = run({ planner: [plan] }, []);
    expect(await outcome).toMatchObject({ status: 'blocked', message: expect.stringContaining('SiteHeader.teleport') });
    expect(models.verifier.doGenerateCalls).toHaveLength(0);
  });

  it('removes a test that finds a site bug when it passes on a rerun', async () => {
    const { outcome } = run({ executor: [block(1)], debugger: [triage('APP_BUG')], verifier: [verdict(true, 'received 0.8 breaks the rule')] }, [RED, ...reruns(), GREEN]);
    expect(await outcome).toMatchObject({ status: 'app_bug', message: expect.stringContaining('is not kept') });
    nothingLeft();
  });

  it('removes a site-bug test when the rerun cannot reach the shop', async () => {
    const network = { title: 'rounds tax: ten', error: 'net::ERR_CONNECTION_REFUSED at http://localhost:8080' };
    const { outcome } = run({ executor: [block(1)], debugger: [triage('APP_BUG')], verifier: [verdict(true, 'received 0.8 breaks the rule')] }, [RED, ...reruns(), { passed: 0, failures: [network] }]);
    expect(await outcome).toMatchObject({ status: 'app_bug', message: expect.stringContaining('is not kept') });
    nothingLeft();
  });

  it('removes a site-bug test when the rerun fails in the file itself, not in the planned test', async () => {
    const loading = { title: 'loading the test file', error: 'x' };
    const { outcome } = run({ executor: [block(1)], debugger: [triage('APP_BUG')], verifier: [verdict(true, 'received 0.8 breaks the rule')] }, [RED, ...reruns(), { passed: 0, failures: [loading] }]);
    expect(await outcome).toMatchObject({ status: 'app_bug', message: expect.stringContaining('is not kept') });
    nothingLeft();
  });

  it('ends as diagnosed when the verifier confirms a test defect whose cause is in src/', async () => {
    const inSrc = 'CATEGORY: TEST_DEFECT\nROOT_CAUSE: the page object in src/pages/cart_page.ts returns the wrong total\nCHANGE: something\n';
    const { outcome, models } = run({ executor: [block(1)], debugger: [inSrc], verifier: [verdict(true, 'the page object is wrong')] }, [RED]);
    expect(await outcome).toMatchObject({ status: 'diagnosed' });
    expect(models.verifier.doGenerateCalls).toHaveLength(1);
  });

  it('asks the debugger again when a test defect has no fix and its cause is not in src/', async () => {
    const noSrc = 'CATEGORY: TEST_DEFECT\nROOT_CAUSE: the expected total is written as 1 instead of 0.8\nCHANGE: something\n';
    const { outcome, models } = run({ executor: [block(1)], debugger: [noSrc, triage('TEST_DEFECT', block(0.8))], verifier: [verdict(true, 'the plan expects 0.8')] }, [RED, ...reruns(), GREEN]);
    expect(await outcome).toMatchObject({ status: 'passed', debugAttempts: 2 });
    // The only verifier call is for the changed expected value of the fix, not for the first answer.
    expect(models.verifier.doGenerateCalls).toHaveLength(1);
    expect(JSON.stringify(models.verifier.doGenerateCalls[0].prompt)).toContain('0.8');
  });

  it('stops without a debugger call when a planned test comes and goes', async () => {
    const { outcome, models } = run({ executor: [block(0.8)] }, [RED, GREEN]);
    expect(await outcome).toMatchObject({ status: 'failed', message: expect.stringContaining('comes and goes') });
    expect(models.debugger.doGenerateCalls).toHaveLength(0);
    nothingLeft();
  });

  it('asks the person when the goal leaves open the right result, with one planner call', async () => {
    const asked = JSON.stringify({ ...PLAN, tests: [], openQuestion: 'Which discount applies to the sheet price?' });
    const { outcome, models } = run({ planner: [asked], verifier: [verdict(true, 'the goal names no discount')] }, []);
    expect(await outcome).toMatchObject({ status: 'needs_input', message: expect.stringContaining('Which discount') });
    expect(models.planner.doGenerateCalls).toHaveLength(1);
    expect(models.executor.doGenerateCalls).toHaveLength(0);
    nothingLeft();
  });

  it('does not ask when the rule already gives the value', async () => {
    const asked = JSON.stringify({ ...PLAN, tests: [], openQuestion: 'What is the tax on 10?' });
    const { outcome } = run({ planner: [asked], verifier: [verdict(false, 'the rule says 8% rounded to cents')] }, []);
    expect(await outcome).toMatchObject({ status: 'invalid_plan', message: expect.stringContaining('8% rounded') });
  });

  it('stops with invalid_plan when the verifier does not confirm that the test covers the goal', async () => {
    put();
    const covered = JSON.stringify({ ...PLAN, tests: [], alreadyCovered: 'rounds tax: ten' });
    const { outcome } = run({ planner: [covered], verifier: [verdict(false, 'that test checks tax, not the goal')] }, []);
    expect(await outcome).toMatchObject({ status: 'invalid_plan', message: expect.stringContaining('that test checks tax') });
  });

  it('sends back a plan that names a title the file does not have', async () => {
    put();
    const wrong = JSON.stringify({ ...PLAN, tests: [], alreadyCovered: 'rounding: ten' });
    const { outcome, models } = run({ planner: [wrong, JSON.stringify({ ...PLAN, tests: [], alreadyCovered: 'rounds tax: ten' })], verifier: [verdict(true, 'the rule checks it')] }, []);
    expect(await outcome).toMatchObject({ status: 'already_covered' });
    expect(JSON.stringify(models.planner.doGenerateCalls[1].prompt)).toContain('is not a test or case title');
  });

  it('asks again when the executor changes nothing', async () => {
    put();
    const more = yaml(params(0.8, '  twenty: { subtotal: 20, expected: 1.6 }\n'));
    const { outcome, models } = run({ executor: [block(0.8), more] }, [GREEN, GREEN]);
    expect(await outcome).toMatchObject({ status: 'passed' });
    expect(JSON.stringify(models.executor.doGenerateCalls[1].prompt)).toContain('the files are unchanged');
  });

  it('refuses a plan that points outside tests/', async () => {
    const bad = JSON.stringify({ ...PLAN, file: 'tests/unit/../../src/pages/login_page.ts' });
    expect(await run({ planner: [bad, bad] }, []).outcome).toMatchObject({ status: 'invalid_plan' });
  });

  describe('extending a file with tests that fail already', () => {
    const old = (title: string) => ({ title: `${title}`, error: 'expected 2, received 1' });
    const extend = (runs: TestRun[], fixes: string[] = []) => {
      put();
      const code = `${CODE}\ntest.each('old', async ({ data }) => {\n  expect(data.x).toBe(1);\n});\n`;
      const values = params(0.8, '\n# Rule: Old.\nold:\n  a: { x: 1 }\n');
      fs.writeFileSync(target(), code);
      fs.writeFileSync(valuesFile(), values);
      return run({ executor: [yaml(`${values}  b: { x: 1 }\n`)], debugger: fixes }, runs);
    };

    it('leaves them alone, and names them', async () => {
      const before = { passed: 1, failures: [old('old: a')] };
      const { outcome, models } = extend([before, before]);
      expect(await outcome).toMatchObject({ status: 'passed', message: expect.stringContaining('failed before this run and still do: old: a') });
      expect(models.debugger.doGenerateCalls).toHaveLength(0);
      expect(saved().params).toContain('  b: { x: 1 }');
    });

    const unreadable = { title: 'loading the test file', error: 'x' };
    it.each([
      ['a planned case that failed before', [old('rounds tax: ten')], [old('rounds tax: ten')]],
      ['a test that passed before, and fails on every rerun', [], [old('old: a')]],
      ['a file that does not load', [unreadable], [unreadable]],
    ])('still debugs %s', async (name, before, after) => {
      const red = { passed: 0, failures: after };
      const again = name.includes('does not load') ? [] : Array<TestRun>(LIMITS.flakyReruns).fill(red);
      const { outcome, models } = extend([{ passed: 1, failures: before }, red, ...again, GREEN], [triage('TEST_DEFECT', yaml(`${params(0.8, '\n# Rule: Old.\nold:\n  a: { x: 1 }\n')}  b: { x: 1 }\n`))]);
      expect(await outcome).toMatchObject({ status: 'passed', debugAttempts: 1 });
      expect(models.debugger.doGenerateCalls).toHaveLength(1);
    });

    it('keeps the new test, without a model, when an old test passes on a rerun', async () => {
      const red = { passed: 1, failures: [old('old: a')] };
      const { outcome, models } = extend([GREEN, red, red, GREEN]);
      expect(await outcome).toMatchObject({ status: 'passed', debugAttempts: 0, message: expect.stringContaining('fail only sometimes, so look at them: old: a') });
      expect(models.debugger.doGenerateCalls).toHaveLength(0);
      expect(saved().params).toContain('  b: { x: 1 }');
    });

    it('does not keep a site-bug test when only an old test fails', async () => {
      put();
      const code = `${CODE}\ntest.each('old', async ({ data }) => {\n  expect(data.x).toBe(1);\n});\n`;
      fs.writeFileSync(target(), code);
      fs.writeFileSync(valuesFile(), params(0.8, '\n# Rule: Old.\nold:\n  a: { x: 1 }\n'));
      const red = { passed: 0, failures: [old('old: a')] };
      const { outcome } = run({ executor: [yaml(`${params(0.8, '\n# Rule: Old.\nold:\n  a: { x: 1 }\n')}  b: { x: 1 }\n`)], debugger: [triage('APP_BUG')], verifier: [verdict(true, 'the old test is wrong')] }, [{ passed: 1, failures: [] }, red, ...Array<TestRun>(LIMITS.flakyReruns).fill(red)]);
      expect(await outcome).toMatchObject({ status: 'app_bug', message: expect.stringContaining('is not kept') });
    });

    it('calls the debugger when an old test fails on every rerun', async () => {
      const red = { passed: 1, failures: [old('old: a')] };
      const fix = triage('TEST_DEFECT', yaml(`${params(0.8, '\n# Rule: Old.\nold:\n  a: { x: 1 }\n')}  b: { x: 1 }\n`));
      const results = [GREEN, ...Array<TestRun>(1 + LIMITS.flakyReruns).fill(red), GREEN];
      const { outcome } = extend(results, [fix]);
      expect(await outcome).toMatchObject({ status: 'passed', debugAttempts: 1 });
    });

    it('debugs an old test that failed only sometimes, and then on every rerun', async () => {
      const red = { passed: 1, failures: [old('old: a')] };
      const planned = { passed: 0, failures: [old('rounds tax: ten')] };
      const both = { passed: 0, failures: [old('old: a'), old('rounds tax: ten')] };
      const fix = triage('TEST_DEFECT', yaml(`${params(0.8, '\n# Rule: Old.\nold:\n  a: { x: 1 }\n')}  b: { x: 1 }\n`));
      // Run 1: the reruns of the planned case always fail, and old passes on its first rerun. Run 2: old fails on every rerun.
      const results = [GREEN, both, ...Array<TestRun>(LIMITS.flakyReruns).fill(planned), ...Array<TestRun>(1 + LIMITS.flakyReruns).fill(red), GREEN];
      const { outcome } = extend(results, [fix, fix]);
      expect(await outcome).toMatchObject({ status: 'passed', debugAttempts: 2, message: expect.not.stringContaining('only sometimes') });
    });

    it('stops at once when the shop does not start', async () => {
      const down = { passed: 0, failures: [{ title: 'x', error: 'Error: the shop did not start in 20 s' }] };
      expect(await extend([down]).outcome).toMatchObject({ status: 'environment', message: expect.stringContaining('the shop did not start') });
      expect(saved().params).not.toContain('  b: { x: 1 }');
    });
  });

  it('puts an existing file back when the run crashes', async () => {
    put();
    let runs = 0;
    const { outcome } = run({ executor: [yaml(params(0.8, '  twenty: { subtotal: 20, expected: 1.6 }\n'))] }, async () => {
      runs += 1;
      if (runs === 1) return GREEN; // the file as it was
      expect(saved().params).toContain('twenty');
      throw new Error('crash');
    });
    await expect(outcome).rejects.toThrow('crash');
    expect(saved()).toEqual({ code: CODE, params: params(0.8) });
  });
});
