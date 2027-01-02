import type { LanguageModel, LanguageModelUsage } from 'ai';
import { LIMITS, type Role } from '../../config';
import { checkConventions, checkMatchesPlan, checkNotWeakened, checkTypes, expectationChanges, outlineTests, titlesOf } from '../../tools/checks';
import { checkNotAllowed } from '../../tools/claims';
import type { RunLog } from '../../tools/run_log';
import { alreadyInLibrary } from '../../tools/source_index';
import { filesDiff, readTestFiles, removeTestFiles, writeTestFiles, type TestFiles } from '../../tools/test_files';
import { environmentMessage, isEnvironmentFailure, runPlaywright, type RunTests, type TestFailure } from '../../tools/test_runner';
import { runDebugger } from '../debugger';
import { runExecutor, type Attempt } from '../executor';
import { runPlanner, validatePlan, type TestPlan } from '../planner';
import { makeJudge } from './decide';

export type Status =
  | 'passed' // the test passes and is in tests/
  | 'diagnosed' // the cause is outside the test file: the change is shown, not made
  | 'needs_input' // the goal leaves open which result is right: the agents ask the person
  | 'undecided' // the verifier did not confirm the same cause twice: nothing was changed
  | 'already_covered' // an existing test already covers the goal: nothing was written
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
  /** Expected values or other data of existing tests that changed: a person must confirm these. */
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

/** The planner said an existing test covers the goal: the named title must really be in that file. */
function coveredProblems(root: string, plan: TestPlan): string[] {
  if (plan.tests.length > 0 || !plan.alreadyCovered) return [];
  const existing = readTestFiles(root, plan.file);
  if (!existing) return [`alreadyCovered names ${plan.file}, which does not exist`];
  const titles = new Set(outlineTests(existing).flatMap(titlesOf));
  return titles.has(plan.alreadyCovered) ? [] : [`alreadyCovered "${plan.alreadyCovered}" is not a test or case title in ${plan.file}: copy the title exactly`];
}

/** Whether the executor changed nothing: the same code and values as the files before. */
const unchanged = (files: TestFiles, before: TestFiles): boolean => files.code === before.code && files.params === before.params;

const NO_FILES = 'the answer has no complete ```ts or ```yaml code block';

/** Whether a title such as 'invalid login: empty password' is a case that the plan adds or changes. */
const isPlanned = (plan: TestPlan, title: string): boolean =>
  plan.tests.some((t) => [t.name, ...titlesOf({ name: t.name, cases: t.cases.map((c) => c.id) })].includes(title));

