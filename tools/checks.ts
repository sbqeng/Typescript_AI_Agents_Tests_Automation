import path from 'node:path';
import ts from 'typescript';
import type { TestPlan } from '../agents/planner';

/**
 * Deterministic checks a generated test must pass BEFORE it is written to tests/ or run.
 * Each check returns readable problems, which go back to the agent that wrote the code.
 */

export type Tier = 'unit' | 'api' | 'e2e';

export interface TestOutline {
  describes: string[];
  tests: { describe: string; name: string; ids: string[] }[];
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

const caseIds = (node: ts.Node): string[] =>
  calls(node, 'param').map((c) => leadingText(c.arguments[1])).filter((id) => id !== undefined);

function hasAncestor(node: ts.Node, test: (n: ts.Node) => boolean): boolean {
  for (let n = node.parent; n; n = n.parent) if (test(n)) return true;
  return false;
}

export function outlineTests(code: string): TestOutline {
  const describes = calls(parse(code), 'test.describe');
  return {
    describes: describes.map((d) => leadingText(d.arguments[0]) ?? ''),
    tests: describes.flatMap((d) =>
      calls(d, 'parametrize').map((p) => ({
        describe: leadingText(d.arguments[0]) ?? '',
        name: leadingText(p.arguments[0]) ?? '',
        ids: p.arguments[1] ? caseIds(p.arguments[1]) : [],
      })),
    ),
  };
}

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

/** Code that could run commands, reach other sites or touch files. Aliases are refused too, so it can't be hidden. */
function checkSafety(source: ts.SourceFile, at: (node: ts.Node) => string): string[] {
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
    if (ts.isImportDeclaration(node) && (node.moduleSpecifier as ts.StringLiteral).text === '../fixtures') {
      const names = node.importClause?.namedBindings;
      if (!names || !ts.isNamedImports(names) || node.importClause?.name || names.elements.some((e) => e.propertyName)) {
        refuse(node, "import from '../fixtures' by name, without 'as' or '*'");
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
      if ((declares || renames) && ['expect', 'test'].includes(node.text)) refuse(node, `do not declare your own '${node.text}'`);
      // Under another name, test.use() could set the command that starts the browser.
      const isName = (ts.isPropertyAccessExpression(node.parent) || ts.isPropertyAssignment(node.parent)) && node.parent.name === node;
      if (node.text === 'test' && !isName && !ts.isImportSpecifier(node.parent)) {
        const member = ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node ? node.parent : undefined;
        const called = ts.isCallExpression(node.parent) || (member && parentCall(member)?.expression === member);
        if (!called) refuse(node, "'test' may only be used as test.describe(...) and test.step(...)");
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

/** The rules of skills/test-design-standard and skills/page-objects, enforced on the syntax tree. */
export function checkConventions(code: string, tier: Tier): string[] {
  const source = parse(code);
  const problems: string[] = [];
  const at = (node: ts.Node): string => `line ${source.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;

  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const from = (statement.moduleSpecifier as ts.StringLiteral).text;
    const typeOnly = !!statement.importClause?.isTypeOnly && from === '@playwright/test';
    if (from !== '../fixtures' && !/^\.\.\/\.\.\/src\/[\w/]+$/.test(from) && !typeOnly) {
      problems.push(`${at(statement)}: import from '${from}' is not allowed; use '../fixtures' or '../../src/...'`);
    }
  }

  problems.push(...checkSafety(source, at));

  walk(source, (node) => {
    if (ts.isNewExpression(node) && tier !== 'unit' && /Page$/.test(node.expression.getText())) {
      problems.push(`${at(node)}: do not construct ${node.expression.getText()}; get it from a fixture or a navigation method`);
    }
    if (!ts.isCallExpression(node)) return;
    const callee = node.expression;
    if (callee.kind === ts.SyntaxKind.ImportKeyword) problems.push(`${at(node)}: dynamic import is not allowed`);
    if (ts.isIdentifier(callee) && callee.text === 'test') {
      problems.push(`${at(node)}: declare tests with parametrize(...), not test(...)`);
    }
    if (!ts.isPropertyAccessExpression(callee)) return;
    const method = callee.name.text;
    if (callee.getText().startsWith('test.') && !['test.describe', 'test.step'].includes(callee.getText())) {
      problems.push(`${at(node)}: ${callee.getText()} is not allowed`);
    }
    if (SELECTOR_METHODS.test(method) && tier !== 'unit') {
      problems.push(`${at(node)}: raw selector ${method}(); use a page-object getter or method`);
    }
  });

  const describes = calls(source, 'test.describe');
  if (describes.length === 0) problems.push('the file has no test.describe block');
  for (const describe of describes) {
    const name = leadingText(describe.arguments[0]) ?? '';
    if (!/^Test[A-Z]\w*$/.test(name)) problems.push(`${at(describe)}: describe name '${name}' must look like 'TestSomething'`);
    if (!new RegExp(`\\btag:\\s*['"]@${tier}['"]`).test(describe.arguments[1]?.getText() ?? '')) {
      problems.push(`${at(describe)}: ${name} must have { tag: '@${tier}' }`);
    }
    const comments = ts.getLeadingCommentRanges(code, describe.getFullStart()) ?? [];
    if (!comments.some((c) => code.slice(c.pos, c.end).startsWith('/**'))) {
      problems.push(`${at(describe)}: ${name} needs a /** ... */ comment above it saying what is under test`);
    }
    if (calls(describe, 'parametrize').length === 0) problems.push(`${at(describe)}: ${name} has no parametrize(...) test`);
  }

  const seen = new Set<string>();
  for (const call of calls(source, 'parametrize')) {
    const [nameNode, cases, details, body] = call.arguments;
    const name = leadingText(nameNode) ?? '';
    const where = `${at(call)}: ${name || 'parametrize'}`;
    if (!/^test_[a-z0-9_]+$/.test(name)) problems.push(`${where}: the name must look like 'test_some_rule'`);
    if (seen.has(name)) problems.push(`${where}: duplicate test name`);
    seen.add(name);
    if (!hasAncestor(call, (n) => ts.isCallExpression(n) && n.expression.getText() === 'test.describe')) {
      problems.push(`${where}: must be inside a test.describe block`);
    }
    if (hasAncestor(call, (n) => ts.isIterationStatement(n, false))) {
      problems.push(`${where}: do not loop around tests; list the cases with param(...) or product(...)`);
    }
    if (!details || calls(details, 'doc').length === 0) problems.push(`${where}: needs { annotation: doc('...') }`);
    if (cases && ts.isArrayLiteralExpression(cases)) {
      const ids = caseIds(cases);
      if (cases.elements.length === 0) problems.push(`${where}: has no cases`);
      for (const id of new Set(ids.filter((v, i) => ids.indexOf(v) !== i))) problems.push(`${where}: duplicate case id '${id}'`);
    }
    if (!body) {
      problems.push(`${where}: has no body`);
      continue;
    }
    // A second parameter would be Playwright's TestInfo, which can attach files and skip the test.
    const testFunction = ts.isArrowFunction(body) ? body.body : undefined;
    if (!testFunction || !ts.isArrowFunction(testFunction) || testFunction.parameters.length > 1 || testFunction.parameters.some((q) => q.dotDotDotToken)) {
      problems.push(`${where}: write the body as (values) => async ({ fixtures }) => { ... }, with no other parameters`);
    }
    const steps = calls(body, 'test.step').map((s) => leadingText(s.arguments[0]) ?? '');
    if (steps.length === 0) problems.push(`${where}: the body has no test.step(...)`);
    steps.forEach((title, i) => {
      if (!title.startsWith(`${i + 1}. `)) problems.push(`${where}: step ${i + 1} must start with '${i + 1}. ', found '${title}'`);
    });
    walk(body, (n) => {
      if (ts.isIfStatement(n) || ts.isSwitchStatement(n)) {
        problems.push(`${at(n)}: ${name}: no if/switch in a test body; move the logic to a page-object method or a helper function above test.describe`);
      }
    });
    if (calls(body, 'expect').length === 0) problems.push(`${where}: asserts nothing (no expect)`);
  }
  return problems;
}

/** The file implements every test and case the planner asked for. */
export function checkMatchesPlan(code: string, plan: TestPlan): string[] {
  const outline = outlineTests(code);
  const problems: string[] = [];
  if (!outline.describes.includes(plan.describe)) problems.push(`the planned describe block '${plan.describe}' is missing`);
  for (const planned of plan.tests) {
    const actual = outline.tests.find((t) => t.describe === plan.describe && t.name === planned.name);
    if (!actual) {
      problems.push(`the planned test '${planned.name}' is missing from ${plan.describe}`);
      continue;
    }
    for (const c of planned.cases) {
      if (!actual.ids.includes(c.id)) problems.push(`${planned.name}: the planned case '${c.id}' is missing`);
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

/** A change must not drop tests or cases, or weaken assertions, to get to green. */
export function checkNotWeakened(before: string, after: string): string[] {
  const problems: string[] = [];
  const now = outlineTests(after);
  for (const old of outlineTests(before).tests) {
    const same = now.tests.find((t) => t.describe === old.describe && t.name === old.name);
    if (!same) {
      problems.push(`the existing test ${old.describe} › ${old.name} was removed or renamed`);
      continue;
    }
    for (const id of old.ids) if (!same.ids.includes(id)) problems.push(`${old.name}: the existing case '${id}' was removed`);
  }
  const [a, b] = [assertionProfile(before), assertionProfile(after)];
  if (b.expects < a.expects) problems.push(`assertions were removed (${a.expects} expect calls before, ${b.expects} now)`);
  // Compare loose matchers only when no assertions were added, so new tests may use them.
  if (b.expects === a.expects && b.loose > a.loose) problems.push('an exact assertion was loosened to a partial one');
  return problems;
}

const testCalls = (source: ts.SourceFile): Map<string, ts.CallExpression> =>
  new Map(calls(source, 'parametrize').map((c) => [leadingText(c.arguments[0]) ?? '', c]));

/** A fix for one test must leave every other test in the file exactly as it was. */
export function checkOnlyChanges(before: string, after: string, name: string): string[] {
  const now = testCalls(parse(after));
  const old = testCalls(parse(before));
  return [
    ...[...old].filter(([n, c]) => n !== name && now.get(n)?.getText() !== c.getText()).map(([n]) => `${n} was changed; change only ${name}`),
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

/**
 * Assertions and case data of existing tests that differ. Not an error, because fixing a wrong
 * expectation is legitimate, but it can also hide a real bug, so it is always shown to a person.
 */
export function expectationChanges(before: string, after: string): string[] {
  const now = testCalls(parse(after));
  const changes: string[] = [];
  for (const [name, old] of testCalls(parse(before))) {
    const same = now.get(name);
    if (!same) continue;
    const [a, b] = [assertions(old), assertions(same)];
    const gone = a.filter((x) => !b.includes(x));
    const added = b.filter((x) => !a.includes(x));
    gone.forEach((x, i) => changes.push(`${name}: ${x}  →  ${added[i] ?? '(removed)'}`));

    const params = (t: ts.CallExpression): Map<string, string> =>
      new Map(calls(t, 'param').map((c) => [leadingText(c.arguments[1]) ?? '', c.arguments[0]?.getText().replace(/\s+/g, ' ') ?? '']));
    const values = params(same);
    for (const [id, value] of params(old)) {
      if (values.has(id) && values.get(id) !== value) changes.push(`${name}[${id}]: ${value}  →  ${values.get(id)}`);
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
