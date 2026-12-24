import fs from 'node:fs';
import path from 'node:path';
import { tool } from 'ai';
import { z } from 'zod';

const READABLE = ['src', 'tests'];

/** Resolve a repo-relative path, refusing anything outside src/ and tests/ (symlinks included). */
export function readablePath(root: string, relative: string): string {
  const real = fs.realpathSync(path.resolve(root, relative));
  const allowed = READABLE.some((dir) => {
    const base = fs.realpathSync(path.join(root, dir));
    return real === base || real.startsWith(base + path.sep);
  });
  if (!allowed) throw new Error(`"${relative}" is outside src/ and tests/`);
  return real;
}

/** Tools answer with an error string instead of throwing, so the model can read it and react. */
function attempt(read: () => string): string {
  try {
    return read();
  } catch (error) {
    return `Error: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** Read-only tools. No agent can write files or run commands: the orchestrator does both. */
export function readOnlyTools(root: string) {
  return {
    readFile: tool({
      description: 'Read one file under src/ or tests/, e.g. "src/pages/login_page.ts".',
      inputSchema: z.object({ path: z.string() }),
      execute: async (input) => attempt(() => fs.readFileSync(readablePath(root, input.path), 'utf8')),
    }),
    listDir: tool({
      description: 'List one folder under src/ or tests/, e.g. "tests/e2e".',
      inputSchema: z.object({ path: z.string() }),
      execute: async (input) => attempt(() => fs.readdirSync(readablePath(root, input.path)).join('\n')),
    }),
  };
}
