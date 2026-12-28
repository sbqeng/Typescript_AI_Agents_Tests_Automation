import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { LanguageModelUsage } from 'ai';
import { LIMITS } from '../../config';
import { checkConventions, checkNotWeakened, checkOnlyChanges, checkTypes, expectationChanges, outlineTests, type Tier } from '../../tools/checks';
import { lineDiff } from '../../tools/diff';
import { listTestFiles } from '../../tools/source_index';
import { environmentMessage, isEnvironmentFailure, runPlaywright, type TestFailure, type TestRun } from '../../tools/test_runner';
import { runDebugger } from '../debugger';
import { runFixExecutor } from '../executor';
import type { OrchestratorInput } from './write_flow';
import { runFixPlanner } from '../planner';
import { makeJudge } from './decide';

export type DebugStatus =
  | 'healthy' // every run passed: nothing to fix
  | 'proposed' // a fix passed every run; it is shown, not saved
  | 'fixed' // the same, and saved because of --fix
  | 'diagnosed' // the cause is outside the test file, so there is no fix to try
  | 'not_fixed' // no fix passed every run
  | 'app_bug'
  | 'environment';

export interface DebugOutcome {
  status: DebugStatus;
  message: string;
  file: string;
  /** Per case, in the first runs of the unchanged test. */
  cases: CaseResult[];
  /** The proposed change, when there is one. */
  diff?: string;
  /** Expected values or case data the fix changes: a person must confirm these. */
  expectationChanges: string[];
  tokens: { input: number; output: number };
}

export interface CaseResult {
  title: string;
  failed: number;
  runs: number;
}

export interface DebugInput extends Omit<OrchestratorInput, 'goal'> {
  /** `test_name`, or `test_name[case_id]` for one case. */
  test: string;
  runs: number;
  /** Save a fix that passes every run. Otherwise it is only shown. */
  save: boolean;
}

export interface TestTarget {
  file: string;
  describe: string;
  name: string;
  caseId?: string;
}

/** Find an existing test by name. Throws when there is none, or more than one. */
export function findTest(root: string, test: string): TestTarget {
  const match = test.trim().match(/^(test_[a-z0-9_]+)(?:\[(.+)\])?$/);
  if (!match) throw new Error(`"${test}" is not a test name. Use e.g. test_login or test_login[case_id].`);
  const [, name, caseId] = match;
  const found = listTestFiles(root).flatMap((file) =>
    outlineTests(fs.readFileSync(path.join(root, file), 'utf8'))
      .tests.filter((t) => t.name === name)
      .map((t) => ({ file, describe: t.describe, name, caseId })),
  );
  if (found.length === 0) throw new Error(`There is no test called ${name} in tests/.`);
  if (found.length > 1) throw new Error(`${name} exists in more than one place: ${found.map((f) => f.file).join(', ')}`);
  return found[0];
}

const escapeRegex = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Failures per case. A case that failed in some runs but not all is flaky. */
function failingCases(run: TestRun, runs: number): CaseResult[] {
  const counts = new Map<string, number>();
  for (const f of run.failures) counts.set(f.title, (counts.get(f.title) ?? 0) + 1);
  return [...counts].map(([title, failed]) => ({ title, failed, runs }));
}

const describeCases = (cases: CaseResult[]): string =>
  cases.map((c) => `${c.title}: failed ${c.failed} of ${c.runs} runs (${c.failed < c.runs ? 'FLAKY' : 'always fails'})`).join('\n');

/** The same error from many runs is one piece of evidence. */
const distinct = (failures: TestFailure[]): TestFailure[] => [
  ...new Map(failures.map((f) => [`${f.title}\n${f.error}`, f])).values(),
];

/**
 * Orchestrator for `npm run debug`: run the test N times → debugger → planner → checks → run
 * N times. The executor writes the change only when the debugger's file can't be used as it is. Its role and rules are at the top of decide.ts.
 *
 * Candidate fixes run in a temporary file next to the test, so the real file is only written at
 * the end, with `save`.
 */
