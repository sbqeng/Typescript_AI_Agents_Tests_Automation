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

// Nothing a test legitimately needs, and generated code runs on your machine.
const FORBIDDEN_GLOBALS = new Set(['require', 'process', 'eval', 'Function', 'fetch', 'globalThis', 'setTimeout']);
const FORBIDDEN_METHODS = /^(waitForTimeout|\$|\$\$|evaluate|evaluateHandle)$/;
const SELECTOR_METHODS = /^(locator|getBy\w+)$/;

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

  walk(source, (node) => {
    if (ts.isIdentifier(node) && FORBIDDEN_GLOBALS.has(node.text)) {
      problems.push(`${at(node)}: '${node.text}' is not allowed in a test`);
    }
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
    if (FORBIDDEN_METHODS.test(method)) problems.push(`${at(node)}: ${method}() is not allowed in a test`);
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
