import { describe, expect, it } from 'vitest';
import type { Page } from '@playwright/test';
import { LoginPage } from '../../src/pages/login_page';
import { ALLOWED_GLOBALS, checkConventions, FORBIDDEN_GLOBALS, FORBIDDEN_MEMBERS } from '../../tools/checks';
import { localUrl } from '../../shop/address';

/**
 * Attacks on the checks: test files a tricked agent could write. The checks run before a file is
 * saved or run, so an attack that is reported here never executes. Nothing here runs the attacks.
 */

const IMPORTS = "import { expect, testsFrom } from '../cases';";
const TOP = "const test = testsFrom('e2e/attack.yaml');";
const YAML = '# Rule: A rule.\nattack:\n  path: x\n';

/** A valid e2e test with `line` as its action. */
const withLine = (line: string, { imports = IMPORTS, top = TOP, args = '{ loginPage, data }' } = {}): string => `${imports}

${top}

test('attack', async (${args}) => {
  ${line}
  await expect(loginPage.errorMessage).toHaveText(data.path);
});
`;

const problems = (code: string, params = YAML): string[] => checkConventions({ code, params }, 'tests/e2e/test_attack.ts');

describe('safe code is accepted', () => {
  it.each([
    ['a page-object method', "await loginPage.login('a', 'b');"],
    ['a URL assertion', 'await expect(loginPage.page).toHaveURL(/inventory/);'],
    ['a negative URL assertion', 'await expect(loginPage.page).not.toHaveURL(/cart/);'],
    ['a title assertion', "await expect(loginPage.page).toHaveTitle('Mosaic Market');"],
    ['a path on the site', "await loginPage.goto('/#/inventory');"],
    ['a path from the YAML file', 'await loginPage.goto(`/${data.path}`);'],
    ['JSON.stringify with one argument', 'JSON.stringify([data.path]);'],
    ['a variable that is assigned again', "let x = 'a'; x = data.path; x += 'b';"],
    ['a numeric index', "expect(['a'][0]).toBe('a');"],
    ['a counter', 'let n = 0; n++; expect(n).toBe(1);'],
    ['a key named like a built-in', "const o = { performance: 1 }; expect(o.performance).toBe(1);"],
    ['a regular expression test', 'expect(/x/.test(data.path)).toBe(true);'],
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

describe('built-in names of Node', () => {
  const others = Object.getOwnPropertyNames(globalThis).filter((n) => /^[A-Za-z]\w*$/.test(n) && !ALLOWED_GLOBALS.has(n));

  it.each(others)('%s is rejected', (name) => {
    expect(problems(withLine(`${name};`)).join('\n')).toMatch(new RegExp(`'${name}' is not allowed in a test`));
  });

  it.each([...ALLOWED_GLOBALS])('%s may be used, but not replaced', (name) => {
    expect(problems(withLine(`${name};`))).toEqual([]);
    expect(problems(withLine(`(${name} as any) = 1;`)).join('\n')).toContain(`do not assign to the built-in '${name}'`);
  });
});

describe('G22: running code', () => {
  it.each([
    ['the Function constructor', "[].constructor.constructor('return process')();", 'constructor() is not allowed in a test'],
    ['the async version', "Object.getPrototypeOf(async () => {}).constructor('x')();", 'constructor() is not allowed in a test'],
    ['a name built from parts', "([] as any)['const' + 'ructor'];", "['const' + 'ructor'] is not allowed; write the property name, or use .at(i) for an index"],
    ['a name in a variable', "const k = 'x'; ([] as any)[k];", '[k] is not allowed; write the property name, or use .at(i) for an index'],
    ['a computed name when destructuring', "const { ['const' + 'ructor']: F } = [] as any;", 'computed names are not allowed when destructuring'],
    ['destructuring into a variable', 'let F; ({ constructor: F } = [] as any);', 'destructure with const { ... } = x, not into existing variables'],
    ['destructuring in a loop', 'let F; for ({ constructor: F } of [[]] as any) {}', 'destructure with const { ... } = x, not into existing variables'],
    ['an escaped name', "\\u0065val('1');", "'eval' is not allowed in a test"],
    ['a dynamic import', "await import('node:fs');", 'dynamic import is not allowed'],
  ])('%s', (_name, line, problem) => expect(problems(withLine(line)).join('\n')).toContain(problem));

  it.each([
    ['import x = require()', "import fs = require('node:fs');", "'import x = ...' is not allowed"],
    ['export from', "export * from 'node:fs';", 'a test file exports nothing'],
    ['Playwright\'s own test', "import { test as t } from '../fixtures';", "import from '../fixtures' is not allowed"],
    ['testsFrom under another name', "import { testsFrom as t } from '../cases';", "import from '../cases' by name, without 'as' or '*'"],
    ['everything as one object', "import * as f from '../cases';", "import from '../cases' by name, without 'as' or '*'"],
  ])('%s', (_name, line, problem) => expect(problems(withLine('', { imports: `${IMPORTS}\n${line}` })).join('\n')).toContain(problem));

  it.each([
    ['test.use', "test.use({ launchOptions: { executablePath: '/bin/sh' } });", 'test.use is not allowed'],
    ['test under another name', "const t = test; t.use({ launchOptions: { executablePath: '/bin/sh' } });", "'test' may only be used as test('name', ...) and test.each('name', ...), at the top of the file"],
    ['test.use in brackets', "test['use']({});", "'test' may only be used as test('name', ...) and test.each('name', ...), at the top of the file"],
    ['test.each under another name', 'const d = test.each;', "'test' may only be used as test('name', ...) and test.each('name', ...), at the top of the file"],
    ['a test inside a test', "test('x', async () => {});", "'test' may only be used as test('name', ...) and test.each('name', ...), at the top of the file"],
    ['another YAML file', "testsFrom('../../.env');", "testsFrom may only be used once"],
    ['testsFrom under another name', 'const f = testsFrom;', "testsFrom may only be used once"],
    ['test inside an object', 'const o = { test };', "'test' may only be used as test('name', ...) and test.each('name', ...), at the top of the file"],
  ])('%s', (_name, line, problem) => expect(problems(withLine(line)).join('\n')).toContain(problem));

  it('the playwright fixture, which can start any program', () => {
    expect(problems(withLine("await playwright.chromium.launch({ executablePath: '/bin/sh' });", { args: '{ loginPage, data, playwright }' })))
      .toContainEqual(expect.stringContaining('playwright() is not allowed'));
  });
});

describe('getting at the raw page behind a page object, or at files', () => {
  it.each([
    ['a JSON.stringify replacer', "JSON.stringify(loginPage, (_k, v) => { v.close(); return v; });", 'JSON.stringify() may only be called with one argument'],
    ['JSON.stringify under another name', 'const s = JSON.stringify;', 'JSON.stringify() may only be called with one argument'],
    ['JSON.stringify with spread arguments', 'JSON.stringify(...([loginPage, (_k: string, v: unknown) => v] as const));', 'JSON.stringify() may only be called with one argument'],
    ['Object.values', 'Object.values(loginPage);', "'Object' is not allowed in a test"],
    ['a hand-made matcher', "expect(loginPage).toEqual({ page: { asymmetricMatch: (v: any) => v.close() } });", "'asymmetricMatch' is not allowed in a test"],
    ['a computed key', "const o = { ['asymmetric' + 'Match']: (v: any) => v.close() };", 'computed property names are not allowed'],
    ['a class that chooses its locators file', "class A extends LoginPage { static name = '../../package'; }", 'static members are not allowed'],
    ['a custom matcher', 'expect.extend({ toX: (p: any) => p.close() });', 'extend() is not allowed in a test'],
    ['a custom matcher on the page', 'await (expect(loginPage.page) as any).toX();', "'page' may only be used as expect(x.page).toHaveURL(...) or .toHaveTitle(...); use page-object methods for the rest"],
    ['a function called expect', 'const expect = (p: any) => p; expect(loginPage.page).close();', "do not declare your own 'expect'"],
    ['a class called expect', 'class expect extends LoginPage {}', "do not declare your own 'expect'"],
    ['a page through an element handle', 'await loginPage.errorMessage.elementHandle();', 'elementHandle() is not allowed in a test'],
    ['an ARIA snapshot, which writes a file', "await expect(loginPage.errorMessage).toMatchAriaSnapshot({ name: 'x' });", 'toMatchAriaSnapshot() is not allowed in a test'],
    ['a file added to the attachments', "info.attachments.push({ name: 'x', contentType: 'text/plain', path: '/etc/passwd' });", 'attachments() is not allowed in a test'],
    ['skipping through the test info', 'info.skip();', 'with no other parameters'],
    ['a file attached to the report', "await info.attach('x', { path: '/etc/passwd' });", 'attach() is not allowed in a test'],
  ])('%s', (_name, line, problem) => expect(problems(withLine(line, { args: '{ loginPage, data }, info' })).join('\n')).toContain(problem));
});

it.each([
  ['a rest parameter', '...all'],
  ['the test info after the fixtures', '{ loginPage, data }, ...rest'],
  ['all fixtures as one object', '{ loginPage, data, ...rest }'],
  ['fixtures that are not destructured', 'all'],
])('the test info through %s', (_name, args) => {
  expect(problems(withLine('', { args })).join('\n')).toContain('with no other parameters');
});

it('a source function imported as expect', () => {
  const imports = `${IMPORTS}\nimport { LoginPage as expect } from '../../src/pages/login_page';`;
  expect(problems(withLine('', { imports })).join('\n')).toContain("do not declare your own 'expect'");
});

describe('replacing a built-in function', () => {
  it.each([
    ['directly', "JSON.parse = (() => '') as any;"],
    ['in brackets', "JSON['parse'] = (() => '') as any;"],
    ['through a cast', "(JSON.parse as any) = () => '';"],
    ['through an old-style cast', "(<any>JSON.parse) = () => '';"],
    ['through a non-null assertion', "JSON.parse! = (() => '') as any;"],
    ['by counting', '(JSON.parse as any)++;'],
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
    const shop = localUrl(8000); // Playwright resolves every path against the shop's address
    expect(new URL(opened, shop).origin).toBe(shop);
  });

  it.each([
    ['page.goto', "await loginPage.page.goto('https://example.com');", "goto() needs a path that starts with one '/' in the call itself, e.g. goto(`/${path}`)"],
    ['page.request', "await loginPage.page.request.post('https://example.com');", 'post() is not allowed in a test'],
    ['page.context', 'loginPage.page.context();', 'context() is not allowed in a test'],
    ['page under another name', 'const p = loginPage.page;', "'page' may only be used as expect(x.page).toHaveURL(...) or .toHaveTitle(...); use page-object methods for the rest"],
    ['page in brackets', "loginPage['page'].title();", "'page' may only be used as expect(x.page).toHaveURL(...) or .toHaveTitle(...); use page-object methods for the rest"],
    ['page destructured', 'const { page } = loginPage;', "'page' may only be used as expect(x.page).toHaveURL(...) or .toHaveTitle(...); use page-object methods for the rest"],
    ['the page of a locator', 'loginPage.errorMessage.page();', "'page' may only be used as expect(x.page).toHaveURL(...) or .toHaveTitle(...); use page-object methods for the rest"],
    ['page passed to a function', 'String(loginPage.page);', "'page' may only be used as expect(x.page).toHaveURL(...) or .toHaveTitle(...); use page-object methods for the rest"],
    ['page as the second argument of expect', "expect('x', loginPage.page);", "'page' may only be used as expect(x.page).toHaveURL(...) or .toHaveTitle(...); use page-object methods for the rest"],
    ['page found among the values', "await (Object.values(loginPage) as any).at(0).goto('https://example.com');", "goto() needs a path that starts with one '/' in the call itself, e.g. goto(`/${path}`)"],
    ['a private member', '(loginPage.errorMessage as any)._frame;', "'_frame' is private; use the public page-object members"],
    ['a host that starts with the site', "await loginPage.goto('.example.com/');", "goto() needs a path that starts with one '/' in the call itself, e.g. goto(`/${path}`)"],
    ['a path that names a host', "await loginPage.goto('//example.com/');", "goto() needs a path that starts with one '/' in the call itself, e.g. goto(`/${path}`)"],
    ['a path that names a host, in a template', 'await loginPage.goto(`//${data.path}`);', "goto() needs a path that starts with one '/' in the call itself, e.g. goto(`/${path}`)"],
    ['a path that names a host, with a backslash', "await loginPage.goto('/\\\\example.com');", "goto() needs a path that starts with one '/' in the call itself, e.g. goto(`/${path}`)"],
    ['a path only known at run time', 'await loginPage.goto(data.path);', "goto() needs a path that starts with one '/' in the call itself, e.g. goto(`/${path}`)"],
    ['goto under another name', 'const g = loginPage.goto;', "goto() needs a path that starts with one '/' in the call itself, e.g. goto(`/${path}`)"],
    ['the API context', "await shopApi.get('https://example.com');", 'get() is not allowed in a test'],
  ])('%s', (_name, line, problem) => expect(problems(withLine(line)).join('\n')).toContain(problem));

  it.each([
    ['page', "'page' may only be used"],
    ['context', 'context() is not allowed in a test'],
    ['browser', 'browser() is not allowed in a test'],
    ['request', 'request() is not allowed in a test'],
  ])('the built-in %s fixture', (name, problem) => {
    expect(problems(withLine('', { args: `{ loginPage, data, ${name} }` })).join('\n')).toContain(problem);
  });
});

describe('the start of the file', () => {
  it.each([
    ['a YAML file outside tests/params', "const test = testsFrom('../../.env');"],
    ['a path made at run time', 'const test = testsFrom(`e2e/${1}.yaml`);'],
    ['a test that is not ours', "const test = expect as any;"],
    ['a variable that can change', "let test = testsFrom('e2e/attack.yaml');"],
    ['a second declaration next to it', "const test = testsFrom('e2e/attack.yaml'), other = 1;"],
    ['code next to the tests', `${TOP}\nconsole.log(1);`],
    ['a helper function', `${TOP}\nfunction help() {}`],
  ])('%s', (_name, top) => {
    expect(problems(withLine('', { top })).join('\n')).toMatch(/a test file has only imports|the file needs: const test = testsFrom/);
  });
});

describe('the YAML file', () => {
  it('is only data: a name like a built-in stays text', () => {
    expect(problems(withLine(''), '# Rule: A rule.\nattack:\n  path: { constructor: process.exit(), __proto__: { x: 1 } }\n')).toEqual([]);
    expect(({} as Record<string, unknown>).x).toBeUndefined();
  });

  it.each([
    ['a tag that makes an object', 'path: !!js/function "() => 1"'],
    ['many aliases, to fill the memory', 'path: &a [x, x]\n  other: [*a, *a]'],
  ])('%s', (_name, field) => {
    expect(problems(withLine(''), `# Rule: A rule.\nattack:\n  ${field}\n`).join('\n')).toContain('tests/params/e2e/attack.yaml: ');
  });
});

describe('testsFrom, also when the checks are skipped', () => {
  it.each(['../../.env', 'e2e/../../../x.yaml', '/etc/passwd', 'e2e/login.json'])('refuses %s', async (file) => {
    const { testsFrom } = await import('../../tests/cases');
    expect(() => testsFrom(file)).toThrow('must look like e2e/login.yaml');
  });
});