/**
 * Orchestrator for `npm run agent`: planner → executor → checks → run → (debugger → checks → run)*.
 * Its role and rules are at the top of decide.ts.
 *
 * Only a passing test stays in tests/. In every other outcome, including a crash or Ctrl+C, the
 * two target files are put back as they were and the attempts stay in the run folder.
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
          ...coveredProblems(root, result.plan),
        ]
      : ['the answer was not valid JSON matching the plan schema'];
    if (planProblems.length === 0) plan = result.plan;
    else log.step('planner', `plan rejected: ${planProblems.join('; ')}`);
  }
  if (!plan) return finish('invalid_plan', planProblems.join('; '));
  const judge = makeJudge({ root, model: models.verifier, log, count });
  if (plan.tests.length === 0 && plan.alreadyCovered && plan.missingApi.length === 0) {
    const existing = readTestFiles(root, plan.file);
    const decision = await judge.covers(plan.alreadyCovered, goal, { file: plan.file, files: existing!, failures: [], context: '' });
    if (!decision.accepted) {
      return finish('invalid_plan', `the planner's claim that "${plan.alreadyCovered}" covers the goal was not confirmed: ${decision.reason}`, { file: plan.file });
    }
    return finish('already_covered', `${plan.alreadyCovered} already covers this goal in ${plan.file}. Nothing was written. Confirmed: ${decision.reason}`, { file: plan.file });
  }
  if (plan.missingApi.length > 0) {
    return finish('blocked', `add these to src/pages first: ${plan.missingApi.join(', ')}`);
  }
  if (plan.openQuestion && plan.tests.length === 0) {
    const existingFile = readTestFiles(root, plan.file) ?? { code: '', params: '' };
    const decision = await judge.unclear(plan.openQuestion, goal, { file: plan.file, files: existingFile, failures: [], context: '' });
    if (!decision.accepted) return finish('invalid_plan', `the planner's question was not confirmed: ${decision.reason}`, { file: plan.file });
    return finish('needs_input', `${plan.openQuestion} Nothing was written. Confirmed: ${decision.reason}`, { file: plan.file });
  }
  const cases = plan.tests.reduce((sum, t) => sum + t.cases.length, 0);
  log.step('planner', `${plan.file}: ${plan.tests.length} test(s), ${cases} case(s)`);

  const { file } = plan;
  const existing = readTestFiles(root, file);
  const save = (name: string, files: TestFiles): void => {
    log.save(`${name}.ts`, files.code);
    log.save(`${name}.yaml`, files.params);
  };
  if (existing) save('original', existing);

  const checkedPlan = plan;
  const check = (candidate: TestFiles, before: TestFiles | undefined): string[] => [
    ...checkConventions(candidate, file),
    ...checkMatchesPlan(candidate, checkedPlan),
    ...(before ? checkNotWeakened(before, candidate) : []),
    ...checkTypes(root, file, candidate.code),
  ];

  // 2. When extending a file, learn which of its tests fail already: they are not this run's business.
  let failedBefore = new Set<string>();
  if (existing) {
    log.step('playwright', `running ${file} as it is, to know which tests fail already`);
    const before = await runTests(root, file, log.path('report-before.json'));
    if (isEnvironmentFailure(before)) return finish('environment', environmentMessage(before), { file, failures: before.failures });
    const titles = new Set(outlineTests(existing).flatMap(titlesOf));
    failedBefore = new Set(before.failures.map((f) => f.title).filter((title) => titles.has(title) && !isPlanned(checkedPlan, title)));
    if (failedBefore.size > 0) log.step('playwright', `${failedBefore.size} test(s) fail already and are left as they are`);
  }

  // 3. Write, until the checks pass
  let files: TestFiles | undefined;
  let previous: Attempt | undefined;
  for (let attempt = 1; attempt <= LIMITS.writeAttempts && !files; attempt += 1) {
    log.step('executor', `writing ${file} (attempt ${attempt}/${LIMITS.writeAttempts})`);
    const result = await runExecutor({ root, model: models.executor, plan, existing, previous });
    count(result.usage);
    log.save(`executor-${attempt}.md`, result.answer);
    const problems = !result.files
      ? [NO_FILES]
      : existing && unchanged(result.files, existing)
        ? ['the files are unchanged: add the planned cases, or answer with alreadyCovered when a test already has them']
        : check(result.files, existing);
    if (problems.length === 0) {
      files = result.files;
      log.step('checks', 'conventions, plan and types OK');
    } else {
      previous = { files: result.files, problems };
      log.save(`executor-${attempt}-problems.txt`, problems.join('\n'));
      log.step('checks', `${problems.length} problem(s), first: ${problems[0]}`);
    }
  }
  if (!files) return finish('rejected', `no version passed the checks: ${previous?.problems.slice(0, 3).join('; ')}`);

  // 4. Run, and debug until green or out of attempts
  const planContext = `The plan:\n${JSON.stringify(plan, null, 2)}`;
  const tried: string[] = [];
  let refused: { key: string; reason: string } | undefined;
  let keep = false;
  let stillFailing: string[] = [];
  const flaky = new Set<string>();
  // The tests the file had before and the plan doesn't touch.
  const untouched = new Set(
    (existing ? outlineTests(existing).flatMap(titlesOf) : []).filter((title) => !isPlanned(checkedPlan, title)),
  );
  const restore = (): void => {
    if (keep) return;
    if (existing) writeTestFiles(root, file, existing);
    else removeTestFiles(root, file);
  };
  process.once('exit', restore);
  try {
    let runNumber = 0;
    // A test the plan doesn't touch that passes on a rerun fails only sometimes: no model call for it.
    // A planned test that passes on a rerun comes and goes: the run stops and says so, without a debugger call.
    const dropFlaky = async (failures: TestFailure[]): Promise<{ failures: TestFailure[]; comesAndGoes: string[] }> => {
      const suspects = new Set(failures.map((f) => f.title).filter((title) => untouched.has(title) || isPlanned(checkedPlan, title)));
      const passedNow = new Set<string>();
      for (let rerun = 1; rerun <= LIMITS.flakyReruns && suspects.size > 0; rerun += 1) {
        log.step('playwright', `running ${file} again, without a model: ${[...suspects].join(', ')}`);
        const again = await runTests(root, file, log.path(`report-${runNumber}-rerun-${rerun}.json`));
        if (isEnvironmentFailure(again)) break;
        const failed = new Set(again.failures.map((f) => f.title));
        for (const title of suspects) {
          if (failed.has(title)) continue;
          suspects.delete(title);
          passedNow.add(title);
          log.step('playwright', `"${title}" passed this time: it fails only sometimes`);
        }
      }
      // Only this run's reruns excuse a failure: a later fix can break a test that failed only sometimes before.
      for (const title of suspects) flaky.delete(title);
      const comesAndGoes = [...passedNow].filter((title) => isPlanned(checkedPlan, title));
      for (const title of passedNow) if (!comesAndGoes.includes(title)) flaky.add(title);
      return { failures: failures.filter((f) => !passedNow.has(f.title) || comesAndGoes.includes(f.title)), comesAndGoes };
    };

    const run = async (candidate: TestFiles) => {
      runNumber += 1;
      writeTestFiles(root, file, candidate);
      save(`version-${runNumber}`, candidate);
      log.step('playwright', `running ${file}`);
      const result = await runTests(root, file, log.path(`report-${runNumber}.json`));
      stillFailing = result.failures.filter((f) => failedBefore.has(f.title)).map((f) => f.title);
      let failures = result.failures.filter((f) => !failedBefore.has(f.title));
      let comesAndGoes: string[] = [];
      if (!isEnvironmentFailure(result)) ({ failures, comesAndGoes } = await dropFlaky(failures));
      const known = stillFailing.length > 0 ? `, ${stillFailing.length} failed before too` : '';
      log.step('playwright', `${result.passed} passed, ${failures.length} failed${known}`);
      return { passed: result.passed, failures, comesAndGoes };
    };

    const firstVersion = files;
    let result = await run(files);
    let problems: string[] = [];
    while (result.failures.length > 0) {
      const detail = { file, passed: result.passed, failures: result.failures };
      if (isEnvironmentFailure(result)) {
        return finish('environment', environmentMessage(result), detail);
      }
      if (result.comesAndGoes.length > 0) {
        return finish('failed', `${result.comesAndGoes.join(', ')} passes on one rerun and fails on another: a test that comes and goes is not kept. Nothing was fixed. The files are in ${log.dir}.`, detail);
      }
      if (debugAttempts >= LIMITS.debugAttempts) {
        const last = problems.length ? `; last problem: ${problems[0]}` : '';
        return finish('failed', `still failing after ${debugAttempts} debug attempts${last}`, detail);
      }
      debugAttempts += 1;
      log.step('debugger', `diagnosing (attempt ${debugAttempts}/${LIMITS.debugAttempts})`);
      const { triage, answer, usage } = await runDebugger({
        root, model: models.debugger, file, context: planContext, files, failures: result.failures, problems, tried,
      });
      count(usage);
      log.save(`debugger-${debugAttempts}.md`, answer);
      if (!triage) {
        problems = ['the answer has no valid CATEGORY line'];
        log.step('debugger', problems[0]);
        continue;
      }
      log.step('debugger', `${triage.category}: ${triage.rootCause}`);
      if (triage.fix) tried.push(triage.change);
      const evidence = { file, files, failures: result.failures, context: planContext };
      // Without a fix, only a cause the debugger places in src/ goes to the verifier; otherwise the debugger is asked again for a fix.
      if (triage.category !== 'TEST_DEFECT' || (!triage.fix && /src\//.test(`${triage.rootCause} ${triage.change}`))) {
        const key = `${triage.category}: ${triage.rootCause}`;
        if (refused?.key === key) {
          return finish('undecided', `${triage.rootCause} Not confirmed twice, so it stops here: ${refused.reason}`, detail);
        }
        const decision = await judge.verdict(triage, evidence);
        if (!decision.accepted) {
          refused = { key, reason: decision.reason };
          problems = [`your ${triage.category} verdict was not accepted: ${decision.reason}`];
          continue;
        }
        if (triage.category === 'APP_BUG') {
          // The test is right and the shop is wrong: the failing test stays in tests/, as the shop's rules require.
          // Kept only when every planned test fails again on a rerun: a test that passes sometimes is not kept.
          const again = await runTests(root, file, log.path('report-app-bug-rerun.json'));
          const failingAgain = new Set(again.failures.map((f) => f.title));
          const planned = result.failures.filter((f) => isPlanned(checkedPlan, f.title));
          // A rerun that never reached the shop proves nothing, so the test is not kept.
          const steady = !isEnvironmentFailure(again) && planned.length > 0 && planned.every((f) => failingAgain.has(f.title));
          keep = steady;
          const fate = steady
            ? 'The test stays in tests/ and fails until the shop is fixed.'
            : `The test is not kept: no planned test fails on every rerun. The files are in ${log.dir}.`;
          return finish('app_bug', `${triage.rootCause} Confirmed: ${decision.reason} ${fate}`, detail);
        }
        if (triage.category === 'ENVIRONMENT') return finish('environment', `${triage.rootCause} Confirmed: ${decision.reason}`, detail);
        return finish('diagnosed', `${triage.rootCause} Suggested change: ${triage.change} Confirmed: ${decision.reason}`, detail);
      }

      problems = triage.fix ? check(triage.fix, files) : [NO_FILES];
      if (problems.length > 0 || !triage.fix) {
        log.step('checks', `fix rejected: ${problems[0]}`);
        continue;
      }
      const changes = expectationChanges(files, triage.fix);
      if (changes.length > 0) {
        const decision = await judge.fix(triage, changes, filesDiff(file, files, triage.fix), evidence);
        if (!decision.accepted) {
          problems = [`your fix changes expected values, and that was not accepted: ${decision.reason}`];
          continue;
        }
      }
      files = triage.fix;
      result = await run(files);
    }

    keep = true;
    const note = stillFailing.length > 0 ? `. These tests failed before this run and still do: ${stillFailing.join(', ')}` : '';
    const sometimes = flaky.size > 0 ? `. These tests fail only sometimes, so look at them: ${[...flaky].join(', ')}` : '';
    const what = stillFailing.length > 0 || flaky.size > 0 ? `the planned tests in ${file} pass and are` : `${file} passes and is`;
    return finish('passed', `${what} ready for your review${note}${sometimes}`, {
      file,
      passed: result.passed,
      expectationChanges: expectationChanges(existing ?? firstVersion, files),
    });
  } finally {
    process.off('exit', restore);
    restore();
  }
}
