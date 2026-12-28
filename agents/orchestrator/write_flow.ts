import fs from 'node:fs';
import path from 'node:path';
import type { LanguageModel, LanguageModelUsage } from 'ai';
import { LIMITS, type Role } from '../../config';
import { checkConventions, checkMatchesPlan, checkNotWeakened, checkTypes, expectationChanges } from '../../tools/checks';
import { checkNotAllowed } from '../../tools/claims';
import { lineDiff } from '../../tools/diff';
import type { RunLog } from '../../tools/run_log';
import { alreadyInLibrary } from '../../tools/source_index';
import { environmentMessage, isEnvironmentFailure, runPlaywright, type RunTests, type TestFailure } from '../../tools/test_runner';
import { runDebugger } from '../debugger';
import { runExecutor } from '../executor';
import { runPlanner, validatePlan, type TestPlan } from '../planner';
import { makeJudge } from './decide';

export type Status =
  | 'passed' // the test passes and is in tests/
  | 'not_allowed' // no test may do what the goal asks, e.g. open another site
  | 'blocked' // the page objects lack something the goal needs
  | 'invalid_plan' // the planner never produced a usable plan
  | 'rejected' // the executor never produced a file that passes the checks
  | 'failed' // still failing after the debug attempts
  | 'app_bug' // the test looks right and the application looks wrong
  | 'environment'; // network or browser problem

export interface Outcome {
  status: Status;
  message: string;
  file?: string;
  passed: number;
  failures: TestFailure[];
  debugAttempts: number;
  /** Expected values or case data of existing tests that changed: a person must confirm these. */
  expectationChanges: string[];
  tokens: { input: number; output: number };
}

export interface OrchestratorInput {
  root: string;
  goal: string;
  models: Record<Role, LanguageModel>;
  log: RunLog;
  runTests?: RunTests;
}

/** Whether a test title such as 'TestX › test_y[id]' is a case that the plan adds or changes. */
const isPlanned = (plan: TestPlan, title: string): boolean =>
  plan.tests.some((t) => t.cases.some((c) => title.endsWith(` › ${t.name}[${c.id}]`)));

/**
 * Orchestrator for `npm run agent`: planner → executor → checks → run → (debugger → checks → run)*.
 * Its role and rules are at the top of decide.ts.
 *
 * Only a passing test stays in tests/. In every other outcome, including a crash or Ctrl+C, the
 * target file is put back as it was and the attempts stay in the run folder.
 */
