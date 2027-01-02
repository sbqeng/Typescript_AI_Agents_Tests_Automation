import { randomBytes } from 'node:crypto';
import path from 'node:path';
import type { LanguageModelUsage } from 'ai';
import { LIMITS } from '../../config';
import { checkConventions, checkNotWeakened, checkOnlyChanges, checkTypes, expectationChanges, outlineTests } from '../../tools/checks';
import { listTestFiles } from '../../tools/source_index';
import { filesDiff, movedTo, paramsPath, readTestFiles, removeTestFiles, writeTestFiles, type TestFiles } from '../../tools/test_files';
import { environmentMessage, isEnvironmentFailure, runPlaywright, type TestFailure, type TestRun } from '../../tools/test_runner';
import { runDebugger } from '../debugger';
import { runFixExecutor, type Attempt } from '../executor';
import type { OrchestratorInput } from './write_flow';
import { runFixPlanner } from '../planner';
import { makeJudge } from './decide';

export type DebugStatus =
  | 'healthy' // every run passed: nothing to fix
  | 'proposed' // a fix passed every run; it is shown, not saved
  | 'fixed' // the same, and saved because of --fix
  | 'diagnosed' // the cause is outside the test file, so there is no fix to try
  | 'not_fixed' // no fix passed every run
  | 'undecided' // the verifier did not confirm the same cause twice: nothing was changed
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
  /** The name of a test, e.g. 'invalid login', or 'invalid login: empty password' for one case. */
  test: string;
  runs: number;
  /** Save a fix that passes every run. Otherwise it is only shown. */
  save: boolean;
}

export interface TestTarget {
  file: string;
  name: string;
  caseId?: string;
}

/** Every test in tests/, with its file. */
export const allTests = (root: string): { file: string; name: string; cases?: string[] }[] =>
  listTestFiles(root).flatMap((file) => outlineTests(readTestFiles(root, file)!).map((t) => ({ file, ...t })));