export async function debugTest({ root, test, runs, save, models, log, runTests = runPlaywright }: DebugInput): Promise<DebugOutcome> {
  const target = findTest(root, test);
  const { file, name } = target;
  const tier = file.split('/')[1] as Tier;
  const original = fs.readFileSync(path.join(root, file), 'utf8');
  const temporary = path.posix.join(path.posix.dirname(file), `test_debug_${randomBytes(4).toString('hex')}.ts`);
  const grep = `${escapeRegex(name)}\\[${target.caseId ? escapeRegex(`${target.caseId}]`) : ''}`;

  const tokens = { input: 0, output: 0 };
  const count = (usage: LanguageModelUsage | undefined): void => {
    tokens.input += usage?.inputTokens ?? 0;
    tokens.output += usage?.outputTokens ?? 0;
  };
  let cases: CaseResult[] = [];
  const finish = (status: DebugStatus, message: string, extra: Partial<DebugOutcome> = {}): DebugOutcome => {
    const outcome: DebugOutcome = { status, message, file, cases, expectationChanges: [], tokens, ...extra };
    log.save('summary.json', { test, runs, ...outcome });
    log.step('orchestrator', `${status}: ${message}`);
    return outcome;
  };

  let runNumber = 0;
  const run = async (which: string): Promise<TestRun> => {
    runNumber += 1;
    log.step('playwright', `running ${test} ${runs} time(s) in a row`);
    const result = await runTests(root, which, log.path(`report-${runNumber}.json`), { grep, repeat: runs });
    log.step('playwright', `${result.passed} passed, ${result.failures.length} failed`);
    return result;
  };
  /** A failure that is not the test's own: the browser, the network, or a file that did not load. */
  const outsideProblem = (result: TestRun): string | undefined => {
    if (isEnvironmentFailure(result)) return environmentMessage(result);
    const other = result.failures.find((f) => !f.title.includes(name));
    return other && `${other.title}: ${other.error.split('\n')[0]}`;
  };

  // 1. Reproduce, with the test unchanged
  log.save('original.ts', original);
  const first = await run(file);
  if (first.failures.length === 0) return finish('healthy', `${test} passed every run (${first.passed} of ${first.passed})`);
  const problem = outsideProblem(first);
  if (problem) return finish('environment', problem);
  cases = failingCases(first, runs);
  for (const line of describeCases(cases).split('\n')) log.step('orchestrator', line);

  const judge = makeJudge({ root, model: models.verifier, log, count });
  const facts = [
    `The test under investigation is ${target.describe} › ${name}.`,
    `It ran ${runs} times in a row, unchanged:\n${describeCases(cases)}`,
  ];
  const evidence = { file, code: original, failures: distinct(first.failures), context: facts.join('\n\n') };

  const removeTemporary = (): void => fs.rmSync(path.join(root, temporary), { force: true });
  process.once('exit', removeTemporary);
  try {
    let problems: string[] = [];
    for (let round = 1; round <= LIMITS.debugAttempts; round += 1) {
      // 2. Debugger: the cause and a proposed fix
      log.step('debugger', `diagnosing (round ${round}/${LIMITS.debugAttempts})`);
      const diagnosis = await runDebugger({
        root,
        model: models.debugger,
        file,
        code: original,
        failures: evidence.failures,
        problems,
        context: [
          ...facts,
          'Change nothing else in the file. Its rule is in its doc(...) text and name. A flaky case usually means a missing wait or an unstable value.',
          'If the cause is in src/ and not in this file, answer TEST_DEFECT, say so in ROOT_CAUSE and CHANGE, and give no code block.',
        ].join('\n\n'),
      });
      count(diagnosis.usage);
      log.save(`debugger-${round}.md`, diagnosis.answer);
      const { triage } = diagnosis;
      if (!triage) {
        problems = ['the answer has no valid CATEGORY line'];
        log.step('debugger', problems[0]);
        continue;
      }
      log.step('debugger', `${triage.category}: ${triage.rootCause}`);
      if (triage.category !== 'TEST_DEFECT' || !triage.code) {
        // Each of these ends the run without a fix, so the orchestrator checks it first.
        const decision = await judge.verdict(triage, evidence);
        if (!decision.accepted) {
          problems = [`your verdict was not accepted: ${decision.reason}`];
          continue;
        }
        const confirmed = `Confirmed: ${decision.reason}`;
        if (triage.category === 'APP_BUG') return finish('app_bug', `${triage.rootCause} ${confirmed}`);
        if (triage.category === 'ENVIRONMENT') return finish('environment', `${triage.rootCause} ${confirmed}`);
        return finish('diagnosed', `${triage.rootCause} Suggested change: ${triage.change} ${confirmed}`);
      }

      // 3. Planner: does the fix respect the test's rule? If so, what exactly should change?
      log.step('planner', 'reviewing the proposed fix');
      const review = await runFixPlanner({
        root, model: models.planner, file, test: name, code: original, triage, runs: describeCases(cases),
        diff: lineDiff(original, triage.code),
      });
      count(review.usage);
      log.save(`fix-plan-${round}.json`, review.plan ?? { unreadable: review.answer ?? '(no answer)' });
      if (!review.plan?.approved) {
        problems = [`the planner rejected the fix: ${review.plan?.reason ?? 'its answer was not readable'}`];
        log.step('planner', problems[0]);
        continue;
      }
      log.step('planner', `approved: ${review.plan.reason}`);

      // 4. The debugger's own file, when the planner approved it unchanged and it passes the checks.
      //    Otherwise the executor writes the change, until the checks pass.
      const check = (code: string): string[] => {
        const found = [
          ...(code.trim() === original.trim() ? ['the file is unchanged'] : []),
          ...checkConventions(code, tier),
          ...checkNotWeakened(original, code),
          ...checkOnlyChanges(original, code, name),
          ...checkTypes(root, file, code),
        ];
        log.step('checks', found.length ? `${found.length} problem(s), first: ${found[0]}` : 'rules, types and "only this test changed" OK');
        return found;
      };
      let fixed: string | undefined;
      let previous: { code: string; problems: string[] } | undefined;
      if (review.plan.asProposed) {
        const found = check(triage.code);
        if (found.length === 0) fixed = triage.code;
        else previous = { code: triage.code, problems: found };
      }
      for (let attempt = 1; attempt <= LIMITS.fixWriteAttempts && !fixed; attempt += 1) {
        log.step('executor', `writing the fix (attempt ${attempt}/${LIMITS.fixWriteAttempts})`);
        const written = await runFixExecutor({ root, model: models.executor, file, code: original, plan: review.plan, previous });
        count(written.usage);
        log.save(`executor-${round}-${attempt}.md`, written.answer);
        const { code } = written;
        const found = code ? check(code) : ['the answer has no complete ```ts code block'];
        if (found.length === 0) fixed = code;
        else previous = { code: code ?? '', problems: found };
      }
      if (!fixed) {
        problems = [`the fix did not pass the checks: ${previous?.problems.slice(0, 5).join('; ')}`];
        continue;
      }

      // 5. Prove it, with the same number of runs
      fs.writeFileSync(path.join(root, temporary), fixed);
      log.save(`version-${round}.ts`, fixed);
      const result = await run(temporary);
      const diff = lineDiff(original, fixed);
      if (result.failures.length > 0) {
        const outside = outsideProblem(result);
        if (outside) return finish('environment', outside);
        problems = [
          `this change was run and still failed:\n${diff}\n${describeCases(failingCases(result, runs))}\n${distinct(result.failures)[0].error.slice(0, 1500)}`,
        ];
        continue;
      }

      log.save('proposal.ts', fixed);
      log.save('proposal.diff', diff);
      const details = { diff, expectationChanges: expectationChanges(original, fixed) };
      const proof = `the fix passed every run (${result.passed} of ${result.passed})`;
      if (!save) return finish('proposed', `${proof}; ${file} was not changed`, details);
      if (fs.readFileSync(path.join(root, file), 'utf8') !== original) {
        return finish('proposed', `${proof}, but ${file} was edited in the meantime, so it was not saved`, details);
      }
      fs.writeFileSync(path.join(root, file), fixed);
      return finish('fixed', `${proof} and is saved in ${file}`, details);
    }
    return finish('not_fixed', `no fix or confirmed cause in ${LIMITS.debugAttempts} rounds; last problem: ${problems[0].split('\n')[0]}`);
  } finally {
    process.off('exit', removeTemporary);
    removeTemporary();
  }
}
