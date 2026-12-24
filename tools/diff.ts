import { diff } from 'node:util';

const CONTEXT = 2;

/** The changed lines between two texts, `-`/`+` prefixed, with a little context around them. */
export function lineDiff(before: string, after: string): string {
  // util.diff marks a line found only in its first argument with 1, and only in its second with -1.
  const lines = diff(before.split('\n'), after.split('\n')) as [number, string][];
  const near = (i: number): boolean => lines.slice(Math.max(0, i - CONTEXT), i + CONTEXT + 1).some(([op]) => op !== 0);
  const out: string[] = [];
  let skipped = false;
  lines.forEach(([op, text], i) => {
    if (!near(i)) {
      skipped = true;
      return;
    }
    if (skipped && out.length) out.push('  ...');
    skipped = false;
    out.push(`${op === 1 ? '-' : op === -1 ? '+' : ' '} ${text}`);
  });
  return out.join('\n');
}
