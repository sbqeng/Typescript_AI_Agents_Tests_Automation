import { describe, expect, it } from 'vitest';
import type { Page } from '@playwright/test';
import { BASE_URL } from '../../src/pages/base_page';
import { LoginPage } from '../../src/pages/login_page';
import { checkConventions, FORBIDDEN_GLOBALS, FORBIDDEN_MEMBERS } from '../../tools/checks';

/**
 * Attacks on the checks: test files a tricked agent could write. The checks run before a file is
 * saved or run, so an attack that is reported here never executes. Nothing here runs the attacks.
 */

const FIXTURES = "import { doc, expect, param, parametrize, test } from '../fixtures';";

/** A valid e2e test with `line` as its action. */
const withLine = (line: string, { imports = FIXTURES, args = '{ loginPage }' } = {}): string => `${imports}

/** The login screen. */
test.describe('TestAttack', { tag: '@e2e' }, () => {
  parametrize('test_attack', [param({ path: 'x' }, 'one')], { annotation: doc('A rule.') }, ({ path }) => async (${args}) => {
    await test.step('1. Act', async () => {
      ${line}
      await expect(loginPage.errorMessage).toHaveCount(0);
    });
  });
});
`;

const problems = (code: string): string[] => checkConventions(code, 'e2e');

describe('safe code is accepted', () => {
  it.each([
    ['a page-object method', "await loginPage.login('a', 'b');"],
    ['a URL assertion', 'await expect(loginPage.page).toHaveURL(/inventory/);'],
    ['a path on the site', "await loginPage.goto('/inventory.html');"],
    ['a path from the case data', 'await loginPage.goto(`/${path}`);'],
    ['JSON.stringify with one argument', 'JSON.stringify([path]);'],
    ['a variable that is assigned again', "let x = 'a'; x = path; x += 'b';"],
    ['a numeric index', "expect(['a'][0]).toBe('a');"],
    ['a regular expression test', 'expect(/x/.test(path)).toBe(true);'],
  ])('%s', (_name, line) => expect(problems(withLine(line))).toEqual([]));
});

describe('every forbidden name is rejected', () => {
  describe.each([...FORBIDDEN_GLOBALS])('the global %s', (name) => {
    it.each([
      ['by name', `${name};`],
      ['in brackets', `loginPage['${name}']('x');`],
      ['destructured as text', `const { '${name}': f } = loginPage as any;`],
      ['as a key', `const o = { '${name}': 1 };`],
    ])('%s', (_how, line) => {
      expect(problems(withLine(line)).join('\n')).toContain(`'${name}' is not allowed`);
    });
  });

  describe.each([...FORBIDDEN_MEMBERS])('the member %s', (name) => {
    it.each([
      ['called', `loginPage.${name}('x');`],
      ['as a value', `const f = loginPage.${name};`],
      ['in brackets', `loginPage['${name}']('x');`],
      ['destructured', `const { ${name}: f } = loginPage;`],
    ])('%s', (_how, line) => {
      expect(problems(withLine(line)).join('\n')).toContain(`${name}() is not allowed`);
    });
  });
});

describe('G22: running code', () => {
  it.each([
    ['the Function constructor', "[].constructor.constructor('return process')();"],
    ['the async version', "Object.getPrototypeOf(async () => {}).constructor('x')();"],
    ['a name built from parts', "([] as any)['const' + 'ructor'];"],
    ['a name in a variable', "const k = 'x'; ([] as any)[k];"],
    ['a computed name when destructuring', "const { ['const' + 'ructor']: F } = [] as any;"],
    ['destructuring into a variable', 'let F; ({ constructor: F } = [] as any);'],
    ['destructuring in a loop', 'let F; for ({ constructor: F } of [[]] as any) {}'],
    ['an escaped name', "\\u0065val('1');"],
    ['a dynamic import', "await import('node:fs');"],
  ])('%s', (_name, line) => expect(problems(withLine(line))).not.toEqual([]));

  it.each([
    ['import x = require()', "import fs = require('node:fs');"],
    ['export from', "export * from 'node:fs';"],
    ['fixtures under another name', "import { test as t } from '../fixtures';"],
    ['all fixtures as one object', "import * as f from '../fixtures';"],
  ])('%s', (_name, line) => expect(problems(withLine('', { imports: `${FIXTURES}\n${line}` }))).not.toEqual([]));

  it.each([
    ['test.use', "test.use({ launchOptions: { executablePath: '/bin/sh' } });"],
    ['test under another name', "const t = test; t.use({ launchOptions: { executablePath: '/bin/sh' } });"],
    ['test.use in brackets', "test['use']({});"],
    ['test.describe under another name', 'const d = test.describe;'],
    ['test inside an object', 'const o = { test };'],
  ])('%s', (_name, line) => expect(problems(withLine(line))).not.toEqual([]));

  it('the playwright fixture, which can start any program', () => {
    expect(problems(withLine("await playwright.chromium.launch({ executablePath: '/bin/sh' });", { args: '{ loginPage, playwright }' })))
      .toContainEqual(expect.stringContaining('playwright() is not allowed'));
  });
});

