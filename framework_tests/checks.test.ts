import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkConventions, checkMatchesPlan, checkNotWeakened, checkTypes, outlineTests } from '../tools/checks';
import { listTestFiles } from '../tools/source_index';
import { readTestFiles, type TestFiles } from '../tools/test_files';

const ROOT = path.resolve(__dirname, '..');
const FILE = 'tests/e2e/test_login.ts';
const LOGIN = readTestFiles(ROOT, FILE)!;

/** The login test with one change, in its code or in its values. */
const changed = (where: keyof TestFiles, from: string, to: string): TestFiles => {
  expect(LOGIN[where]).toContain(from);
  return { ...LOGIN, [where]: LOGIN[where].replace(from, () => to) };
};
const problems = (files: TestFiles): string => checkConventions(files, FILE).join('\n');

/** The checker and the hand-written suite must agree on what a good test looks like. */
describe('the existing suite', () => {
  it.each(listTestFiles(ROOT))('%s and its YAML file pass the convention checks', (file) => {
    expect(checkConventions(readTestFiles(ROOT, file)!, file)).toEqual([]);
  });

  it('uses each test name once, so that npm run debug finds it', () => {
    const names = listTestFiles(ROOT).flatMap((file) => outlineTests(readTestFiles(ROOT, file)!).map((t) => t.name));
    expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([]);
  });
});

const ACT = 'await loginPage.login(data.username, data.password);';

describe('checkConventions rejects in the test file', () => {
  it.each([
    ['a forbidden import', "from '../cases'", "from 'node:child_process'", "import from 'node:child_process' is not allowed"],
    ["Playwright's own test", "from '../cases'", "from '../fixtures'", "import from '../fixtures' is not allowed"],
    ['the YAML file of another test', "testsFrom('e2e/login.yaml')", "testsFrom('e2e/menu.yaml')", "the file needs: const test = testsFrom('e2e/login.yaml')"],
    ['a file outside tests/params', "testsFrom('e2e/login.yaml')", "testsFrom('../../package.json')", "testsFrom may only be used once, as const test = testsFrom('e2e/login.yaml')"],
    ['a second testsFrom', ACT, "testsFrom('e2e/../../../x.yaml');", 'testsFrom may only be used once'],
    ['a raw selector', 'loginPage.errorMessage', "loginPage.page.locator('.error')", 'raw selector locator()'],
    ['a hard wait', ACT, 'await loginPage.page.waitForTimeout(500);', 'waitForTimeout() is not allowed'],
    ['test.only', "test.each('valid login'", "test.only('valid login'", 'test.only is not allowed'],
    ['test.step', ACT, "await test.step('1. Act', async () => {});", 'test.step is not allowed'],
    ['if/else', ACT, `if (data.username) { ${ACT} }`, 'no if/switch in a test'],
    ['a loop in a test', ACT, `for (const x of [1]) { ${ACT} }`, 'no loops in a test file'],
    ['forEach', ACT, '[1].forEach(() => {});', 'no loops in a test file'],
    ['a loop around tests', "test.each('valid login'", "for (const x of [1]) test('valid login'", "at the top of the file"],
    ['an interface', "test.each('valid login'", "interface User { name: string }\ntest.each('valid login'", 'no interfaces or types in a test file'],
    ['a helper function', "test.each('valid login'", "const help = () => 1;\ntest.each('valid login'", 'a test file has only imports'],
    ['a test name with a colon', "test.each('valid login'", "test.each('valid: login'", "the name must be plain words in quotes, without ':'"],
    ['a duplicate name', "test.each('invalid login'", "test.each('valid login'", 'duplicate test name'],
    ['a test without expect', '  await expect(loginPage.errorMessage).toHaveText(data.message);\n  await expect(loginPage.header.account).toHaveText(\'Not signed in\');\n', '', 'asserts nothing'],
    ['environment access', 'loginPage.login(data.username', 'loginPage.login(process.env.A!', "'process' is not allowed"],
    ['a misspelled field', 'data.message', 'data.mesage', "the case 'locked account' has no 'mesage', which the test reads as data.mesage"],
    ['data passed on whole', ACT, 'String(data);', 'use the values one by one, as data.name'],
    ['data under another name', '{ loginPage, data }', '{ loginPage, data: d }', 'use the values one by one, as data.name'],
    ['data in brackets', 'data.username', "data['username']", 'use the values one by one, as data.name'],
  ])('%s', (_name, from, to, problem) => expect(problems(changed('code', from, to))).toContain(problem));
});

