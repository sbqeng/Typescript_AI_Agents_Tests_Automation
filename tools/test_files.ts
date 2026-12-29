import fs from 'node:fs';
import path from 'node:path';
import { lineDiff } from './diff';

/** A test is always two files: the steps in tests/<tier>/test_<x>.ts and the values in tests/params/<tier>/<x>.yaml. */
export interface TestFiles {
  code: string;
  params: string;
}

/** tests/e2e/test_login.ts → e2e/login.yaml, the name that testsFrom(...) takes. */
export const paramsName = (file: string): string => file.replace(/^tests\/(\w+)\/test_(\w+)\.ts$/, '$1/$2.yaml');
export const paramsPath = (file: string): string => `tests/params/${paramsName(file)}`;

/** Both files, or undefined when there is no such test. A missing YAML file reads as empty, which the checks refuse. */
export function readTestFiles(root: string, file: string): TestFiles | undefined {
  const [code, params] = [file, paramsPath(file)].map((f) => path.join(root, f));
  if (!fs.existsSync(code)) return undefined;
  return { code: fs.readFileSync(code, 'utf8'), params: fs.existsSync(params) ? fs.readFileSync(params, 'utf8') : '' };
}

export function writeTestFiles(root: string, file: string, files: TestFiles): void {
  for (const [name, text] of [[paramsPath(file), files.params], [file, files.code]]) {
    fs.mkdirSync(path.dirname(path.join(root, name)), { recursive: true });
    fs.writeFileSync(path.join(root, name), text);
  }
}

export function removeTestFiles(root: string, file: string): void {
  for (const name of [file, paramsPath(file)]) fs.rmSync(path.join(root, name), { force: true });
}

/** The same test at another path: only the name of its YAML file changes. */
export const movedTo = (from: string, to: string, { code, params }: TestFiles): TestFiles => ({
  code: code.replace(new RegExp(`testsFrom\\(\\s*(['"])${paramsName(from).replace('.', '\\.')}\\1`, 'g'), `testsFrom('${paramsName(to)}'`),
  params,
});

/** The last complete ```ts and ```yaml blocks of an answer. */
export function extractFiles(answer: string): Partial<TestFiles> {
  const last = (language: string): string | undefined => {
    const text = [...answer.matchAll(new RegExp(`^\`\`\`(?:${language})[ \\t]*\\n([\\s\\S]*?)^\`\`\`[ \\t]*$`, 'gm'))].at(-1)?.[1].trim();
    return text ? `${text}\n` : undefined;
  };
  const [code, params] = [last('ts|typescript'), last('ya?ml')];
  return { ...(code && { code }), ...(params && { params }) };
}

/** An answer's files; one that it leaves out stays as it is. Undefined when it has none, or a new test lacks one. */
export function completeFiles(answer: Partial<TestFiles>, current?: TestFiles): TestFiles | undefined {
  if (!answer.code && !answer.params) return undefined;
  const [code, params] = [answer.code ?? current?.code, answer.params ?? current?.params];
  return code && params ? { code, params } : undefined;
}

/** Both files as an agent reads them. */
export const showFiles = (file: string, { code, params }: TestFiles): string =>
  `${file}:\n\`\`\`ts\n${code}\`\`\`\n\n${paramsPath(file)}:\n\`\`\`yaml\n${params}\`\`\``;

/** The changed lines of both files, under the name of each file that changed. */
export function filesDiff(file: string, before: TestFiles, after: TestFiles): string {
  return [
    ...(before.code === after.code ? [] : [`${file}\n${lineDiff(before.code, after.code)}`]),
    ...(before.params === after.params ? [] : [`${paramsPath(file)}\n${lineDiff(before.params, after.params)}`]),
  ].join('\n\n');
}
