import type { LanguageModel, LanguageModelUsage } from 'ai';
import { checkVerdict } from '../../tools/claims';
import type { RunLog } from '../../tools/run_log';
import type { TestFiles } from '../../tools/test_files';
import type { TestFailure } from '../../tools/test_runner';
import type { Triage } from '../debugger';
import { runVerifier } from '../verifier';

/**
 * THE ORCHESTRATOR'S ROLE
 *
 * The orchestrator runs the agents for `npm run agent` (write_flow.ts) and `npm run debug`
 * (debug_flow.ts). It is the only part that acts: it calls the agents in order, saves files, runs
 * Playwright and decides each next step. It is code, not a model, so it decides the same way every
 * time, and framework_tests/ test every decision without Claude calls.
 *
 * Its rules:
 * 1. Agents only answer. Never let one save a file, run a command or report a result.
 * 2. A test passes only when Playwright says so.
 * 3. Check every file before it is saved or run (tools/checks.ts). Send the exact problems back.
 * 4. Check every claim before acting on it, when the claim would end a run or change what a test
 *    expects: in code where the evidence decides (tools/claims.ts, tools/source_index.ts), and with
 *    the verifier agent where it takes judgement. A claim that is not confirmed goes back to the
 *    agent that made it, with the reason, and uses up one of its attempts.
 * 5. Stop at the limits in config.ts. Leave tests/ as it was unless a test passes, or a debug fix
 *    passes every run and --fix was given.
 *
 * Which claims are checked, and how:
 *
 * | Claim                                       | By        | Checked by                         |
 * |:--------------------------------------------|:----------|:-----------------------------------|
 * | "The page objects lack X" (blocked)         | planner   | code: does X exist in src/?        |
 * | "The network or browser failed"             | debugger  | code: does an error show it?       |
 * | "The site is wrong" (APP_BUG)               | debugger  | code, then the verifier            |
 * | "The cause is in src/" (diagnosed)          | debugger  | the verifier                       |
 * | "No test may do this" (not_allowed)         | planner   | code: does the goal show why?      |
 * | "Already covered" (already_covered)          | planner   | the verifier                       |
 * | A fix that changes expected values or data  | debugger  | the verifier (npm run agent), the  |
 * |                                             |           | planner (every fix in npm run debug) |
 */

export interface Decision {
  accepted: boolean;
  reason: string;
}

/** What the verifier sees, besides the claim. */
export interface Evidence {
  file: string;
  files: TestFiles;
  failures: TestFailure[];
  context: string;
}

export interface JudgeInput {
  root: string;
  model: LanguageModel;
  log: RunLog;
  count: (usage: LanguageModelUsage | undefined) => void;
}

/** The orchestrator's decisions on what the debugger claims. */
export function makeJudge({ root, model, log, count }: JudgeInput) {
  let calls = 0;
  const ask = async (claim: string, evidence: Evidence, diff?: string): Promise<Decision> => {
    calls += 1;
    log.step('verifier', 'checking the claim');
    const { verdict, answer, usage } = await runVerifier({ root, model, claim, diff, ...evidence });
    count(usage);
    log.save(`verifier-${calls}.json`, { claim, ...(verdict ?? { unreadable: answer ?? '(no answer)' }) });
    const decision = { accepted: verdict?.confirmed === true, reason: verdict?.reason ?? 'its answer was not readable' };
    log.step('verifier', `${decision.accepted ? 'confirmed' : 'not confirmed'}: ${decision.reason}`);
    return decision;
  };

  return {
    /** APP_BUG, ENVIRONMENT, or a cause outside the test file: each would end the run without a passing test. */
    async verdict(triage: Triage, evidence: Evidence): Promise<Decision> {
      const problems = checkVerdict(triage.category, evidence.failures);
      if (problems.length > 0) {
        log.step('checks', `verdict refused: ${problems[0]}`);
        return { accepted: false, reason: problems[0] };
      }
      if (triage.category === 'ENVIRONMENT') return { accepted: true, reason: 'the errors show a network or browser problem' };
      const claim =
        triage.category === 'APP_BUG'
          ? `The Debugger says the test is right and the site is wrong (APP_BUG): ${triage.rootCause}`
          : `The Debugger says the test fails because of code outside the test file, under src/: ${triage.rootCause} Suggested change: ${triage.change}`;
      return ask(claim, evidence);
    },

    /** The planner's claim that an existing test already covers the goal, so no test is written. */
    async covers(title: string, goal: string, evidence: Evidence): Promise<Decision> {
      const claim = `The Planner says the goal "${goal}" is already covered by the existing test or case "${title}" in ${evidence.file}, so no test is needed. Confirm only if that test and its # Rule: check what the goal asks.`;
      return ask(claim, evidence);
    },

    /** The planner's claim that the goal leaves open which result is right, so the agents should ask. */
    async unclear(question: string, goal: string, evidence: Evidence): Promise<Decision> {
      const claim = `The Planner says the goal "${goal}" does not say which result is right, so the agents should stop and ask: "${question}". Confirm only if the goal really leaves that open, and the test's rule does not answer it.`;
      return ask(claim, evidence);
    },

    /** A fix that changes expected values or case data, which can hide a real bug. */
    async fix(triage: Triage, changes: string[], diff: string, evidence: Evidence): Promise<Decision> {
      const claim = [
        `The Debugger fixes the test by changing expected values or other data. Its cause: ${triage.rootCause}`,
        `The changes:\n${changes.join('\n')}`,
      ].join('\n');
      return ask(claim, evidence, diff);
    },
  };
}