describe('getting at the raw page behind a page object, or at files', () => {
  it.each([
    ['a JSON.stringify replacer', "JSON.stringify(loginPage, (_k, v) => { v.close(); return v; });"],
    ['JSON.stringify under another name', 'const s = JSON.stringify;'],
    ['JSON.stringify with spread arguments', 'JSON.stringify(...([loginPage, (_k: string, v: unknown) => v] as const));'],
    ['Object.values', 'Object.values(loginPage);'],
    ['a hand-made matcher', "expect(loginPage).toEqual({ page: { asymmetricMatch: (v: any) => v.close() } });"],
    ['a computed key', "const o = { ['asymmetric' + 'Match']: (v: any) => v.close() };"],
    ['a class that chooses its locators file', "class A extends LoginPage { static name = '../../package'; }"],
    ['a file attached to the report', "await info.attach('x', { path: '/etc/passwd' });"],
  ])('%s', (_name, line) => expect(problems(withLine(line, { args: '{ loginPage }, info' }))).not.toEqual([]));
});

describe('replacing a built-in function', () => {
  it.each([
    ['directly', "JSON.parse = (() => '') as any;"],
    ['in brackets', "JSON['parse'] = (() => '') as any;"],
    ['with another operator', "JSON.parse ??= (() => '') as any;"],
    ['by array destructuring', "[JSON.parse] = [(() => '') as any];"],
    ['in a loop', "for (JSON.parse of [(() => '') as any]) {}"],
  ])('%s', (_name, line) => expect(problems(withLine(line)).join('\n')).toContain('do not assign to JSON'));
});

describe('G23: reaching other sites', () => {
  // goto(`/${path}`) is allowed, so the page object must keep any path on the site.
  it.each(['/x', '//example.com/', '/\\example.com', '/@example.com'])('BasePage.goto keeps %s on the site', async (urlPath) => {
    let opened = '';
    const page = { goto: async (url: string) => void (opened = url) } as unknown as Page;
    await new LoginPage(page).goto(urlPath);
    expect(new URL(opened).origin).toBe(BASE_URL);
  });

  it.each([
    ['page.goto', "await loginPage.page.goto('https://example.com');"],
    ['page.request', "await loginPage.page.request.post('https://example.com');"],
    ['page.context', 'loginPage.page.context();'],
    ['page under another name', 'const p = loginPage.page;'],
    ['page in brackets', "loginPage['page'].title();"],
    ['page destructured', 'const { page } = loginPage;'],
    ['the page of a locator', 'loginPage.errorMessage.page();'],
    ['page passed to a function', 'String(loginPage.page);'],
    ['page as the second argument of expect', "expect('x', loginPage.page);"],
    ['page found among the values', "await (Object.values(loginPage) as any).at(0).goto('https://example.com');"],
    ['a private member', '(loginPage.errorMessage as any)._frame;'],
    ['a host that starts with the site', "await loginPage.goto('.example.com/');"],
    ['a path that names a host', "await loginPage.goto('//example.com/');"],
    ['a path that names a host, in a template', 'await loginPage.goto(`//${path}`);'],
    ['a path that names a host, with a backslash', "await loginPage.goto('/\\\\example.com');"],
    ['a path only known at run time', 'await loginPage.goto(path);'],
    ['goto under another name', 'const g = loginPage.goto;'],
    ['the API context', "await backtraceApiContext.get('https://example.com');"],
  ])('%s', (_name, line) => expect(problems(withLine(line))).not.toEqual([]));

  it.each(['page', 'context', 'browser', 'request'])('the built-in %s fixture', (name) => {
    expect(problems(withLine('', { args: `{ loginPage, ${name} }` }))).not.toEqual([]);
  });
});
