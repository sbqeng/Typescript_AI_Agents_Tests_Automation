import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { generateText, Output, tool } from 'ai';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { claudeCodeModel } from '../tools/claude_code_model';

let root: string;

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'claude-code-model-'));
  for (const dir of ['src', 'tests']) fs.mkdirSync(path.join(root, dir));
});
afterEach(() => {
  vi.unstubAllEnvs();
  fs.rmSync(root, { recursive: true, force: true });
});

/** A stand-in for `claude` that records how it was called and prints `output`. */
function model(output: string, timeoutMs = 10_000, before = '') {
  const command = path.join(root, 'fake-claude');
  fs.writeFileSync(command, `#!${process.execPath}
const input = require('fs').readFileSync(0, 'utf8');
require('fs').writeFileSync(${JSON.stringify(path.join(root, 'call.json'))}, JSON.stringify({ args: process.argv.slice(2), input, cwd: process.cwd(), env: process.env }));
${before}
process.stdout.write(${JSON.stringify(output)});
`, { mode: 0o755 });
  return claudeCodeModel({ model: 'sonnet', root, timeoutMs, maxTurns: 8, command });
}
const success = (fields: object): string => JSON.stringify({ is_error: false, subtype: 'success', ...fields });
const call = () => JSON.parse(fs.readFileSync(path.join(root, 'call.json'), 'utf8')) as {
  args: string[]; input: string; cwd: string; env: Record<string, string>;
};
const option = (name: string): string => call().args[call().args.indexOf(name) + 1];

describe('claude-code model', () => {
  it('sends the prompts, returns the answer and counts cached tokens', async () => {
    const usage = { input_tokens: 1, cache_creation_input_tokens: 20, cache_read_input_tokens: 300, output_tokens: 5 };
    const result = await generateText({ model: model(success({ result: 'hello', usage })), instructions: 'be brief', prompt: 'hi' });
    expect(result.text).toBe('hello');
    expect(result.usage).toMatchObject({ inputTokens: 321, outputTokens: 5 });
    expect(call().input).toBe('hi');
    expect(option('--system-prompt')).toBe('be brief');
    expect(option('--tools')).toBe('');
  });

  it('returns structured output for a schema', async () => {
    const { output } = await generateText({
      model: model(success({ result: 'ignored', structured_output: { name: 'x' } })),
      prompt: 'hi',
      output: Output.object({ schema: z.object({ name: z.string() }) }),
    });
    expect(output).toEqual({ name: 'x' });
    expect(JSON.parse(option('--json-schema'))).toMatchObject({ required: ['name'] });
  });

  it('gives an agent with tools read-only access to src and tests only', async () => {
    const tools = { readFile: tool({ inputSchema: z.object({}), execute: async () => '' }) };
    await generateText({ model: model(success({ result: 'ok' })), prompt: 'hi', tools });
    expect(option('--tools')).toBe('Read,Grep,Glob');
    expect(call().args).toContain('--restricted');
    expect(call().cwd).toBe(fs.realpathSync(path.join(root, 'src')));
    expect(option('--add-dir')).toBe(path.join(root, 'tests'));
    expect(option('--max-turns')).toBe('8');
    expect(option('--system-prompt')).toContain('You have 8 turns in all');
  });

  it('treats a call that ran out of turns as an unreadable answer, not a crash', async () => {
    const { text } = await generateText({ model: model(JSON.stringify({ is_error: true, subtype: 'error_max_turns' })), prompt: 'hi' });
    expect(text).toBe('(no answer: out of turns)');
  });

  it('never passes an API key on, so the subscription is used', async () => {
    vi.stubEnv('ANTHROPIC_API_KEY', 'secret');
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', 'secret');
    await generateText({ model: model(success({ result: 'ok' })), prompt: 'hi' });
    expect(Object.values(call().env)).not.toContain('secret');
  });

  it('reports what went wrong', async () => {
    const ask = (m: ReturnType<typeof model>) => generateText({ model: m, prompt: 'hi' });
    await expect(ask(model(JSON.stringify({ is_error: true, subtype: 'success', result: 'usage limit reached' })))).rejects.toThrow('Claude Code: usage limit reached');
    await expect(ask(model('', 10_000, 'console.error("bad option"); process.exit(1);'))).rejects.toThrow('exit 1): bad option');
    await expect(ask(model('', 300, 'setTimeout(() => {}, 5000);'))).rejects.toThrow('was stopped');
    await expect(ask(claudeCodeModel({ model: 'x', root, timeoutMs: 1000, maxTurns: 8, command: 'no-such-claude' }))).rejects.toThrow('not installed');
  });
});
