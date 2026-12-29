import path from 'node:path';
import ts from 'typescript';
import type { TestPlan } from '../agents/planner';
import { NAME, readParams, type Part } from '../tests/params_file';
import { paramsName, type TestFiles } from './test_files';

/**
 * Deterministic checks a generated test must pass BEFORE it is written to tests/ or run. A test is two
 * files, the steps and the values, and both are checked. Each check returns readable problems, which go back to the agent that wrote the code.
 */

export type Tier = 'unit' | 'api' | 'e2e';

export interface TestOutline {
  name: string;
  /** What the test proves, from the YAML file. */
  rule: string;
  /** The cases of a test.each; undefined for a test with one case. */
  cases?: string[];
}

const parse = (code: string): ts.SourceFile =>
  ts.createSourceFile('candidate.ts', code, ts.ScriptTarget.Latest, true);

function walk(node: ts.Node, visit: (node: ts.Node) => void): void {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
}

function calls(node: ts.Node, callee: string): ts.CallExpression[] {
  const found: ts.CallExpression[] = [];
  walk(node, (n) => {
    if (ts.isCallExpression(n) && n.expression.getText() === callee) found.push(n);
  });
  return found;
}

/** The text of a string, or the leading literal part of a template. */
function leadingText(node: ts.Node | undefined): string | undefined {
  if (!node) return undefined;
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text;
  return undefined;
}

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

interface DeclaredTest {
  name: string;
  each: boolean;
  call: ts.CallExpression;
}

/** The tests at the top of a file: test('name', ...) and test.each('name', ...). */
function declaredTests(source: ts.SourceFile): DeclaredTest[] {
  return source.statements.flatMap((statement) => {
    if (!ts.isExpressionStatement(statement) || !ts.isCallExpression(statement.expression)) return [];
    const call = statement.expression;
    const callee = call.expression.getText();
    const [name] = call.arguments;
    if (callee !== 'test' && callee !== 'test.each') return [];
    return [{ name: name && ts.isStringLiteralLike(name) ? name.text : '', each: callee === 'test.each', call }];
  });
}

/** A test's cases, each with its values. A test with one case has a single, unnamed one. */
function casesOf(each: boolean, part: Part | undefined): Map<string, Fields> {
  const values = isFields(part?.values) ? part.values : {};
  if (!each) return new Map([['', values]]);
  return new Map(Object.entries(values).map(([id, one]) => [id, isFields(one) ? one : {}]));
}

export function outlineTests({ code, params }: TestFiles): TestOutline[] {
  const { parts } = readParams(params);
  return declaredTests(parse(code)).map(({ name, each }) => {
    const part = parts.find((p) => p.name === name);
    return { name, rule: part?.rule ?? '', ...(each && { cases: [...casesOf(each, part).keys()] }) };
  });
}

/** The titles that Playwright reports: 'name', or 'name: case' for each case of a test.each. */
export const titlesOf = ({ name, cases }: { name: string; cases?: string[] }): string[] => cases?.map((id) => `${name}: ${id}`) ?? [name];

// Generated code runs on your machine, and text from a web page can end up in the prompt that wrote
// it. These lists are what a test never needs. They are exported so that framework_tests/ tests
// every entry. They are a filter, not a sandbox: see docs/agents-test-plan.md, phase 12.

/** Not allowed as any identifier. */
export const FORBIDDEN_GLOBALS = new Set([
  // run code, or load it
  'require', 'eval', 'Function', 'WebAssembly', 'Worker', 'module', 'exports', 'arguments',
  // reach the machine
  'process', 'globalThis', 'global', 'Buffer', '__dirname', '__filename',
  // reach the network
  'fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource',
  // read a property without naming it
  'Reflect', 'Proxy', 'Object', 'Symbol',
  // a hand-made matcher, which is handed the raw objects behind a page object
  'asymmetricMatch', '$$typeof',
  // run code after the test has ended
  'setTimeout', 'setInterval', 'setImmediate', 'queueMicrotask',
]);

