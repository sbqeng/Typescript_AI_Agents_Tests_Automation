import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { outlineTests } from './checks';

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
  const getters = node.members.filter(ts.isGetAccessor).map((g) => `\`${g.name.getText(source)}\``);
  if (getters.length) lines.push(`  - Locator getters: ${getters.join(', ')}`);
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
      .join('\n')}`,
  );
  return sections.join('\n\n');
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
      const outline = outlineTests(fs.readFileSync(path.join(root, file), 'utf8'));
      const tests = outline.tests.map((t) => `  - ${t.describe} › ${t.name} [${t.ids.join(', ')}]`);
      return `- ${file}\n${tests.join('\n')}`;
    })
    .join('\n');
}
