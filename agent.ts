import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { parseArgs } from 'node:util';
import { allTests, debugTest, findTest } from './agents/orchestrator/debug_flow';
import { orchestrate } from './agents/orchestrator/write_flow';
import { makeModel, modelSpec, ROLES, sandboxMode, type Role } from './config';
import { RunLog } from './tools/run_log';
import { paramsPath } from './tools/test_files';
import { requireSandbox, sandboxRunner } from './tools/sandbox';
import { runPlaywright, type RunTests } from './tools/test_runner';

const HELP = `Usage: npm run agent -- [--local] "testing goal in plain English"
       npm run debug -- [--runs 5] [--fix] [--local] "test name"

npm run agent writes a test. npm run debug runs an existing test several times in a row, finds the
cause of a failure and proposes a fix. Use "test name: case" for one case.

  --runs N  how many times to run the test, before and after the fix (default 5)
  --fix     save a fix that passes every run; without it the fix is only shown
  --local   use the local Ollama model instead of Claude
  --help    show this help

Models: set AGENT_MODEL, or AGENT_PLANNER_MODEL / AGENT_EXECUTOR_MODEL / AGENT_DEBUGGER_MODEL /
AGENT_VERIFIER_MODEL, to <provider>:<model>, where <provider> is:
  claude-code   your Claude subscription, through the installed Claude Code (default, model sonnet)
  anthropic     the Claude API; needs ANTHROPIC_API_KEY, from the environment or a .env file
  ollama        a local model, e.g. ollama:qwen3.5-16k

The tests run in a closed Docker container that reaches only the shop: see sandbox/README.md.
Set SANDBOX=off to run them directly on this machine.`;

async function main(): Promise<number> {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      local: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
      debug: { type: 'boolean' },
      fix: { type: 'boolean' },
      runs: { type: 'string', default: '5' },
    },
  });
  if (values.help) {
    console.log(HELP);
    return 0;
  }
  const root = __dirname;
  const envFile = path.join(root, '.env');
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

  // Build the models first, so a missing API key fails before anything else happens.
  const specs = ROLES.map((role) => [role, modelSpec(role, values)] as const);
  const models = Object.fromEntries(specs.map(([role, spec]) => [role, makeModel(spec)])) as Record<Role, ReturnType<typeof makeModel>>;

  // Checked before any agent is called, so a missing Docker costs no Claude calls.
  const sandboxed = sandboxMode() === 'docker';
  if (sandboxed) requireSandbox();
  const runTests = sandboxed ? sandboxRunner() : runPlaywright;

  if (values.debug) {
    const runs = Number(values.runs);
    if (!Number.isInteger(runs) || runs < 1 || runs > 50) throw new Error('--runs must be a whole number from 1 to 50.');
    if (positionals.length !== 1) throw new Error('Give one test name, e.g. npm run debug -- "invalid login" --runs 5');
    return debug(root, positionals[0], runs, values.fix ?? false, models, specs, runTests);
  }

  let goal = positionals.join(' ').trim();
  if (!goal) {
    const prompt = createInterface({ input: process.stdin, output: process.stdout });
    goal = (await prompt.question('Testing goal: ')).trim();
    prompt.close();
  }
  if (!goal) throw new Error('No testing goal given.');
  const named = /^(debug|fix)\b/i.test(goal) && allTests(root).map((t) => t.name).filter((name) => goal.toLowerCase().includes(name.toLowerCase())).sort((a, b) => b.length - a.length)[0];
  if (named) throw new Error(`This command writes tests. To debug an existing one, run:\n  npm run debug -- "${named}" --runs 5`);

  const log = new RunLog(root, goal);
  log.step('orchestrator', `goal: ${goal}`);
  log.step('orchestrator', specs.map(([role, spec]) => `${role}=${spec}`).join('  '));
  log.step('orchestrator', whereTestsRun(runTests));
  const outcome = await orchestrate({ root, goal, models, log, runTests });

  console.log(`\nStatus:  ${outcome.status}\nResult:  ${outcome.message}`);
  for (const f of outcome.failures) console.log(`  ✗ ${f.title}`);
  showExpectationChanges(outcome.expectationChanges);
  console.log(`Debug attempts: ${outcome.debugAttempts}   Tokens: ${outcome.tokens.input} in, ${outcome.tokens.output} out`);
  console.log(`Details: ${path.relative(process.cwd(), log.dir)}/`);
  // Nothing to fix: the test exists already, or the goal needs an answer first. Both are valid ends.
  return ['passed', 'already_covered', 'needs_input'].includes(outcome.status) ? 0 : 1;
}

const whereTestsRun = (runTests: RunTests): string =>
  runTests === runPlaywright ? 'tests run on this machine (SANDBOX=off)' : 'tests run in the sandbox, in Docker';

function showExpectationChanges(changes: string[]): void {
  if (changes.length === 0) return;
  console.log('\n⚠ Expected values or other data changed. Confirm that the new ones are right, not just what the site does:');
  for (const change of changes) console.log(`  ${change}`);
}

async function debug(
  root: string,
  test: string,
  runs: number,
  save: boolean,
  models: Record<Role, ReturnType<typeof makeModel>>,
  specs: (readonly [Role, string])[],
  runTests: RunTests,
): Promise<number> {
  findTest(root, test); // a wrong name fails before a run folder is made
  const log = new RunLog(root, `debug ${test}`);
  log.step('orchestrator', specs.map(([role, spec]) => `${role}=${spec}`).join('  '));
  log.step('orchestrator', whereTestsRun(runTests));
  const outcome = await debugTest({ root, test, runs, save, models, log, runTests });
  const folder = path.relative(process.cwd(), log.dir);

  console.log(`\nStatus:  ${outcome.status}\nResult:  ${outcome.message}`);
  if (outcome.diff) console.log(`\n${outcome.status === 'fixed' ? 'Saved' : 'Proposed'} change:\n\n${outcome.diff}`);
  showExpectationChanges(outcome.expectationChanges);
  if (outcome.status === 'proposed') console.log(`\nTo use it:\n  cp ${folder}/proposal.ts ${outcome.file}\n  cp ${folder}/proposal.yaml ${paramsPath(outcome.file)}`);
  console.log(`\nTokens: ${outcome.tokens.input} in, ${outcome.tokens.output} out\nDetails: ${folder}/`);
  return ['healthy', 'proposed', 'fixed'].includes(outcome.status) ? 0 : 1;
}

// Exit through 'exit' handlers on Ctrl+C, so the orchestrator can put the test file back.
process.once('SIGINT', () => process.exit(130));

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    console.error(`\nError: ${error instanceof Error ? error.message : String(error)}`);
    process.exit(1);
  },
);