/** The built-in names a test may use. Every other global of Node is refused, so a new one is refused by default. */
export const ALLOWED_GLOBALS = new Set([
  'undefined', 'NaN', 'Infinity', 'Array', 'String', 'Number', 'Boolean', 'BigInt', 'Date', 'RegExp', 'Promise', 'JSON', 'Math',
  'Intl', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Iterator', 'Error', 'AggregateError', 'EvalError', 'RangeError', 'ReferenceError',
  'SyntaxError', 'TypeError', 'URIError', 'URL', 'URLSearchParams', 'parseInt', 'parseFloat', 'isNaN', 'isFinite',
  'encodeURI', 'encodeURIComponent', 'decodeURI', 'decodeURIComponent', 'structuredClone', 'console',
]);
const NODE_GLOBALS = new Set(Object.getOwnPropertyNames(globalThis));

/** Not allowed as a member of anything: `x.name`, `x['name']` or `const { name } = x`. */
export const FORBIDDEN_MEMBERS = new Set([
  // lead to the Function constructor, or change built-in objects (G22)
  'constructor', '__proto__', 'prototype', 'getPrototypeOf', 'setPrototypeOf', 'defineProperty', 'defineProperties',
  'getOwnPropertyDescriptor', 'getOwnPropertyDescriptors', 'getOwnPropertyNames', '__lookupGetter__',
  'prepareStackTrace', 'captureStackTrace',
  // start a browser or a command, or leave the page under test (G23)
  'playwright', 'browser', 'context', 'request', 'launch', 'launchServer', 'launchPersistentContext', 'connect',
  'connectOverCDP', 'newContext', 'newPage', 'newCDPSession', 'newBrowserCDPSession', 'bind', 'contexts', 'pages',
  'opener', 'executablePath', 'loadLocators', 'elementHandle', 'elementHandles', 'ownerFrame', 'mount',
  'launchOptions', 'connectOptions', 'contextOptions',
  // send HTTP requests: the helpers in src/api/ do that (G23)
  'get', 'post', 'put', 'patch', 'delete', 'head',
  // run code in the browser, or replace what it loads
  '$', '$$', '$eval', '$$eval', 'evaluate', 'evaluateAll', 'evaluateHandle', 'waitForFunction', 'addInitScript',
  'addScriptTag', 'addStyleTag', 'setContent', 'exposeFunction', 'exposeBinding', 'route',
  'routeFromHAR', 'routeWebSocket',
  // read or write files
  'setInputFiles', 'setFiles', 'drop', 'screenshot', 'pdf', 'saveAs', 'createReadStream', 'storageState', 'setStorageState',
  'tracing', 'startTracing', 'stopTracing', 'startHar', 'stopHar', 'stopChunk', 'video', 'attach', 'attachments',
  'toHaveScreenshot', 'toMatchSnapshot', 'toMatchAriaSnapshot',
  // add matchers or fixtures
  'extend',
  'waitForTimeout',
]);
const SELECTOR_METHODS = /^(locator|getBy\w+)$/;

/** What an assignment writes to: `x = 1`, `x += 1`, `x++`, `(x as any) = 1`, `[x] = y`, `({ a: b } = y)` or `for (x of y)`. */
function isAssigned(node: ts.Node): boolean {
  const { parent } = node;
  if (ts.isBinaryExpression(parent)) {
    const { kind } = parent.operatorToken;
    return kind >= ts.SyntaxKind.FirstAssignment && kind <= ts.SyntaxKind.LastAssignment && parent.left === node;
  }
  if (ts.isForOfStatement(parent) || ts.isForInStatement(parent)) return parent.initializer === node;
  if (ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) {
    return parent.operator === ts.SyntaxKind.PlusPlusToken || parent.operator === ts.SyntaxKind.MinusMinusToken;
  }
  const cast = ts.isAsExpression(parent) || ts.isTypeAssertionExpression(parent) || ts.isNonNullExpression(parent) || ts.isSatisfiesExpression(parent);
  const nested = cast || ts.isParenthesizedExpression(parent) || ts.isArrayLiteralExpression(parent) || ts.isSpreadElement(parent);
  return nested && isAssigned(parent);
}

