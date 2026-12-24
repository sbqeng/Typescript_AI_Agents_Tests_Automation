import fs from 'node:fs';
import path from 'node:path';
import { generateText, type LanguageModel } from 'ai';
import { LIMITS } from '../config';
import { preloadSkills } from '../tools/skills';
import { exampleFor, type FixPlan, type TestPlan } from './planner';

/** The last ```ts block of an answer, or undefined when there is none. */
export function extractCode(answer: string): string | undefined {
  const blocks = [...answer.matchAll(/^```(?:ts|typescript)[ \t]*\n([\s\S]*?)^```[ \t]*$/gm)];
  const code = blocks.at(-1)?.[1].trim();
  return code ? `${code}\n` : undefined;
}

export interface ExecutorInput {
  root: string;
  model: LanguageModel;
  plan: TestPlan;
  /** The file as it is now, when the plan extends an existing one. */
  existing?: string;
  /** The previous attempt and what the checks said about it, when retrying. */
  previous?: { code: string; problems: string[] };
}

/** Executor: writes the test file for a plan. The orchestrator checks, saves and runs it. */
export async function runExecutor({ root, model, plan, existing, previous }: ExecutorInput) {
  const example = exampleFor(root, plan);
  const sections = [`Write ${plan.file} for this plan. Use its names and case ids exactly.`, JSON.stringify(plan, null, 2)];
  if (existing) {
    sections.push(`The file already exists. Keep every existing test and case, and add the planned ones:\n\`\`\`ts\n${existing}\`\`\``);
  }
  if (previous) {
    sections.push(
      `Your previous version was rejected:\n${previous.problems.map((p) => `- ${p}`).join('\n')}`,
      `Previous version:\n\`\`\`ts\n${previous.code}\`\`\``,
    );
  }

  const { text, usage } = await generateText({
    model,
    maxOutputTokens: LIMITS.maxOutputTokens,
    instructions: [
      'You are the Executor agent in a test automation framework. Given a test plan, write the complete test file.',
      'Follow the skills below exactly. Answer with the COMPLETE file in one ```ts code block and nothing else.',
      '',
      preloadSkills(root, 'test-design-standard', 'page-objects'),
      ...(example
        ? ['', `<example_file path="${example}">\n${fs.readFileSync(path.join(root, example), 'utf8')}</example_file>`]
        : []),
    ].join('\n'),
    prompt: sections.join('\n\n'),
  });
  return { code: extractCode(text), answer: text, usage };
}

export interface FixExecutorInput {
  root: string;
  model: LanguageModel;
  file: string;
  /** The file to change, as it is now. */
  code: string;
  plan: FixPlan;
  previous?: { code: string; problems: string[] };
}

/** Executor, for an existing test: makes one approved change and nothing else. */
export async function runFixExecutor({ root, model, file, code, plan, previous }: FixExecutorInput) {
  const { text, usage } = await generateText({
    model,
    maxOutputTokens: LIMITS.maxOutputTokens,
    instructions: [
      'You are the Executor agent in a test automation framework. Make the planned change to an existing test file.',
      'Change only what the plan says: keep every other line, including comments and formatting, exactly as it is.',
      'Answer with the COMPLETE file in one ```ts code block and nothing else.',
      '',
      preloadSkills(root, 'test-design-standard', 'page-objects'),
    ].join('\n'),
    prompt: [
      `The planned change:\n${plan.steps.map((s) => `- ${s}`).join('\n')}`,
      `The current ${file}:\n\`\`\`ts\n${code}\`\`\``,
      ...(previous
        ? [
            `Your previous version was rejected:\n${previous.problems.map((p) => `- ${p}`).join('\n')}`,
            `Previous version:\n\`\`\`ts\n${previous.code}\`\`\``,
          ]
        : []),
    ].join('\n\n'),
  });
  return { code: extractCode(text), answer: text, usage };
}
