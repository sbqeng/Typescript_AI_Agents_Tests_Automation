import { generateText, type LanguageModel } from 'ai';
import { LIMITS } from '../config';
import { preloadSkills } from '../tools/skills';
import { completeFiles, extractFiles, paramsPath, readTestFiles, showFiles, type TestFiles } from '../tools/test_files';
import { exampleFor, type FixPlan, type TestPlan } from './planner';

const ANSWER = [
  'Answer with the COMPLETE new version of each file, the test in one ```ts code block and the values in one ```yaml',
  'code block, and nothing else. Leave out a file that stays exactly as it is.',
];

/** A rejected attempt: its files, when it had any, and what the checks said. */
export interface Attempt {
  files?: TestFiles;
  problems: string[];
}

const showAttempt = (file: string, { files, problems }: Attempt): string[] => [
  `Your previous version was rejected:\n${problems.map((p) => `- ${p}`).join('\n')}`,
  ...(files ? [`Previous version. ${showFiles(file, files)}`, 'Answer with both files this time.'] : []),
];

export interface ExecutorInput {
  root: string;
  model: LanguageModel;
  plan: TestPlan;
  /** The files as they are now, when the plan extends an existing test file. */
  existing?: TestFiles;
  /** The previous attempt and what the checks said about it, when retrying. */
  previous?: Attempt;
}

/** Executor: writes the test file and its YAML file for a plan. The orchestrator checks, saves and runs it. */
export async function runExecutor({ root, model, plan, existing, previous }: ExecutorInput) {
  const example = exampleFor(root, plan);
  const sections = [`Write ${plan.file} and ${paramsPath(plan.file)} for this plan. Use its names and case names exactly.`, JSON.stringify(plan, null, 2)];
  if (existing) {
    sections.push(`The files already exist. Keep every existing test, case and rule, and add the planned ones. ${showFiles(plan.file, existing)}`);
  }
  if (previous) {
    sections.push(...showAttempt(plan.file, previous));
  }

  const { text, usage } = await generateText({
    model,
    maxOutputTokens: LIMITS.maxOutputTokens,
    instructions: [
      'You are the Executor agent in a test automation framework. Given a test plan, write the test file and its YAML file.',
      'Follow the skills below exactly.',
      ...ANSWER,
      '',
      preloadSkills(root, 'test-design-standard', 'page-objects'),
      ...(example
        ? ['', `<example>\n${showFiles(example, readTestFiles(root, example)!)}\n</example>`]
        : []),
    ].join('\n'),
    prompt: sections.join('\n\n'),
  });
  return { files: completeFiles(extractFiles(text), existing), answer: text, usage };
}

export interface FixExecutorInput {
  root: string;
  model: LanguageModel;
  file: string;
  /** The files to change, as they are now. */
  files: TestFiles;
  plan: FixPlan;
  previous?: Attempt;
}

/** Executor, for an existing test: makes one approved change and nothing else. */
export async function runFixExecutor({ root, model, file, files, plan, previous }: FixExecutorInput) {
  const { text, usage } = await generateText({
    model,
    maxOutputTokens: LIMITS.maxOutputTokens,
    instructions: [
      'You are the Executor agent in a test automation framework. Make the planned change to an existing test: its code, its values, or both.',
      'Change only what the plan says: keep every other line, including comments and formatting, exactly as it is.',
      ...ANSWER,
      '',
      preloadSkills(root, 'test-design-standard', 'page-objects'),
    ].join('\n'),
    prompt: [
      `The planned change:\n${plan.steps.map((s) => `- ${s}`).join('\n')}`,
      `The current files. ${showFiles(file, files)}`,
      ...(previous ? showAttempt(file, previous) : []),
    ].join('\n\n'),
  });
  return { files: completeFiles(extractFiles(text), files), answer: text, usage };
}