/** The name in `x.name`, `{ name: 1 }` or a class or type member: not a use of a variable called `name`. */
function isMemberName(node: ts.Identifier): boolean {
  const { parent } = node;
  if (ts.isBindingElement(parent)) return parent.propertyName === node;
  return (ts.isPropertyAccessExpression(parent) || ts.isPropertyAssignment(parent) || ts.isClassElement(parent) || ts.isTypeElement(parent))
    && parent.name === node;
}

/** `const test = testsFrom('e2e/login.yaml')`, with the YAML file that belongs to this test file. */
function isTestsFrom(node: ts.Node, file: string): boolean {
  if (!ts.isVariableDeclaration(node) || node.name.getText() !== 'test' || !ts.isVariableStatement(node.parent.parent)) return false;
  if (!ts.isSourceFile(node.parent.parent.parent) || !(node.parent.flags & ts.NodeFlags.Const)) return false;
  const call = node.initializer;
  return !!call && ts.isCallExpression(call) && call.expression.getText() === 'testsFrom' && call.arguments.length === 1
    && ts.isStringLiteral(call.arguments[0]) && call.arguments[0].text === paramsName(file);
}

/** Code that could run commands, reach other sites or touch files. Aliases are refused too, so it can't be hidden. */
function checkSafety(source: ts.SourceFile, file: string, at: (node: ts.Node) => string): string[] {
  const problems: string[] = [];
  const refuse = (node: ts.Node, problem: string): void => void problems.push(`${at(node)}: ${problem}`);
  const parentCall = (node: ts.Node): ts.CallExpression | undefined => (ts.isCallExpression(node.parent) ? node.parent : undefined);

  const checkMember = (node: ts.Node, name: string): void => {
    // As a plain name it is already refused as an identifier.
    if (FORBIDDEN_GLOBALS.has(name) && !ts.isPropertyAccessExpression(node)) refuse(node, `'${name}' is not allowed in a test`);
    else if (FORBIDDEN_MEMBERS.has(name)) refuse(node, `${name}() is not allowed in a test`);
    else if (name.startsWith('_')) refuse(node, `'${name}' is private; use the public page-object members`);
    else if (name === 'page') {
      const call = parentCall(node);
      const isExpect = call?.expression.getText() === 'expect' && call.arguments[0] === node;
      // Only these matchers: a custom one would be handed the raw page.
      let matcher: ts.Node | undefined = call?.parent;
      if (matcher && ts.isPropertyAccessExpression(matcher) && matcher.name.text === 'not') matcher = matcher.parent;
      const allowed = matcher && ts.isPropertyAccessExpression(matcher) && ['toHaveURL', 'toHaveTitle'].includes(matcher.name.text);
      if (!isExpect || !allowed) {
        refuse(node, "'page' may only be used as expect(x.page).toHaveURL(...) or .toHaveTitle(...); use page-object methods for the rest");
      }
    } else if (name === 'stringify') {
      // Its second argument is a function that is handed every value inside an object.
      const call = parentCall(node);
      if (call?.expression !== node || call.arguments.length !== 1 || ts.isSpreadElement(call.arguments[0])) {
        refuse(node, 'JSON.stringify() may only be called with one argument');
      }
    } else if (name === 'goto') {
      const call = parentCall(node);
      // BasePage.goto puts the site in front, so every path stays on it. '//host' and '/\\host' are refused
      // anyway: they would name another site if a page object ever resolved the path as a URL.
      if (call?.expression !== node || !/^\/(?![/\\])/.test(leadingText(call.arguments[0]) ?? '')) {
        refuse(node, "goto() needs a path that starts with one '/' in the call itself, e.g. goto(`/${path}`)");
      }
    }
  };

  walk(source, (node) => {
    if (ts.isImportEqualsDeclaration(node)) refuse(node, "'import x = ...' is not allowed");
    if (ts.isExportDeclaration(node)) refuse(node, 'a test file exports nothing');
    if (ts.isImportDeclaration(node) && (node.moduleSpecifier as ts.StringLiteral).text === '../cases') {
      const names = node.importClause?.namedBindings;
      if (!names || !ts.isNamedImports(names) || node.importClause?.name || names.elements.some((e) => e.propertyName)) {
        refuse(node, "import from '../cases' by name, without 'as' or '*'");
      }
    }
    if (ts.isIdentifier(node)) {
      if (FORBIDDEN_GLOBALS.has(node.text)) refuse(node, `'${node.text}' is not allowed in a test`);
      else if (NODE_GLOBALS.has(node.text) && !isMemberName(node)) {
        if (!ALLOWED_GLOBALS.has(node.text)) refuse(node, `the built-in '${node.text}' is not allowed in a test`);
        // Playwright runs in the same process and would get the replacement.
        else if (isAssigned(node)) refuse(node, `do not assign to the built-in '${node.text}'`);
      }
      const { parent } = node;
      const declares = (ts.isVariableDeclaration(parent) || ts.isParameter(parent) || ts.isFunctionLike(parent) || ts.isClassLike(parent)
        || ts.isBindingElement(parent)) && parent.name === node && !isMemberName(node);
      const renames = ts.isImportSpecifier(parent) && parent.propertyName !== undefined && parent.name === node;
      if ((declares || renames) && ['expect', 'test', 'testsFrom'].includes(node.text) && !isTestsFrom(node.parent, file)) {
        refuse(node, `do not declare your own '${node.text}'`);
      }
      const isName = (ts.isPropertyAccessExpression(node.parent) || ts.isPropertyAssignment(node.parent)) && node.parent.name === node;
      // Another file name could make testsFrom() read a file outside tests/params/.
      if (node.text === 'testsFrom' && !isName && !ts.isImportSpecifier(node.parent) && !isTestsFrom(node.parent.parent, file)) {
        refuse(node, `testsFrom may only be used once, as const test = testsFrom('${paramsName(file)}');`);
      }
      // Under another name, or deeper in the file, a test would escape the checks below.
      if (node.text === 'test' && !isName && !ts.isImportSpecifier(node.parent) && !isTestsFrom(node.parent, file)) {
        const member = ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node ? node.parent : undefined;
        const callee = member ?? node;
        const call = parentCall(callee);
        const atTop = call?.expression === callee && ts.isExpressionStatement(call.parent) && ts.isSourceFile(call.parent.parent);
        if (member && member.name.text !== 'each') refuse(node, `${member.getText()} is not allowed`);
        else if (!atTop) refuse(node, "'test' may only be used as test('name', ...) and test.each('name', ...), at the top of the file");
      }
    }
    if (ts.isPropertyAccessExpression(node)) checkMember(node, node.name.text);
    if ((ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) && isAssigned(node)) {
      refuse(node, `do not assign to ${node.getText()}; it could replace a built-in function`);
    }
    if (ts.isComputedPropertyName(node) && !ts.isBindingElement(node.parent)) refuse(node, 'computed property names are not allowed');
    if ((ts.isPropertyAssignment(node) || ts.isMethodDeclaration(node)) && ts.isStringLiteralLike(node.name) && FORBIDDEN_GLOBALS.has(node.name.text)) {
      refuse(node, `'${node.name.text}' is not allowed in a test`);
    }
    // `static name = ...` would choose which JSON file a page object reads.
    if (node.kind === ts.SyntaxKind.StaticKeyword) refuse(node, 'static members are not allowed');
    if (ts.isElementAccessExpression(node)) {
      const key = node.argumentExpression;
      if (ts.isStringLiteralLike(key)) checkMember(node, key.text);
      else if (!ts.isNumericLiteral(key)) refuse(node, `[${key.getText()}] is not allowed; write the property name, or use .at(i) for an index`);
    }
    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
      const key = node.propertyName ?? node.name;
      if (ts.isIdentifier(key) || ts.isStringLiteralLike(key)) checkMember(node, key.text);
      else if (!ts.isNumericLiteral(key)) refuse(node, 'computed names are not allowed when destructuring');
    }
    if (ts.isObjectLiteralExpression(node) && isAssigned(node)) {
      refuse(node, 'destructure with const { ... } = x, not into existing variables');
    }
  });
  return problems;
}