describe('checkConventions rejects in the YAML file', () => {
  it.each([
    ['a missing rule', '# Rule: Every account', '# Every account', 'its values need a comment directly above the name: # Rule:'],
    ['a rule away from its test', 'in the header.\nvalid login:', 'in the header.\n\nvalid login:', 'its values need a comment directly above the name: # Rule:'],
    ['a test that has no code', 'valid login:', 'other login:', "'other login' has no test with that name"],
    ['a test without values', '\nvalid login:', '\nother login:', "tests/params/e2e/login.yaml has no 'valid login'"],
    ['a field that is never used', 'anna: { username', 'anna: { note: x, username', "the case 'anna' has 'note', which the test never uses"],
    ['a missing field', 'password: anna-pass, account', 'account', "the case 'anna' has no 'password'"],
    ['a case without values', 'cart: {', 'cart: x\n  other: {', "the case 'cart' needs its values as name: value"],
    ['a duplicate case', '  bob: {', '  anna: {', 'Map keys must be unique'],
    ['a case name with a colon', '  bob: {', "  'bob: x': {", "the case name 'bob: x' must be plain words"],
    ['broken YAML', 'anna: {', 'anna: {{', 'tests/params/e2e/login.yaml: '],
    ['an anchor', 'customer: {', 'customer: &a {', 'anchors (&a) are not allowed'],
    ['an alias', 'persona: { username: standard, password: mosaic-pass }', 'persona: *a', 'login.yaml: '],
    ['a tag', 'customer: {', 'customer: !x {', 'login.yaml: '],
    ['a second document', '# Rule: Negative: locked', '---\n# Rule: Negative: locked', 'login.yaml: '],
  ])('%s', (_name, from, to, problem) => expect(problems(changed('params', from, to))).toContain(problem));

  it('an empty file', () => expect(problems({ ...LOGIN, params: '' })).toContain('the file must list tests by name'));
});

describe('checkMatchesPlan', () => {
  const plan = (name: string, ...ids: string[]) => ({
    tier: 'e2e' as const, file: FILE, summary: '', missingApi: [], alreadyCovered: '', openQuestion: '', notAllowed: '',
    tests: [{ name, rule: '', fixtures: [], steps: [], cases: ids.map((id) => ({ id, kind: 'positive' as const, input: '', expected: '' })) }],
  });
  it.each([
    [plan('valid login', 'anna', 'bob'), []],
    [plan('login survives a reload', 'anna'), []], // one case may be a test without case names
    [plan('valid login', 'eve'), ["valid login: the planned case 'eve' is missing"]],
    [plan('login survives a reload', 'a', 'b'), ["login survives a reload: the planned case 'a' is missing", "login survives a reload: the planned case 'b' is missing"]],
    [plan('other', 'a'), ["the planned test 'other' is missing"]],
  ])('%#', (one, expected) => expect(checkMatchesPlan(LOGIN, one)).toEqual(expected));
});

describe('checkNotWeakened', () => {
  it('accepts unchanged files', () => expect(checkNotWeakened(LOGIN, LOGIN)).toEqual([]));

  it.each([
    ['a removed case', 'params', '  bob: { username: bob, password: bob-pass, account: Signed in as bob }\n', '', "valid login: the existing case 'bob' was removed"],
    ['a renamed test', 'code', "'invalid login'", "'other'", "'invalid login' was removed or renamed"],
    ['a changed rule', 'params', 'and nobody is signed in.', 'or not.', 'invalid login: its rule was changed'],
    ['a loosened assertion', 'code', '.toHaveText(data.message)', '.toContainText(data.message)', 'loosened'],
    ['a removed assertion', 'code', 'await expect(loginPage.errorMessage).toHaveText(data.message);', '', 'assertions were removed'],
  ] as const)('rejects %s', (_name, where, from, to, problem) => {
    expect(checkNotWeakened(LOGIN, changed(where, from, to)).join('\n')).toContain(problem);
  });

  it('lets a test with one case get more, when its own values stay', () => {
    const grow = (account: string): TestFiles => ({
      code: LOGIN.code.replace("test('login survives", "test.each('login survives"),
      params: LOGIN.params.replace('  account: Signed in as anna\n  products: 12\n', `  anna: { account: ${account}, products: 12 }\n  again: { account: x, products: 1 }\n`),
    });
    expect(problems(grow('Signed in as anna'))).toBe('');
    expect(checkNotWeakened(LOGIN, grow('Signed in as anna'))).toEqual([]);
    expect(checkNotWeakened(LOGIN, grow('nobody'))).toEqual(['login survives a reload: its existing values were removed']);
  });
});

describe('checkTypes', () => {
  it('accepts valid code at a path that does not exist yet', () => {
    expect(checkTypes(ROOT, 'tests/e2e/test_not_on_disk.ts', LOGIN.code)).toEqual([]);
  });

  it('reports an invented page-object method with its line', () => {
    const found = checkTypes(ROOT, FILE, LOGIN.code.replace('loginPage.login(', 'loginPage.signIn('));
    expect(found.join('\n')).toMatch(/line \d+: Property 'signIn' does not exist on type 'LoginPage'/);
  });
});
