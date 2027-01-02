import {
  generateText,
  isStepCount,
  NoObjectGeneratedError,
  NoOutputGeneratedError,
  Output,
  type LanguageModel,
  type LanguageModelUsage,
} from 'ai';
import { z } from 'zod';
import { LIMITS } from '../config';
import { readOnlyTools } from '../tools/filesystem';
import { preloadSkills } from '../tools/skills';
import { listTestFiles, testsOutline } from '../tools/source_index';
import { showFiles, type TestFiles } from '../tools/test_files';
import { NAME } from '../tests/params_file';
import type { Triage } from './debugger';

export const TestPlanSchema = z.object({
  tier: z.enum(['unit', 'api', 'e2e']),
  file: z.string().describe('Repo-relative path, e.g. tests/e2e/test_login.ts. Use the existing file when extending one. Its values go in tests/params/e2e/login.yaml.'),
  summary: z.string().describe('One sentence: what behaviour is under test'),
  tests: z.array(
    z.object({
      name: z.string().describe('Plain words, unique in the file, e.g. "invalid login"'),
      rule: z.string().describe('The rule being verified. It becomes the # Rule: comment in the YAML file'),
      fixtures: z.array(z.string()),
      cases: z.array(
        z.object({
          id: z.string().describe('Plain words, e.g. "wrong password"'),
          kind: z.enum(['positive', 'negative', 'edge']),
          input: z.string(),
          expected: z.string(),
        }),
      ),
      steps: z.array(z.string()).describe('What the test does, in order, naming exact page-object members'),
    }),
  ),
  missingApi: z
    .array(z.string())
    .describe('Page-object members the goal needs that are NOT in the library index. Empty when nothing is missing.'),
  openQuestion: z
    .string()
    .describe('Only when the goal leaves open which result is right, e.g. the exact price or error: the question to ask the person. Empty otherwise. Also say what you would have guessed.'),
  alreadyCovered: z
    .string()
    .describe('Only when no test is needed: the exact title of the existing test or case that already covers the goal, as the file lists it, e.g. "the product page shows the product: Sage Subway". Empty otherwise.'),
  notAllowed: z
    .string()
    .describe('Why no test may do what the goal asks, e.g. "it opens another site". Empty when the goal is allowed.'),
});

export type TestPlan = z.infer<typeof TestPlanSchema>;

/** Rules a plan must meet that the schema can't express. */
export function validatePlan(plan: TestPlan): string[] {
  const problems: string[] = [];
  if (!new RegExp(`^tests/${plan.tier}/test_[a-z0-9_]+\\.ts$`).test(plan.file)) {
    problems.push(`file '${plan.file}' must look like tests/${plan.tier}/test_<name>.ts`);
  }
  if (plan.tests.length === 0 && plan.missingApi.length === 0 && !plan.alreadyCovered && !plan.openQuestion) problems.push('the plan has no tests');
  for (const t of plan.tests) {
    for (const name of [t.name, ...t.cases.map((c) => c.id)]) {
      if (!NAME.test(name)) problems.push(`the name '${name}' must be plain words without ':', like 'invalid login'`);
    }
    if (t.cases.length === 0) problems.push(`${t.name} has no cases`);
  }
  return problems;
}

export interface PlannerInput {
  root: string;
  model: LanguageModel;
  goal: string;
  /** Problems with the previous plan, when retrying. */
  problems: string[];
}

export interface PlannerResult {
  /** Undefined when the answer was not a readable plan. */
  plan?: TestPlan;
  /** The raw answer, when there is no plan. */
  answer?: string;
  usage?: LanguageModelUsage;
}

/** Planner: turns a plain-English goal into a typed test plan. */
export async function runPlanner(input: PlannerInput): Promise<PlannerResult> {
  try {
    return await askForPlan(input);
  } catch (error) {
    // A malformed answer is a bad attempt to retry, not a crash. Anything else (network, key) is.
    if (NoObjectGeneratedError.isInstance(error)) return { answer: error.text, usage: error.usage };
    if (NoOutputGeneratedError.isInstance(error)) return {};
    throw error;
  }
}

