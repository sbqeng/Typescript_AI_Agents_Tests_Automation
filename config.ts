import fs from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { LanguageModel } from 'ai';
import { claudeCodeModel } from './tools/claude_code_model';

export type Role = 'planner' | 'executor' | 'debugger' | 'verifier';
export const ROLES: Role[] = ['planner', 'executor', 'debugger', 'verifier'];

/** Model specs are `<provider>:<model>`, e.g. `claude-code:sonnet` or `ollama:qwen3.5-16k`. */
export const DEFAULT_CLOUD_MODEL = 'claude-code:sonnet';
export const DEFAULT_LOCAL_MODEL = 'ollama:qwen3.5-16k';

/** Enforced by the orchestrator in code, so they hold whatever a model answers. */
export const LIMITS = {
  /** Attempts for the planner to produce a valid plan. */
  planAttempts: 2,
  /** Attempts for the executor to produce a file that passes the checks. */
  writeAttempts: 3,
  /** Reruns, without a model, of a failing test that the plan doesn't touch, to see whether it fails every time. */
  flakyReruns: 3,
  /** Debugger rounds after the first failing run. */
  debugAttempts: 3,
  /** `npm run debug`: attempts for the executor to write one approved fix. */
  fixWriteAttempts: 2,
  /** Turns (rounds of reading files + the answer) in one agent call. */
  agentSteps: 8,
  maxOutputTokens: 16_000,
  /** One `claude -p` call, which includes the files the agent chooses to read. */
  claudeCodeTimeoutMs: 10 * 60_000,
  testRunTimeoutMs: 10 * 60_000,
};

/** SANDBOX from the shell, or else from .env. Reads only that name, so a test never gets the keys in .env. */
export function sandboxSetting(root: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  const file = path.join(root, '.env');
  return env.SANDBOX ?? (fs.existsSync(file) ? parseEnv(fs.readFileSync(file, 'utf8')).SANDBOX : undefined);
}

/** Where tests run: in the sandbox (sandbox/README.md), unless SANDBOX=off says on this machine. */
export function sandboxMode(env: NodeJS.ProcessEnv = process.env): 'off' | 'docker' {
  const mode = env.SANDBOX || 'docker';
  if (mode !== 'off' && mode !== 'docker') throw new Error(`Unknown SANDBOX "${mode}". Use docker or off.`);
  return mode;
}

/**
 * Which model a role uses, most specific first:
 * AGENT_EXECUTOR_MODEL (per role) > --local > AGENT_MODEL (all roles) > the cloud default.
 */
export function modelSpec(role: Role, options: { local?: boolean } = {}, env: NodeJS.ProcessEnv = process.env): string {
  const perRole = env[`AGENT_${role.toUpperCase()}_MODEL`];
  return perRole || (options.local ? DEFAULT_LOCAL_MODEL : env.AGENT_MODEL || DEFAULT_CLOUD_MODEL);
}

export function makeModel(spec: string, env: NodeJS.ProcessEnv = process.env): LanguageModel {
  const separator = spec.indexOf(':');
  const provider = spec.slice(0, separator);
  const model = spec.slice(separator + 1); // may itself contain ':', e.g. ollama:qwen3.5:2b

  if (separator > 0 && model) {
    if (provider === 'claude-code') {
      return claudeCodeModel({ model, root: __dirname, timeoutMs: LIMITS.claudeCodeTimeoutMs, maxTurns: LIMITS.agentSteps });
    }
    if (provider === 'anthropic') {
      if (!env.ANTHROPIC_API_KEY) {
        throw new Error(
          `The model "${spec}" needs ANTHROPIC_API_KEY. Put it in a .env file at the repo root, or use claude-code:<model> with a Claude subscription.`,
        );
      }
      return createAnthropic({ apiKey: env.ANTHROPIC_API_KEY })(model);
    }
    if (provider === 'ollama') {
      return createOpenAICompatible({
        name: 'ollama',
        baseURL: env.OLLAMA_BASE_URL || 'http://localhost:11434/v1',
        supportsStructuredOutputs: true,
      }).chatModel(model);
    }
  }
  throw new Error(`Unknown model "${spec}". Use claude-code:<model>, anthropic:<model> or ollama:<model>.`);
}
