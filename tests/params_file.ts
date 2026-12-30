import { isMap, isScalar, parseDocument, visit } from 'yaml';

/** One test's part of a file in tests/params/. */
export interface Part {
  name: string;
  /** What the test proves: the '# Rule: ...' comment above the name. */
  rule: string;
  /** The values as they are in the file: of one case, or of several cases by name. */
  values: unknown;
  /** The part as it is written, with its comment. */
  text: string;
}

/** The names of tests and cases: words, so that 'test: case' can be read back. */
export const NAME = /^[A-Za-z0-9][\w '’,-]*$/;

/**
 * Read a file of tests/params/. The tests and the agents' checks (tools/checks.ts) both use this, so they
 * can't read the same file differently.
 */
export function readParams(text: string): { parts: Part[]; problems: string[] } {
  const doc = parseDocument(text);
  const problems = [...doc.errors, ...doc.warnings].map((e) => e.message.split('\n')[0]);
  if (problems.length > 0) return { parts: [], problems };
  if (!isMap(doc.contents)) return { parts: [], problems: ['the file must list tests by name'] };
  visit(doc, {
    Alias: () => void problems.push('aliases (*name) are not allowed; write the values out'),
    Node: (_key, node) => {
      if ('anchor' in node && node.anchor) problems.push(`anchors (&${node.anchor}) are not allowed; write the values out`);
      if (node.tag) problems.push(`tags (${node.tag}) are not allowed`);
    },
  });
  if (problems.length > 0) return { parts: [], problems };

  const lines = text.split('\n');
  const starts = doc.contents.items.map(({ key }) => {
    const offset = isScalar(key) ? (key.range?.[0] ?? 0) : 0;
    const line = text.slice(0, offset).split('\n').length - 1;
    let first = line;
    while (first > 0 && lines[first - 1].startsWith('#')) first -= 1;
    return { first, line };
  });
  const values = doc.toJS() as Record<string, unknown>;
  const parts = doc.contents.items.map(({ key }, i) => {
    const { first, line } = starts[i];
    const name = String(isScalar(key) ? key.value : key);
    const comment = lines.slice(first, line).map((l) => l.replace(/^#\s?/, '').trim()).join(' ');
    return {
      name,
      rule: comment.match(/^Rule: (.+)$/)?.[1].trim() ?? '',
      values: values[name],
      text: lines.slice(first, starts[i + 1]?.first).join('\n').trim(),
    };
  });
  return { parts, problems };
}
