import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkConventions, checkNotWeakened, checkTypes, type Tier } from '../tools/checks';
import { listTestFiles } from '../tools/source_index';

const ROOT = path.resolve(__dirname, '..');
const LOGIN = fs.readFileSync(path.join(ROOT, 'tests/e2e/test_login.ts'), 'utf8');

/** The checker and the hand-written suite must agree on what a good test looks like. */
describe('the existing suite', () => {
  it.each(listTestFiles(ROOT))('%s passes the convention checks', (file) => {
    const code = fs.readFileSync(path.join(ROOT, file), 'utf8');
    expect(checkConventions(code, file.split('/')[1] as Tier)).toEqual([]);
  });
});

describe('checkConventions rejects', () => {
  it.each([
    ['a wrong tag', "tag: '@e2e'", "tag: '@unit'", "must have { tag: '@e2e' }"],
    ['misnumbered steps', '`1. Log in as', '`3. Log in as', "must start with '1. '"],
    ['a forbidden import', "from '../fixtures'", "from 'node:child_process'", "import from 'node:child_process' is not allowed"],
    ['a raw selector', 'loginPage.errorMessage', "loginPage.page.locator('.error')", 'raw selector locator()'],
    ['a hard wait', 'await loginPage.login(username, password);', 'await loginPage.page.waitForTimeout(500);', 'waitForTimeout() is not allowed'],
    ['a missing description', '/** Login outcomes', '// Login outcomes', 'needs a /** ... */ comment'],
    ['a duplicate case id', "'empty_both'", "'empty_password'", "duplicate case id 'empty_password'"],
    ['test.only', 'test.describe(', 'test.describe.only(', 'test.describe.only is not allowed'],
    ['if/else in a test body', 'await loginPage.login(username, password);', 'if (username) { await loginPage.login(username, password); }', 'no if/switch in a test body'],
    ['environment access', 'loginPage.login(user.username, user.password)', 'loginPage.login(process.env.A!, user.password)', "'process' is not allowed"],
  ])('%s', (_name, from, to, problem) => {
    expect(LOGIN).toContain(from);
    expect(checkConventions(LOGIN.replace(from, to), 'e2e').join('\n')).toContain(problem);
  });

  it('a loop around tests, and test() called directly', () => {
    const code = `import { test } from '../fixtures';
/** X. */
test.describe('TestX', { tag: '@unit' }, () => {
  for (const id of ['a']) { test(id, async () => {}); }
  for (const id of ['a']) { parametrize('test_x', [param({}, id)], { annotation: doc('x') }, () => async () => {}); }
});`;
    const problems = checkConventions(code, 'unit').join('\n');
    expect(problems).toContain('declare tests with parametrize');
    expect(problems).toContain('do not loop around tests');
    expect(problems).toContain('asserts nothing');
  });
});

describe('checkNotWeakened', () => {
  it('accepts an unchanged file', () => expect(checkNotWeakened(LOGIN, LOGIN)).toEqual([]));

  it.each([
    ['a removed case', "    param({ user: VISUAL_USER }, 'visual_user'),\n", '', "case 'visual_user' was removed"],
    ['a renamed test', 'test_invalid_login_shows_error', 'test_other', 'was removed or renamed'],
    ['a loosened assertion', '.toHaveText(expectedError)', '.toContainText(expectedError)', 'loosened'],
    ['a removed assertion', 'await expect(loginPage.errorMessage).toHaveText(expectedError);', '', 'assertions were removed'],
  ])('rejects %s', (_name, from, to, problem) => {
    expect(LOGIN).toContain(from);
    expect(checkNotWeakened(LOGIN, LOGIN.replace(from, to)).join('\n')).toContain(problem);
  });
});

describe('checkTypes', () => {
  it('accepts valid code at a path that does not exist yet', () => {
    expect(checkTypes(ROOT, 'tests/e2e/test_not_on_disk.ts', LOGIN)).toEqual([]);
  });

  it('reports an invented page-object method with its line', () => {
    const problems = checkTypes(ROOT, 'tests/e2e/test_login.ts', LOGIN.replace('loginPage.login(username', 'loginPage.signIn(username'));
    expect(problems.join('\n')).toMatch(/line \d+: Property 'signIn' does not exist on type 'LoginPage'/);
  });
});