/** The rules of skills/test-design-standard and skills/page-objects, enforced on both files of a test. */
export function checkConventions({ code, params }: TestFiles, file: string): string[] {
  const tier = file.split('/')[1] as Tier;
  const source = parse(code);
  const problems: string[] = [];
  const at = (node: ts.Node): string => `line ${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;

  for (const statement of source.statements) {
    if (ts.isImportDeclaration(statement)) {
      const from = (statement.moduleSpecifier as ts.StringLiteral).text;
      if (from !== '../cases' && !/^\.\.\/\.\.\/src\/[\w/]+$/.test(from)) {
        problems.push(`${at(statement)}: import from '${from}' is not allowed; use '../cases' or '../../src/...'`);
      }
      continue;
    }
    if (ts.isVariableStatement(statement) && statement.declarationList.declarations.every((d) => isTestsFrom(d, file))) continue;
    if (declaredTests(source).some(({ call }) => call.parent === statement)) continue;
    problems.push(`${at(statement)}: a test file has only imports, const test = testsFrom('${paramsName(file)}'), and tests; put helpers in src/ and values in the YAML file`);
  }
  if (!source.statements.some((s) => ts.isVariableStatement(s) && isTestsFrom(s.declarationList.declarations[0], file))) {
    problems.push(`the file needs: const test = testsFrom('${paramsName(file)}');`);
  }

  problems.push(...checkSafety(source, file, at));

  walk(source, (node) => {
    if (ts.isNewExpression(node) && tier !== 'unit' && /Page$/.test(node.expression.getText())) {
      problems.push(`${at(node)}: do not construct ${node.expression.getText()}; get it from a fixture or a navigation method`);
    }
    if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) problems.push(`${at(node)}: no interfaces or types in a test file`);
    if (ts.isIfStatement(node) || ts.isSwitchStatement(node)) {
      problems.push(`${at(node)}: no if/switch in a test; move the logic to a page-object method, or write two tests`);
    }
    if (ts.isIterationStatement(node, false)) problems.push(`${at(node)}: no loops in a test file; list the cases in the YAML file and use test.each`);
    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;
    if (callee.kind === ts.SyntaxKind.ImportKeyword) problems.push(`${at(node)}: dynamic import is not allowed`);
    if (!ts.isPropertyAccessExpression(callee)) return;
    const method = callee.name.text;
    if (method === 'forEach') problems.push(`${at(node)}: no loops in a test file; list the cases in the YAML file and use test.each`);
    if (SELECTOR_METHODS.test(method) && tier !== 'unit') {
      problems.push(`${at(node)}: raw selector ${method}(); use a page-object getter or method`);
    }
  });

  const read = readParams(params);
  const yaml = `tests/params/${paramsName(file)}`;
  problems.push(...read.problems.map((p) => `${yaml}: ${p}`));
  const tests = declaredTests(source);
  if (tests.length === 0) problems.push('the file has no tests');
  const seen = new Set<string>();
  for (const { name, each, call } of tests) {
    const where = `${at(call)}: ${name || 'test'}`;
    if (!NAME.test(name)) problems.push(`${where}: the name must be plain words in quotes, without ':', e.g. 'invalid login'`);
    if (seen.has(name)) problems.push(`${where}: duplicate test name`);
    seen.add(name);
    const body = call.arguments[1];
    // A second parameter would be Playwright's TestInfo, which can attach files and skip the test.
    const parameter = body && ts.isArrowFunction(body) ? body.parameters.at(0) : undefined;
    if (!body || !ts.isArrowFunction(body) || call.arguments.length !== 2 || body.parameters.length > 1
      || (parameter && (parameter.dotDotDotToken || !ts.isObjectBindingPattern(parameter.name) || parameter.name.elements.some((e) => e.dotDotDotToken)))) {
      problems.push(`${where}: write the test as async ({ fixtures, data }) => { ... }, with no other parameters`);
      continue;
    }
    if (calls(body, 'expect').length === 0) problems.push(`${where}: asserts nothing (no expect)`);
    if (read.problems.length > 0) continue;
    const part = read.parts.find((p) => p.name === name);
    if (!part) problems.push(`${where}: ${yaml} has no '${name}'`);
    else problems.push(...checkValues(part, each, body, where, at));
  }
  for (const { name } of read.parts) if (!seen.has(name)) problems.push(`${yaml}: '${name}' has no test with that name`);
  return problems;
}

/** The values of one test fit its code: a rule, named cases, and exactly the fields that the test reads. */
function checkValues(part: Part, each: boolean, body: ts.ArrowFunction, where: string, at: (node: ts.Node) => string): string[] {
  const problems: string[] = [];
  if (!part.rule) problems.push(`${where}: its values need a comment directly above the name: # Rule: what the test proves`);

  const used = new Set<string>();
  walk(body, (node) => {
    if (!ts.isIdentifier(node) || node.text !== 'data') return;
    const { parent } = node;
    if (ts.isBindingElement(parent) && parent.parent.parent === body.parameters[0] && !parent.propertyName && !parent.initializer) return;
    if (isMemberName(node) && !ts.isBindingElement(parent)) return;
    if (ts.isPropertyAccessExpression(parent) && parent.expression === node) used.add(parent.name.text);
    else problems.push(`${at(node)}: use the values one by one, as data.name`);
  });

  if (part.values !== null && !isFields(part.values)) return [...problems, `${where}: its values must be written as name: value`];
  if (each) {
    const entries = Object.entries(part.values ?? {});
    if (entries.length === 0) problems.push(`${where}: has no cases`);
    for (const [id, one] of entries) {
      if (!NAME.test(id)) problems.push(`${where}: the case name '${id}' must be plain words, without ':'`);
      if (!isFields(one)) problems.push(`${where}: the case '${id}' needs its values as name: value; for a test with one case use test(...)`);
    }
  }
  for (const [id, fields] of casesOf(each, part)) {
    const label = id ? `${where}: the case '${id}'` : `${where}: the YAML`;
    for (const field of used) if (!Object.hasOwn(fields, field)) problems.push(`${label} has no '${field}', which the test reads as data.${field}`);
    for (const field of Object.keys(fields)) if (!used.has(field)) problems.push(`${label} has '${field}', which the test never uses`);
  }
  return problems;
}

