import { spawn } from 'node:child_process';
import path from 'node:path';
import type { LanguageModel } from 'ai';

type ModelV4 = Extract<LanguageModel, { specificationVersion: 'v4' }>;
type CallOptions = Parameters<ModelV4['doGenerate']>[0];

export interface ClaudeCodeOptions {
  /** A Claude Code model name or alias, e.g. `sonnet`. */
  model: string;
  root: string;
  timeoutMs: number;
  /** The most turns for an agent that reads files, its answer included. */
  maxTurns: number;
  /** The Claude Code executable; replaced in tests. */
  command?: string;
}

/** The fields used from the JSON that `claude -p --output-format json` prints. */
interface CliResult {
  is_error: boolean;
  subtype: string;
  result?: string;
  structured_output?: unknown;
  usage?: {
    input_tokens?: number;
    cache_creation_input_tokens?: number;
    cache_read_input_tokens?: number;
    output_tokens?: number;
  };
}

/**
 * A model that answers through the installed Claude Code CLI, using its login, so a Claude
 * subscription is enough and no API key is needed.
 *
 * One call is one `claude -p` process. Claude Code runs its own tool loop, so an agent that offers
 * tools gets Claude Code's read-only file tools instead, confined to src/ and tests/. Your personal
 * Claude Code settings, hooks, MCP servers and CLAUDE.md are not loaded.
 */
export function claudeCodeModel({ model, root, timeoutMs, maxTurns, command = 'claude' }: ClaudeCodeOptions): LanguageModel {
  const claude: ModelV4 = {
    specificationVersion: 'v4',
    provider: 'claude-code',
    modelId: model,
    supportedUrls: {},

    async doGenerate(options) {
      const { system, prompt } = readPrompt(options);
      const canRead = Boolean(options.tools?.length);
      const schema = options.responseFormat?.type === 'json' ? options.responseFormat.schema : undefined;
      const args = [
        '-p',
        '--output-format', 'json',
        '--no-session-persistence',
        '--safe-mode',
        '--restricted',
        '--strict-mcp-config',
        '--model', model,
        '--tools', canRead ? 'Read,Grep,Glob' : '',
        '--system-prompt', canRead ? `${system}\n\n${readingRules(root, maxTurns)}` : system,
        ...(canRead ? ['--max-turns', String(maxTurns)] : []),
        ...(schema ? ['--json-schema', JSON.stringify(schema)] : []),
        '--add-dir', path.join(root, 'tests'),
      ];
      const answer = await runClaude({ command, args, prompt, cwd: path.join(root, 'src'), timeoutMs, signal: options.abortSignal });

      const text = answer.structured_output === undefined ? (answer.result ?? '') : JSON.stringify(answer.structured_output);
      const { input_tokens = 0, cache_creation_input_tokens = 0, cache_read_input_tokens = 0, output_tokens = 0 } = answer.usage ?? {};
      return {
        content: [{ type: 'text', text }],
        finishReason: { unified: 'stop', raw: answer.subtype },
        usage: {
          inputTokens: {
            total: input_tokens + cache_creation_input_tokens + cache_read_input_tokens,
            noCache: input_tokens,
            cacheRead: cache_read_input_tokens,
            cacheWrite: cache_creation_input_tokens,
          },
          outputTokens: { total: output_tokens, text: undefined, reasoning: undefined },
        },
        warnings: [],
      };
    },

    async doStream() {
      throw new Error('The claude-code model does not support streaming.');
    },
  };
  return claude;
}

/** Each turn sends everything read so far again, so turns are what makes a call expensive. */
const readingRules = (root: string, maxTurns: number): string =>
  [
    `The repo root is ${root}. Read files by their absolute path.`,
    'Read only what your answer depends on, never what is already in this prompt, and read several files in one turn.',
    `You have ${maxTurns} turns in all, your answer included. Without an answer by then, the call is wasted.`,
  ].join('\n');

function readPrompt({ prompt }: CallOptions): { system: string; prompt: string } {
  const system: string[] = [];
  const user: string[] = [];
  for (const message of prompt) {
    if (message.role === 'system') system.push(message.content);
    else if (message.role === 'user') user.push(...message.content.map((part) => (part.type === 'text' ? part.text : '')));
    else throw new Error(`The claude-code model can't continue a conversation (got a "${message.role}" message).`);
  }
  return { system: system.join('\n\n'), prompt: user.join('\n\n') };
}

interface RunOptions {
  command: string;
  args: string[];
  prompt: string;
  cwd: string;
  timeoutMs: number;
  signal?: AbortSignal;
}

function runClaude({ command, args, prompt, cwd, timeoutMs, signal }: RunOptions): Promise<CliResult> {
  // With an API key in the environment, Claude Code would bill it instead of using the subscription.
  const { ANTHROPIC_API_KEY: _key, ANTHROPIC_AUTH_TOKEN: _token, CLAUDECODE: _nested, ...env } = process.env;
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, timeout: timeoutMs, signal });
    let stdout = '';
    let stderr = '';
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => (stdout += chunk));
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => (stderr += chunk));
    child.on('error', (error: NodeJS.ErrnoException) => {
      reject(error.code === 'ENOENT' ? new Error('Claude Code is not installed: the "claude" command was not found.') : error);
    });
    child.on('close', (code, killedBy) => {
      if (killedBy) return reject(new Error(`Claude Code was stopped (${killedBy}); the limit is ${timeoutMs / 60_000} minutes per call.`));
      let answer: CliResult;
      try {
        answer = JSON.parse(stdout) as CliResult;
      } catch {
        return reject(new Error(`Claude Code failed (exit ${code}): ${(stderr || stdout).trim() || 'no output'}`));
      }
      // Out of turns: an unreadable answer, which the orchestrator counts as one failed attempt.
      if (answer.subtype === 'error_max_turns') return resolve({ ...answer, structured_output: undefined, result: '(no answer: out of turns)' });
      // Not signed in, usage limit reached, unknown model: Claude Code explains it in `result`.
      if (answer.is_error) return reject(new Error(`Claude Code: ${answer.result || answer.subtype}`));
      resolve(answer);
    });
    // The process may exit before reading its input; 'close' reports why.
    child.stdin.on('error', () => {});
    child.stdin.end(prompt);
  });
}
