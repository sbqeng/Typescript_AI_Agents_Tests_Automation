import { describe, expect, it } from 'vitest';
import { exitCodeFor } from '../agents/orchestrator/exit_code';

describe('exit code of npm run agent', () => {
  it.each(['passed', 'already_covered', 'needs_input'])('is 0 for %s', (status) => {
    expect(exitCodeFor(status)).toBe(0);
  });

  it.each(['failed', 'app_bug', 'diagnosed', 'undecided', 'blocked', 'invalid_plan', 'rejected', 'environment', 'not_allowed'])('is 1 for %s', (status) => {
    expect(exitCodeFor(status)).toBe(1);
  });
});