/** The files implement every test and case the planner asked for. */
export function checkMatchesPlan(files: TestFiles, plan: TestPlan): string[] {
  const outline = outlineTests(files);
  const problems: string[] = [];
  for (const planned of plan.tests) {
    const actual = outline.find((t) => t.name === planned.name);
    if (!actual) {
      problems.push(`the planned test '${planned.name}' is missing`);
      continue;
    }
    // A plan with one case may be written as test(...), which doesn't name it.
    if (!actual.cases && planned.cases.length === 1) continue;
    for (const c of planned.cases) {
      if (!actual.cases?.includes(c.id)) problems.push(`${planned.name}: the planned case '${c.id}' is missing`);
    }
  }
  return problems;
}

const LOOSE_MATCHERS = /^(toContain\w*|toMatch\w*|toBeTruthy|toBeFalsy|toBeDefined|toBeAttached)$/;

function assertionProfile(code: string): { expects: number; loose: number } {
  const source = parse(code);
  let loose = 0;
  walk(source, (n) => {
    if (ts.isPropertyAccessExpression(n) && LOOSE_MATCHERS.test(n.name.text)) loose += 1;
  });
  return { expects: calls(source, 'expect').length, loose };
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** A change must not drop tests or cases, rewrite a test's rule, or weaken assertions, to get to green. */
export function checkNotWeakened(before: TestFiles, after: TestFiles): string[] {
  const problems: string[] = [];
  const now = testParts(after);
  for (const [name, old] of testParts(before)) {
    const current = now.get(name);
    if (!current) {
      problems.push(`the existing test '${name}' was removed or renamed`);
      continue;
    }
    if (old.part?.rule !== current.part?.rule) problems.push(`${name}: its rule was changed`);
    const cases = casesOf(current.each, current.part);
    for (const [id, values] of casesOf(old.each, old.part)) {
      if (old.each && !cases.has(id)) problems.push(`${name}: the existing case '${id}' was removed`);
      // A test with one case may become a test.each, when its values stay as one of the cases.
      if (!old.each && current.each && ![...cases.values()].some((v) => same(v, values))) problems.push(`${name}: its existing values were removed`);
    }
  }
  const [a, b] = [assertionProfile(before.code), assertionProfile(after.code)];
  if (b.expects < a.expects) problems.push(`assertions were removed (${a.expects} expect calls before, ${b.expects} now)`);
  // Compare loose matchers only when no assertions were added, so new tests may use them.
  if (b.expects === a.expects && b.loose > a.loose) problems.push('an exact assertion was loosened to a partial one');
  return problems;
}

/** Each test's code together with its part of the YAML file. */
function testParts({ code, params }: TestFiles): Map<string, DeclaredTest & { part?: Part }> {
  const { parts } = readParams(params);
  return new Map(declaredTests(parse(code)).map((t) => [t.name, { ...t, part: parts.find((p) => p.name === t.name) }]));
}

/** A fix for one test must leave every other test, and its values, exactly as they were. */
export function checkOnlyChanges(before: TestFiles, after: TestFiles, name: string): string[] {
  const [old, now] = [testParts(before), testParts(after)];
  const written = (t: (DeclaredTest & { part?: Part }) | undefined): string => `${t?.call.getText()}\n${t?.part?.text}`;
  return [
    ...[...old].filter(([n, t]) => n !== name && written(now.get(n)) !== written(t)).map(([n]) => `${n} was changed; change only ${name}`),
    ...[...now.keys()].filter((n) => !old.has(n)).map((n) => `${n} was added; change only ${name}`),
  ];
}

/** `expect(x).toBe(1)` with whitespace collapsed, for each assertion in a test. */
function assertions(test: ts.CallExpression): string[] {
  return calls(test, 'expect').map((c) => {
    let node: ts.Node = c;
    while (ts.isPropertyAccessExpression(node.parent) || ts.isCallExpression(node.parent) && node.parent.expression === node) node = node.parent;
    return node.getText().replace(/\s+/g, ' ');
  });
}

const show = (value: unknown): string => (value === undefined ? '(none)' : JSON.stringify(value));

/**
 * Assertions and values of existing tests that differ. Not an error, because fixing a wrong
 * expectation is legitimate, but it can also hide a real bug, so it is always shown to a person.
 */
export function expectationChanges(before: TestFiles, after: TestFiles): string[] {
  const now = testParts(after);
  const changes: string[] = [];
  for (const [name, old] of testParts(before)) {
    const current = now.get(name);
    if (!current) continue;
    const [a, b] = [assertions(old.call), assertions(current.call)];
    const gone = a.filter((x) => !b.includes(x));
    const added = b.filter((x) => !a.includes(x));
    gone.forEach((x, i) => changes.push(`${name}: ${x}  →  ${added[i] ?? '(removed)'}`));

    const cases = casesOf(current.each, current.part);
    for (const [id, values] of casesOf(old.each, old.part)) {
      const others = cases.get(id);
      if (!others) continue;
      for (const field of new Set([...Object.keys(values), ...Object.keys(others)])) {
        if (!same(values[field], others[field])) changes.push(`${id ? `${name}: ${id}` : name}: ${field}: ${show(values[field])}  →  ${show(others[field])}`);
      }
    }
  }
  return changes;
}

/** Type errors in the candidate, checked in memory as if it were already at `file`. */
export function checkTypes(root: string, file: string, code: string): string[] {
  const configPath = path.join(root, 'tsconfig.json');
  const { config } = ts.readConfigFile(configPath, ts.sys.readFile);
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, root);
  const target = path.join(root, file);
  const host = ts.createCompilerHost(options, true);
  const isTarget = (name: string): boolean => path.resolve(name) === target;
  const { getSourceFile, readFile, fileExists } = host;
  host.fileExists = (name) => isTarget(name) || fileExists.call(host, name);
  host.readFile = (name) => (isTarget(name) ? code : readFile.call(host, name));
  host.getSourceFile = (name, languageVersion, ...rest) =>
    isTarget(name)
      ? ts.createSourceFile(name, code, languageVersion, true)
      : getSourceFile.call(host, name, languageVersion, ...rest);

  const program = ts.createProgram([target], options, host);
  const source = program.getSourceFile(target);
  return [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)].map((d) => {
    const line = d.start === undefined ? '?' : (d.file?.getLineAndCharacterOfPosition(d.start).line ?? 0) + 1;
    return `line ${line}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')} (TS${d.code})`;
  });
}