/** Find an existing test by its name, or 'name: case'. Throws when there is none, or more than one. */
export function findTest(root: string, test: string): TestTarget {
  const [name, caseId] = test.trim().split(/:\s+(.*)/, 2);
  const found = allTests(root).filter((t) => t.name === name);
  if (found.length === 0) throw new Error(`There is no test called "${name}" in tests/. Use its name, or "name: case" for one case.`);
  if (found.length > 1) throw new Error(`"${name}" exists in more than one place: ${found.map((f) => f.file).join(', ')}`);
  const [{ file, cases }] = found;
  if (caseId && !cases?.includes(caseId)) throw new Error(`"${name}" has no case "${caseId}". ${cases ? `It has: ${cases.join(', ')}` : 'It has one case.'}`);
  return { file, name, caseId };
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
 * Candidate fixes run in temporary files next to the test's own, so the real ones are only written at
 * the end, with `save`.
 */
export async function debugTest({ root, test, runs, save, models, log, runTests = runPlaywright }: DebugInput): Promise<DebugOutcome> {
  const target = findTest(root, test);
  const { file, name } = target;
  const original = readTestFiles(root, file)!;
  const temporary = path.posix.join(path.posix.dirname(file), `test_debug_${randomBytes(4).toString('hex')}.ts`);
  // Playwright matches 'e2e/test_login.ts invalid login: empty password @e2e'.
  const grep = `\\.ts ${escapeRegex(name)}${target.caseId ? `: ${escapeRegex(target.caseId)} @` : '(: .+)? @'}`;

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
    const other = result.failures.find((f) => f.title !== name && !f.title.startsWith(`${name}: `));
    return other && `${other.title}: ${other.error.split('\n')[0]}`;
  };

  // 1. Reproduce, with the test unchanged
  const saveFiles = (label: string, files: TestFiles): void => {
    log.save(`${label}.ts`, files.code);
    log.save(`${label}.yaml`, files.params);
  };
  saveFiles('original', original);
  const first = await run(file);
  if (first.failures.length === 0) return finish('healthy', `${test} passed every run (${first.passed} of ${first.passed})`);
  const problem = outsideProblem(first);
  if (problem) return finish('environment', problem);
  cases = failingCases(first, runs);
  for (const line of describeCases(cases).split('\n')) log.step('orchestrator', line);

  const judge = makeJudge({ root, model: models.verifier, log, count });
  const facts = [
    `The test under investigation is '${name}' in ${file}.`,
    `It ran ${runs} times in a row, unchanged:\n${describeCases(cases)}`,
  ];
  const evidence = { file, files: original, failures: distinct(first.failures), context: facts.join('\n\n') };

  const removeTemporary = (): void => removeTestFiles(root, temporary);
  process.once('exit', removeTemporary);
  try {
    let problems: string[] = [];
    const tried: string[] = [];
    let refused: { key: string; reason: string } | undefined;
    for (let round = 1; round <= LIMITS.debugAttempts; round += 1) {
      // 2. Debugger: the cause and a proposed fix
      log.step('debugger', `diagnosing (round ${round}/${LIMITS.debugAttempts})`);
      const diagnosis = await runDebugger({
        root,
        model: models.debugger,
        file,
        files: original,
        failures: evidence.failures,
        problems,
        tried,
        context: [
          ...facts,
          'Change nothing else in its two files. Its rule is its name and its # Rule: comment, which stays as it is. A flaky case usually means a missing wait or an unstable value.',
          'If the cause is in src/ and not in these files, answer TEST_DEFECT, say so in ROOT_CAUSE and CHANGE, and give no code block.',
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
      if (triage.fix) tried.push(triage.change);
      if (triage.category !== 'TEST_DEFECT' || !triage.fix) {
        // Each of these ends the run without a fix, so the orchestrator checks it first.
        const key = `${triage.category}: ${triage.rootCause}`;
        if (refused?.key === key) {
          return finish('undecided', `${triage.rootCause} Not confirmed twice, so it stops here: ${refused.reason}`, { file });
        }
        const decision = await judge.verdict(triage, evidence);
        if (!decision.accepted) {
          refused = { key, reason: decision.reason };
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
        root, model: models.planner, file, test: name, files: original, triage, runs: describeCases(cases),
        diff: filesDiff(file, original, triage.fix),
      });
      count(review.usage);
      log.save(`fix-plan-${round}.json`, review.plan ?? { unreadable: review.answer ?? '(no answer)' });
      if (!review.plan?.approved) {
        problems = [`the planner rejected the fix: ${review.plan?.reason ?? 'its answer was not readable'}`];
        log.step('planner', problems[0]);
        continue;
      }
      log.step('planner', `approved: ${review.plan.reason}`);

      // 4. The debugger's own files, when the planner approved it unchanged and they pass the checks.
      //    Otherwise the executor writes the change, until the checks pass.
      const check = (files: TestFiles): string[] => {
        const same = files.code.trim() === original.code.trim() && files.params.trim() === original.params.trim();
        const found = [
          ...(same ? ['the files are unchanged'] : []),
          ...checkConventions(files, file),
          ...checkNotWeakened(original, files),
          ...checkOnlyChanges(original, files, name),
          ...checkTypes(root, file, files.code),
        ];
        log.step('checks', found.length ? `${found.length} problem(s), first: ${found[0]}` : 'rules, types and "only this test changed" OK');
        return found;
      };
      let fixed: TestFiles | undefined;
      let previous: Attempt | undefined;
      if (review.plan.asProposed) {
        const found = check(triage.fix);
        if (found.length === 0) fixed = triage.fix;
        else previous = { files: triage.fix, problems: found };
      }
      for (let attempt = 1; attempt <= LIMITS.fixWriteAttempts && !fixed; attempt += 1) {
        log.step('executor', `writing the fix (attempt ${attempt}/${LIMITS.fixWriteAttempts})`);
        const written = await runFixExecutor({ root, model: models.executor, file, files: original, plan: review.plan, previous });
        count(written.usage);
        log.save(`executor-${round}-${attempt}.md`, written.answer);
        const { files } = written;
        const found = files ? check(files) : ['the answer has no complete ```ts or ```yaml code block'];
        if (found.length === 0) fixed = files;
        else previous = { files, problems: found };
      }
      if (!fixed) {
        problems = [`the fix did not pass the checks: ${previous?.problems.slice(0, 5).join('; ')}`];
        continue;
      }

      // 5. Prove it, with the same number of runs
      writeTestFiles(root, temporary, movedTo(file, temporary, fixed));
      saveFiles(`version-${round}`, fixed);
      const result = await run(temporary);
      const diff = filesDiff(file, original, fixed);
      if (result.failures.length > 0) {
        const outside = outsideProblem(result);
        if (outside) return finish('environment', outside);
        problems = [
          `this change was run and still failed:\n${diff}\n${describeCases(failingCases(result, runs))}\n${distinct(result.failures)[0].error.slice(0, 1500)}`,
        ];
        continue;
      }

      saveFiles('proposal', fixed);
      log.save('proposal.diff', diff);
      const details = { diff, expectationChanges: expectationChanges(original, fixed) };
      const proof = `the fix passed every run (${result.passed} of ${result.passed})`;
      if (!save) return finish('proposed', `${proof}; ${file} and ${paramsPath(file)} were not changed`, details);
      const current = readTestFiles(root, file);
      if (current?.code !== original.code || current.params !== original.params) {
        return finish('proposed', `${proof}, but ${file} or ${paramsPath(file)} was edited in the meantime, so it was not saved`, details);
      }
      writeTestFiles(root, file, fixed);
      const changed = [...(fixed.code === original.code ? [] : [file]), ...(fixed.params === original.params ? [] : [paramsPath(file)])];
      return finish('fixed', `${proof} and is saved in ${changed.join(' and ')}`, details);
    }
    return finish('not_fixed', `no fix or confirmed cause in ${LIMITS.debugAttempts} rounds; last problem: ${problems[0].split('\n')[0]}`);
  } finally {
    process.off('exit', removeTemporary);
    removeTemporary();
  }
}
