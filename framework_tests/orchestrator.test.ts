import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MockLanguageModelV4 } from 'ai/test';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { orchestrate } from '../agents/orchestrator/write_flow';
import type { TestPlan } from '../agents/planner';
import { LIMITS } from '../config';
import { RunLog } from '../tools/run_log';
import { runPlaywright, type RunTests, type TestRun } from '../tools/test_runner';

/** The whole pipeline with scripted model answers, the real checks, and a throwaway project copy. */

const REPO = path.resolve(__dirname, '..');
const FILE = 'tests/unit/test_rounding.ts';

const PLAN: TestPlan = {
  tier: 'unit',
  file: FILE,
  describe: 'TestRounding',
  summary: 'Tax rounding',
  tests: [{
    name: 'test_rounds_tax',
    rule: 'Tax is rounded to cents',
    fixtures: [],
    cases: [{ id: 'ten', kind: 'positive', input: '10', expected: '0.8' }],
    steps: ['Calculate', 'Assert'],
  }],
  missingApi: [],
};

const code = (expected: number): string => `import { doc, expect, param, parametrize, test } from '../fixtures';
import { calculateTax } from '../../src/utils/price_utils';

/** Tax rounding. */
test.describe('TestRounding', { tag: '@unit' }, () => {
  parametrize('test_rounds_tax', [
    param({ subtotal: 10, expected: ${expected} }, 'ten'),
  ], {
    annotation: doc('Tax is rounded to cents.'),
  }, ({ subtotal, expected }) => async () => {
    await test.step('1. Expect the rounded tax', async () => {
      expect(calculateTax(subtotal)).toBe(expected);
    });
  });
});
`;
const block = (text: string): string => `\`\`\`ts\n${text}\`\`\``;
const triage = (category: string, fix = ''): string => `CATEGORY: ${category}\nROOT_CAUSE: because\nCHANGE: something\n${fix}`;

const GREEN: TestRun = { passed: 1, failures: [] };
const RED: TestRun = { passed: 0, failures: [{ title: 'TestRounding › test_rounds_tax[ten]', error: 'expected 1, received 0.8' }] };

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
  for (const item of ['src', 'tests', 'skills', 'tsconfig.json', 'playwright.config.ts']) {
    fs.cpSync(path.join(REPO, item), path.join(root, item), { recursive: true });
  }
  fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(root, 'node_modules'));
  lines = [];
});
afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

function run(script: { planner?: string[]; executor?: string[]; debugger?: string[] }, runs: TestRun[] | RunTests) {
  const queue = Array.isArray(runs) ? [...runs] : [];
  const models = {
    planner: scripted(...(script.planner ?? [JSON.stringify(PLAN)])),
    executor: scripted(...(script.executor ?? [])),
    debugger: scripted(...(script.debugger ?? [])),
  };
  const runTests: RunTests = Array.isArray(runs) ? async () => queue.shift() ?? RED : runs;
  const log = new RunLog(root, 'round tax', (line) => lines.push(line));
  return { models, log, outcome: orchestrate({ root, goal: 'round tax', models, log, runTests }) };
}

const target = (): string => path.join(root, FILE);

