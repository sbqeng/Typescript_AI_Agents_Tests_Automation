import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { outlineTests } from './checks';
import { readTestFiles } from './test_files';

/**
 * Text indexes of the library and the existing tests, read from the real source with the
 * TypeScript parser (never by importing it), so what the agents are told is never stale.
 */

const LIBRARY_DIRS = ['src/pages', 'src/data', 'src/utils', 'src/api'];

function firstDocLine(node: ts.Node): string {
  const doc = ts.getJSDocCommentsAndTags(node).find(ts.isJSDoc);
  const text = ts.getTextOfJSDocComment(doc?.comment);
  return text ? ` — ${text.split('\n')[0].trim()}` : '';
}

function signature(node: ts.SignatureDeclarationBase, source: ts.SourceFile): string {
  const params = node.parameters.map((p) => p.getText(source)).join(', ');
  return `(${params})${node.type ? `: ${node.type.getText(source)}` : ''}`;
}

const isHidden = (node: ts.Node): boolean =>
  ts.canHaveModifiers(node) &&
  !!ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ProtectedKeyword || m.kind === ts.SyntaxKind.PrivateKeyword);

function describeClass(node: ts.ClassDeclaration, source: ts.SourceFile): string[] {
  const parent = node.heritageClauses?.[0]?.types[0]?.getText(source);
  const lines = [`- class \`${node.name?.text}\`${parent ? ` extends \`${parent}\`` : ''}${firstDocLine(node)}`];
  const getters = node.members.filter(ts.isGetAccessor);
  const locators = getters.filter((g) => g.type?.getText(source) === 'Locator').map((g) => `\`${g.name.getText(source)}\``);
  if (locators.length) lines.push(`  - Locator getters: ${locators.join(', ')}`);
  for (const g of getters.filter((other) => other.type?.getText(source) !== 'Locator')) {
    lines.push(`  - \`${g.name.getText(source)}${g.type ? `: ${g.type.getText(source)}` : ''}\`${firstDocLine(g)}`);
  }
  for (const member of node.members) {
    if (ts.isMethodDeclaration(member) && !isHidden(member)) {
      lines.push(`  - \`${member.name.getText(source)}${signature(member, source)}\`${firstDocLine(member)}`);
    }
  }
  return lines;
}

function describeModule(source: ts.SourceFile): string[] {
  const lines: string[] = [];
  for (const node of source.statements) {
    const exported = ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    if (!exported) continue;
    if (ts.isClassDeclaration(node)) {
      lines.push(...describeClass(node, source));
    } else if (ts.isFunctionDeclaration(node)) {
      lines.push(`- \`${node.name?.text}${signature(node, source)}\`${firstDocLine(node)}`);
    } else if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node)) {
      lines.push(`- type \`${node.getText(source).replace(/^export /, '').replace(/\s+/g, ' ')}\``);
    } else if (ts.isVariableStatement(node)) {
      for (const d of node.declarationList.declarations) {
        const type = d.type ? `: ${d.type.getText(source)}` : '';
        const value = d.initializer && !ts.isArrowFunction(d.initializer) ? ` = ${d.initializer.getText(source)}` : '';
        lines.push(`- \`${d.name.getText(source)}${type}${value}\`${firstDocLine(node)}`);
      }
    }
  }
  return lines;
}

const parse = (file: string): ts.SourceFile =>
  ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);

/** Every page object, data, util and API export, plus the test fixtures. */
export function libraryIndex(root: string): string {
  const sections: string[] = [];
  for (const dir of LIBRARY_DIRS) {
    for (const name of fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.ts')).sort()) {
      const lines = describeModule(parse(path.join(root, dir, name)));
      sections.push(`### from '../../${dir}/${name.replace(/\.ts$/, '')}'\n${lines.join('\n')}`);
    }
  }

  const fixtures = parse(path.join(root, 'tests/fixtures.ts'));
  const declaration = fixtures.statements.find((s) => ts.isInterfaceDeclaration(s) && s.name.text === 'Fixtures');
  const members = declaration && ts.isInterfaceDeclaration(declaration) ? declaration.members : [];
  sections.push(
    `### Fixtures (destructure them in the test function)\n${members
      .map((m) => `- \`${m.getText(fixtures).replace(/;$/, '')}\`${firstDocLine(m)}`)
      .join('\n')}\n- \`data\` — The values of the case that is running, from the YAML file: \`data.username\``,
  );
  return sections.join('\n\n');
}

/** The public methods and getters of every class in the library, inherited ones included. */
function classMembers(root: string): Map<string, Set<string>> {
  const own = new Map<string, { parent?: string; members: string[] }>();
  for (const dir of LIBRARY_DIRS) {
    for (const name of fs.readdirSync(path.join(root, dir)).filter((f) => f.endsWith('.ts'))) {
      const source = parse(path.join(root, dir, name));
      for (const node of source.statements.filter(ts.isClassDeclaration)) {
        if (!node.name) continue;
        const members = node.members
          .filter((m) => (ts.isMethodDeclaration(m) || ts.isGetAccessor(m)) && !isHidden(m))
          .map((m) => m.name?.getText(source) ?? '');
        own.set(node.name.text, { parent: node.heritageClauses?.[0]?.types[0]?.expression.getText(source), members });
      }
    }
  }
  const all = new Map<string, Set<string>>();
  for (const name of own.keys()) {
    const members = new Set<string>();
    for (let c = own.get(name), depth = 0; c && depth < 10; c = c.parent ? own.get(c.parent) : undefined, depth += 1) {
      c.members.forEach((m) => members.add(m));
    }
    all.set(name, members);
  }
  return all;
}

/**
 * The entries of a plan's missingApi that already exist. An entry is checked only when it has the
 * `ClassName.member` form the page-objects skill asks for; a description in words can't be.
 */
export function alreadyInLibrary(root: string, entries: string[]): string[] {
  const classes = classMembers(root);
  return entries.filter((entry) => {
    const match = entry.trim().match(/^([A-Z]\w*)\.(\w+)(?:\(.*\))?$/);
    return !!match && !!classes.get(match[1])?.has(match[2]);
  });
}

export function listTestFiles(root: string): string[] {
  return ['unit', 'api', 'e2e'].flatMap((tier) => {
    const dir = path.join(root, 'tests', tier);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter((f) => /^test_\w+\.ts$/.test(f)).sort().map((f) => `tests/${tier}/${f}`);
  });
}

/** What is already tested, so the planner extends instead of duplicating. */
export function testsOutline(root: string): string {
  return listTestFiles(root)
    .map((file) => {
      const tests = outlineTests(readTestFiles(root, file)!).map((t) => `  - ${t.name}${t.cases ? ` [${t.cases.join(', ')}]` : ''}`);
      return `- ${file}\n${tests.join('\n')}`;
    })
    .join('\n');
}
