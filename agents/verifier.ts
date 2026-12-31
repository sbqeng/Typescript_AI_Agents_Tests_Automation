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
import { showFiles, type TestFiles } from '../tools/test_files';
import type { TestFailure } from '../tools/test_runner';
import { showFailures } from './debugger';

export const VerdictSchema = z.object({
  confirmed: z.boolean().describe('True only when the evidence supports the claim'),
  reason: z.string().describe('One sentence: the evidence that supports or contradicts the claim'),
});

export type Verdict = z.infer<typeof VerdictSchema>;

export interface VerifierInput {
  root: string;
  model: LanguageModel;
  /** What another agent claims, in one or two sentences. */
  claim: string;
  /** What the test is for: the plan of a new test, or the run history of an existing one. */
  context: string;
  file: string;
  files: TestFiles;
  failures: TestFailure[];
  /** The proposed change, when the claim is a fix. */
  diff?: string;
}

/** Verifier: checks a claim by another agent against the evidence, before the orchestrator acts on it. */
export async function runVerifier(input: VerifierInput): Promise<{ verdict?: Verdict; answer?: string; usage?: LanguageModelUsage }> {
  const { root, model, claim, context, file, files, failures, diff } = input;
  try {
    const result = await generateText({
      model,
      maxOutputTokens: LIMITS.maxOutputTokens,
      instructions: [
        'You are the Verifier agent in a test automation framework. Another agent made a claim that would end a run',
        'or change what a test expects. Check it against the evidence: the test, its rule (its name and the',
        "# Rule: comment in its YAML file), Playwright's errors and the code under src/. You can read files under src/ and tests/. Confirm only",
        'what the evidence shows; when it is unclear, do not confirm.',
        '- "The site is wrong": confirm only if the test is right and the received value contradicts its rule.',
        '- "The cause is in src/": confirm only if you found the wrong code under src/. A locator is wrong when the',
        '  page snapshot shows the element that the test expects, and src/locators names an id that does not find it.',
        "- A changed expected value: confirm only if the new value follows from the test's rule, not only from what",
        '  the site did.',
        '',
        'The other agents follow these skills. Use them to judge, and answer only in the format you are asked for.',
        '',
        preloadSkills(root, 'triage-failure', 'test-design-standard', 'page-objects'),
      ].join('\n'),
      prompt: [
        `The claim: ${claim}`,
        context,
        `The current files. ${showFiles(file, files)}`,
        `Playwright reported ${failures.length} failure(s):\n${showFailures(failures)}`,
        ...(diff ? [`The proposed diff:\n${diff}`] : []),
      ].join('\n\n'),
      tools: readOnlyTools(root),
      stopWhen: isStepCount(LIMITS.agentSteps),
      prepareStep: ({ stepNumber }) => (stepNumber >= LIMITS.agentSteps - 1 ? { activeTools: [] } : {}),
      output: Output.object({ schema: VerdictSchema }),
    });
    return { verdict: result.output, usage: result.usage };
  } catch (error) {
    // An unreadable answer confirms nothing. Anything else (network, login) is a real error.
    if (NoObjectGeneratedError.isInstance(error)) return { answer: error.text, usage: error.usage };
    if (NoOutputGeneratedError.isInstance(error)) return {};
    throw error;
  }
}