describe('orchestrate', () => {
  it('plans, writes, runs with real Playwright, and keeps the passing test', async () => {
    const { outcome, log } = run({ executor: [block(code(0.8))] }, runPlaywright);
    expect(await outcome).toMatchObject({ status: 'passed', passed: 1, debugAttempts: 0, tokens: { input: 20, output: 10 } });
    expect(fs.readFileSync(target(), 'utf8')).toBe(code(0.8));
    expect(fs.readdirSync(log.dir)).toEqual(expect.arrayContaining(['plan-1.json', 'version-1.ts', 'report-1.json', 'summary.json', 'progress.log']));
  });

  it('debugs a real failing test until it passes', async () => {
    const { outcome, models } = run({ executor: [block(code(1))], debugger: [triage('TEST_DEFECT', block(code(0.8)))] }, runPlaywright);
    expect(await outcome).toMatchObject({ status: 'passed', debugAttempts: 1 });
    expect(fs.readFileSync(target(), 'utf8')).toBe(code(0.8));
    // The debugger saw Playwright's own error, not a summary.
    expect(JSON.stringify(models.debugger.doGenerateCalls[0].prompt)).toContain('Received: 0.8');
  });

  it('sends the exact check problems back to the executor', async () => {
    const wrong = code(0.8).replace('calculateTax(subtotal)', 'calculateVat(subtotal)');
    const { outcome, models } = run({ executor: [block(wrong), block(code(0.8))] }, [GREEN]);
    expect(await outcome).toMatchObject({ status: 'passed' });
    expect(JSON.stringify(models.executor.doGenerateCalls[1].prompt)).toContain("Cannot find name 'calculateVat'");
  });

  it('never runs or saves code that keeps failing the checks', async () => {
    const answers = Array.from({ length: LIMITS.writeAttempts }, () => 'I would write a test here.');
    const { outcome } = run({ executor: answers }, async () => {
      throw new Error('must not run');
    });
    expect(await outcome).toMatchObject({ status: 'rejected' });
    expect(fs.existsSync(target())).toBe(false);
  });

  it('stops at the debug limit and removes the failing test', async () => {
    const fixes = Array.from({ length: LIMITS.debugAttempts }, () => triage('TEST_DEFECT', block(code(1))));
    const { outcome } = run({ executor: [block(code(1))], debugger: fixes }, []);
    expect(await outcome).toMatchObject({ status: 'failed', debugAttempts: LIMITS.debugAttempts });
    expect(fs.existsSync(target())).toBe(false);
  });

  it('does not run a fix that weakens the test', async () => {
    const weakened = code(1).replace('toBe(expected)', 'toBeDefined()').replace('({ subtotal, expected })', '({ subtotal })');
    const { outcome, models } = run(
      { executor: [block(code(1))], debugger: [triage('TEST_DEFECT', block(weakened)), triage('TEST_DEFECT', block(code(0.8)))] },
      [RED, GREEN],
    );
    expect(await outcome).toMatchObject({ status: 'passed', debugAttempts: 2 });
    expect(JSON.stringify(models.debugger.doGenerateCalls[1].prompt)).toContain('loosened to a partial one');
  });

  it.each([['APP_BUG', 'app_bug'], ['ENVIRONMENT', 'environment']])('reports %s without changing the test', async (category, status) => {
    const { outcome } = run({ executor: [block(code(1))], debugger: [triage(category)] }, [RED]);
    expect(await outcome).toMatchObject({ status, failures: RED.failures });
    expect(fs.existsSync(target())).toBe(false);
  });

  it('recognises a network failure without asking a model', async () => {
    const offline = { passed: 0, failures: [{ title: 't', error: 'net::ERR_INTERNET_DISCONNECTED' }] };
    expect(await run({ executor: [block(code(0.8))] }, [offline]).outcome).toMatchObject({ status: 'environment', debugAttempts: 0 });
  });

  it('stops before writing when the page objects lack something', async () => {
    const plan = { ...PLAN, missingApi: ['InventoryPage.openMenu'] };
    expect(await run({ planner: [JSON.stringify(plan)] }, []).outcome).toMatchObject({
      status: 'blocked',
      message: expect.stringContaining('InventoryPage.openMenu'),
    });
  });

  it('retries when the plan is not readable, and gives up cleanly at the limit', async () => {
    const cutOff = JSON.stringify(PLAN).slice(0, 80);
    const retried = run({ planner: [cutOff, JSON.stringify(PLAN)], executor: [block(code(0.8))] }, [GREEN]);
    expect(await retried.outcome).toMatchObject({ status: 'passed' });
    expect(JSON.stringify(retried.models.planner.doGenerateCalls[1].prompt)).toContain('not valid JSON');

    const gaveUp = run({ planner: [cutOff, ''] }, []);
    expect(await gaveUp.outcome).toMatchObject({ status: 'invalid_plan' });
    expect(fs.readFileSync(path.join(gaveUp.log.dir, 'plan-1-unreadable.txt'), 'utf8')).toBe(cutOff);
  });

  it('refuses a plan that points outside tests/', async () => {
    const bad = JSON.stringify({ ...PLAN, file: 'tests/unit/../../src/pages/login_page.ts' });
    expect(await run({ planner: [bad, bad] }, []).outcome).toMatchObject({ status: 'invalid_plan' });
  });

  it('puts an existing file back when the run crashes', async () => {
    fs.writeFileSync(target(), code(0.8));
    const { outcome } = run({ executor: [block(`${code(0.8)}// changed\n`)] }, async () => {
      expect(fs.readFileSync(target(), 'utf8')).toContain('// changed');
      throw new Error('crash');
    });
    await expect(outcome).rejects.toThrow('crash');
    expect(fs.readFileSync(target(), 'utf8')).toBe(code(0.8));
  });
});
