import fs from 'node:fs';
import path from 'node:path';
import { test as base } from './fixtures';
import { readParams } from './params_file';

export { expect } from './fixtures';

type Values = Record<string, any>;
type Fixtures = Parameters<Parameters<typeof base>[2]>[0];
type Body = (fixtures: Fixtures & { data: Values }) => Promise<void>;

/** A misspelled field is an error with its name, instead of 'undefined'. */
const strict = (values: Values): Values =>
  new Proxy(values, {
    get(target, field) {
      if (typeof field === 'string' && !Object.hasOwn(target, field)) {
        throw new Error(`data has no field "${field}". This case has: ${Object.keys(target).join(', ') || 'no fields'}`);
      }
      return Reflect.get(target, field);
    },
  });

/**
 * The tests of one file, with their values from tests/params/<file>:
 *
 *   const test = testsFrom('e2e/login.yaml');
 *   test('name', async ({ loginPage, data }) => { ... });       one case
 *   test.each('name', async ({ loginPage, data }) => { ... });  once for each case under the name
 *
 * The name finds the values, `data` holds them, and the folder gives the tag (@e2e).
 */
export function testsFrom(file: string) {
  if (!/^(unit|api|e2e)\/[a-z0-9_]+\.yaml$/.test(file)) throw new Error(`"${file}" must look like e2e/login.yaml`);
  const { parts, problems } = readParams(fs.readFileSync(path.join(__dirname, 'params', file), 'utf8'));
  if (problems.length > 0) throw new Error(`tests/params/${file}: ${problems.join('; ')}`);

  const cases = new Map<string, Values>();
  const withData = base.extend<{ data: Values }>({
    data: async ({}, use, { title }) => use(strict(cases.get(title) ?? {})),
  });
  const declare = (title: string, rule: string, values: Values, body: Body): void => {
    cases.set(title, values);
    withData(title, { tag: `@${file.split('/')[0]}`, annotation: { type: 'description', description: rule } }, body);
  };
  const find = (name: string) => {
    const part = parts.find((p) => p.name === name);
    if (!part) throw new Error(`tests/params/${file} has no "${name}". It has: ${parts.map((p) => p.name).join(', ')}`);
    return { rule: part.rule, values: (part.values ?? {}) as Values };
  };

  const test = (name: string, body: Body): void => {
    const { rule, values } = find(name);
    declare(name, rule, values, body);
  };
  test.each = (name: string, body: Body): void => {
    const { rule, values } = find(name);
    for (const [one, data] of Object.entries(values)) declare(`${name}: ${one}`, rule, data, body);
  };
  return test;
}