export async function orchestrate({ root, goal, models, log, runTests = runPlaywright }: OrchestratorInput): Promise<Outcome> {
  const tokens = { input: 0, output: 0 };
  const count = (usage: LanguageModelUsage | undefined): void => {
    tokens.input += usage?.inputTokens ?? 0;
    tokens.output += usage?.outputTokens ?? 0;
  };
  let debugAttempts = 0;
  const finish = (status: Status, message: string, extra: Partial<Outcome> = {}): Outcome => {
    const outcome: Outcome = { status, message, passed: 0, failures: [], debugAttempts, expectationChanges: [], tokens, ...extra };
    log.save('summary.json', { goal, ...outcome });
    log.step('orchestrator', `${status}: ${message}`);
    return outcome;
  };

  // 1. Plan
  let plan: TestPlan | undefined;
  let planProblems: string[] = [];
  for (let attempt = 1; attempt <= LIMITS.planAttempts && !plan; attempt += 1) {
    log.step('planner', `writing the test plan (attempt ${attempt}/${LIMITS.planAttempts})`);
    const result = await runPlanner({ root, model: models.planner, goal, problems: planProblems });
    count(result.usage);
    if (result.plan) log.save(`plan-${attempt}.json`, result.plan);
    else log.save(`plan-${attempt}-unreadable.txt`, result.answer ?? '(no answer)');
    const notAllowed = result.plan?.notAllowed.trim();
    if (notAllowed) {
      planProblems = checkNotAllowed(goal);
      if (planProblems.length === 0) return finish('not_allowed', notAllowed);
      log.step('planner', `plan rejected: ${planProblems[0]}`);
      continue;
    }
    planProblems = result.plan
      ? [
          ...validatePlan(result.plan),
          ...alreadyInLibrary(root, result.plan.missingApi).map(
            (entry) => `missingApi lists ${entry}, which already exists in src/: use it, and list only what is really missing`,
          ),
        ]
      : ['the answer was not valid JSON matching the plan schema'];
    if (planProblems.length === 0) plan = result.plan;
    else log.step('planner', `plan rejected: ${planProblems.join('; ')}`);
  }
  if (!plan) return finish('invalid_plan', planProblems.join('; '));
  if (plan.missingApi.length > 0) {
    return finish('blocked', `add these to src/pages first: ${plan.missingApi.join(', ')}`);
  }
  const cases = plan.tests.reduce((sum, t) => sum + t.cases.length, 0);
  log.step('planner', `${plan.file} › ${plan.describe}: ${plan.tests.length} test(s), ${cases} case(s)`);

  const target = path.join(root, plan.file);
  const existing = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : undefined;
  if (existing !== undefined) log.save('original.ts', existing);

  const { tier, file } = plan;
  const checkedPlan = plan;
  const check = (code: string, before: string | undefined): string[] => [
    ...checkConventions(code, tier),
    ...checkMatchesPlan(code, checkedPlan),
    ...(before === undefined ? [] : checkNotWeakened(before, code)),
    ...checkTypes(root, file, code),
  ];

  // 2. Write, until the checks pass
  let code: string | undefined;
  let previous: { code: string; problems: string[] } | undefined;
  for (let attempt = 1; attempt <= LIMITS.writeAttempts && !code; attempt += 1) {
    log.step('executor', `writing ${file} (attempt ${attempt}/${LIMITS.writeAttempts})`);
    const result = await runExecutor({ root, model: models.executor, plan, existing, previous });
    count(result.usage);
    log.save(`executor-${attempt}.md`, result.answer);
    const problems = result.code ? check(result.code, existing) : ['the answer has no complete ```ts code block'];
    if (problems.length === 0) {
      code = result.code;
      log.step('checks', 'conventions, plan and types OK');
    } else {
      previous = { code: result.code ?? '', problems };
      log.save(`executor-${attempt}-problems.txt`, problems.join('\n'));
      log.step('checks', `${problems.length} problem(s), first: ${problems[0]}`);
    }
  }
  if (!code) return finish('rejected', `no version passed the checks: ${previous?.problems.slice(0, 3).join('; ')}`);

  // 3. When extending a file, learn which of its tests fail already: they are not this run's business.
  let failedBefore = new Set<string>();
  if (existing !== undefined) {
    log.step('playwright', `running ${file} as it is, to know which tests fail already`);
    const before = await runTests(root, file, log.path('report-before.json'));
    if (isEnvironmentFailure(before)) return finish('environment', environmentMessage(before), { file, failures: before.failures });
    failedBefore = new Set(before.failures.map((f) => f.title).filter((title) => title.endsWith(']') && !isPlanned(plan, title)));
    if (failedBefore.size > 0) log.step('playwright', `${failedBefore.size} test(s) fail already and are left as they are`);
  }

  // 4. Run, and debug until green or out of attempts
  const judge = makeJudge({ root, model: models.verifier, log, count });
  const planContext = `The plan:\n${JSON.stringify(plan, null, 2)}`;
  let keep = false;
  let stillFailing: string[] = [];
  const restore = (): void => {
    if (keep) return;
    if (existing === undefined) fs.rmSync(target, { force: true });
    else fs.writeFileSync(target, existing);
  };
  process.once('exit', restore);
  try {
    let runNumber = 0;
    const run = async (candidate: string) => {
      runNumber += 1;
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, candidate);
      log.save(`version-${runNumber}.ts`, candidate);
      log.step('playwright', `running ${file}`);
      const result = await runTests(root, file, log.path(`report-${runNumber}.json`));
      stillFailing = result.failures.filter((f) => failedBefore.has(f.title)).map((f) => f.title);
      const failures = result.failures.filter((f) => !failedBefore.has(f.title));
      const known = stillFailing.length > 0 ? `, ${stillFailing.length} failed before too` : '';
      log.step('playwright', `${result.passed} passed, ${failures.length} failed${known}`);
      return { passed: result.passed, failures };
    };

    const firstVersion = code;
    let result = await run(code);
    let problems: string[] = [];
    while (result.failures.length > 0) {
      const detail = { file, passed: result.passed, failures: result.failures };
      if (isEnvironmentFailure(result)) {
        return finish('environment', environmentMessage(result), detail);
      }
      if (debugAttempts >= LIMITS.debugAttempts) {
        const last = problems.length ? `; last problem: ${problems[0]}` : '';
        return finish('failed', `still failing after ${debugAttempts} debug attempts${last}`, detail);
      }
      debugAttempts += 1;
      log.step('debugger', `diagnosing (attempt ${debugAttempts}/${LIMITS.debugAttempts})`);
      const { triage, answer, usage } = await runDebugger({
        root, model: models.debugger, file, context: planContext, code, failures: result.failures, problems,
      });
      count(usage);
      log.save(`debugger-${debugAttempts}.md`, answer);
      if (!triage) {
        problems = ['the answer has no valid CATEGORY line'];
        log.step('debugger', problems[0]);
        continue;
      }
      log.step('debugger', `${triage.category}: ${triage.rootCause}`);
      const evidence = { file, code, failures: result.failures, context: planContext };
      if (triage.category !== 'TEST_DEFECT') {
        const decision = await judge.verdict(triage, evidence);
        if (!decision.accepted) {
          problems = [`your ${triage.category} verdict was not accepted: ${decision.reason}`];
          continue;
        }
        const status = triage.category === 'APP_BUG' ? 'app_bug' : 'environment';
        return finish(status, `${triage.rootCause} Confirmed: ${decision.reason}`, detail);
      }

      problems = triage.code ? check(triage.code, code) : ['the answer has no complete ```ts code block'];
      if (problems.length > 0 || !triage.code) {
        log.step('checks', `fix rejected: ${problems[0]}`);
        continue;
      }
      const changes = expectationChanges(code, triage.code);
      if (changes.length > 0) {
        const decision = await judge.fix(triage, changes, lineDiff(code, triage.code), evidence);
        if (!decision.accepted) {
          problems = [`your fix changes expected values, and that was not accepted: ${decision.reason}`];
          continue;
        }
      }
      code = triage.code;
      result = await run(code);
    }

    keep = true;
    const note = stillFailing.length > 0 ? `. These tests failed before this run and still do: ${stillFailing.join(', ')}` : '';
    const what = stillFailing.length > 0 ? `the planned tests in ${file} pass and are` : `${file} passes and is`;
    return finish('passed', `${what} ready for your review${note}`, {
      file,
      passed: result.passed,
      expectationChanges: expectationChanges(existing ?? firstVersion, code),
    });
  } finally {
    process.off('exit', restore);
    restore();
  }
}