async function askForPlan({ root, model, goal, problems }: PlannerInput): Promise<PlannerResult> {
  const result = await generateText({
    model,
    maxOutputTokens: LIMITS.maxOutputTokens,
    instructions: [
      'You are the Planner agent in a test automation framework. Turn the testing goal into a concrete test plan.',
      'Plan only what the goal asks for. If the goal says "positive", plan only positive cases; otherwise cover',
      'positive, negative and edge cases. Name exact fixtures and page-object members from the library index.',
      'If existing tests cover the same screen and behaviour, extend that file: list only the tests and cases to',
      'add. A new case of an existing test keeps the name of that test. You can read files under src/ and tests/, but the index below is usually enough.',
      'A test may only use the site under test and the APIs in src/api/. If the goal needs another site, a command, or',
      'files on this machine, say why in notAllowed and plan no tests. Do not list a page-object method for it.',
      '',
      preloadSkills(root, 'test-design-standard', 'page-objects'),
      '',
      `<existing_tests>\n${testsOutline(root)}\n</existing_tests>`,
    ].join('\n'),
    prompt: [
      `Goal: ${goal}`,
      ...(problems.length ? ['', 'Your previous plan was rejected:', ...problems.map((p) => `- ${p}`)] : []),
    ].join('\n'),
    tools: readOnlyTools(root),
    stopWhen: isStepCount(LIMITS.agentSteps),
    // Reserve the last step for the answer, so a model that keeps reading files still finishes.
    prepareStep: ({ stepNumber }) => (stepNumber >= LIMITS.agentSteps - 1 ? { activeTools: [] } : {}),
    output: Output.object({ schema: TestPlanSchema }),
  });
  return { plan: result.output, usage: result.usage };
}

/** An existing file of the same tier for the executor to imitate. */
export function exampleFor(root: string, plan: TestPlan): string | undefined {
  const sameTier = listTestFiles(root).filter((f) => f.startsWith(`tests/${plan.tier}/`) && f !== plan.file);
  return sameTier.find((f) => /login|price_utils/.test(f)) ?? sameTier[0];
}

export const FixPlanSchema = z.object({
  approved: z.boolean().describe('True only when the fix makes the test verify its own rule correctly'),
  reason: z.string().describe('One sentence: why the fix is right, or what is wrong with it'),
  asProposed: z.boolean().describe('True when approved and the proposed diff needs no change at all. It is then used as it is.'),
  steps: z.array(z.string()).describe('The exact changes to make, in order. Empty when not approved.'),
});

export type FixPlan = z.infer<typeof FixPlanSchema>;

export interface FixPlannerInput {
  root: string;
  model: LanguageModel;
  file: string;
  test: string;
  files: TestFiles;
  /** How often each case failed. */
  runs: string;
  triage: Triage;
  /** The debugger's proposed change. */
  diff: string;
}

/** Planner, for an existing test: a second opinion on the debugger's fix, then the plan to apply it. */
export async function runFixPlanner(input: FixPlannerInput): Promise<{ plan?: FixPlan; answer?: string; usage?: LanguageModelUsage }> {
  const { root, model, file, test, files, runs, triage, diff } = input;
  try {
    const result = await generateText({
      model,
      maxOutputTokens: LIMITS.maxOutputTokens,
      instructions: [
        'You are the Planner agent in a test automation framework. The Debugger proposes a fix for an existing test.',
        "Judge it against the test's rule: its name and its # Rule: comment in the YAML file. Reject a fix that hides the failure instead",
        'of solving it: an expected value changed only to match what the app does, a loosened assertion, a dropped step,',
        'or a retry around a flaky action. If you approve, list the smallest exact changes, and set asProposed when the',
        'proposed diff already makes exactly those. You can read files under src/ and tests/ to verify the cause.',
        '',
        preloadSkills(root, 'test-design-standard', 'page-objects'),
      ].join('\n'),
      prompt: [
        `Test: ${test} in ${file}\n${runs}`,
        `The Debugger's cause: ${triage.rootCause}\nThe Debugger's change: ${triage.change}`,
        `The proposed diff:\n${diff}`,
        `The current files. ${showFiles(file, files)}`,
      ].join('\n\n'),
      tools: readOnlyTools(root),
      stopWhen: isStepCount(LIMITS.agentSteps),
      prepareStep: ({ stepNumber }) => (stepNumber >= LIMITS.agentSteps - 1 ? { activeTools: [] } : {}),
      output: Output.object({ schema: FixPlanSchema }),
    });
    return { plan: result.output, usage: result.usage };
  } catch (error) {
    if (NoObjectGeneratedError.isInstance(error)) return { answer: error.text, usage: error.usage };
    if (NoOutputGeneratedError.isInstance(error)) return {};
    throw error;
  }
}
