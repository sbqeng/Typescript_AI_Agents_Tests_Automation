import { describe, expect, it } from 'vitest';
import { checks, isAtLeast, output, showCheck, type Check } from '../scripts/setup';

const found = (command: string): string | undefined => (command === 'python3' ? 'Python 3.12.3' : 'ok');
const nothing = (): undefined => undefined;
/** The checks that would stop the setup. */
const stops = (list: Check[]): string[] => list.filter((c) => c.problem && !c.optional).map((c) => c.name);

describe('npm run setup', () => {
  it('is happy when everything is there', () => {
    const list = checks('docker', found, nothing, () => true);
    expect(list.filter((c) => c.problem)).toEqual([]);
    expect(showCheck(list[0])).toBe('✓ Node.js 22 or later');
  });

  it('with Docker, needs git and Docker, and only mentions Python, Chrome and Claude Code', () => {
    const list = checks('docker', nothing, () => 'Docker is not running.', () => false);
    expect(stops(list)).toEqual(['git', 'Docker with Compose']);
    expect(list.filter((c) => c.problem && c.optional).map((c) => c.name)).toEqual(['Python 3.12 or later', 'Google Chrome', 'Claude Code']);
  });

  it('without Docker, needs git, Python and Chrome, and never asks for Docker', () => {
    const docker = (): string => { throw new Error('asked for Docker'); };
    expect(stops(checks('off', nothing, docker, () => false))).toEqual(['git', 'Python 3.12 or later', 'Google Chrome']);
  });

  it.each([
    [{ name: 'git', problem: 'not found' }, '✗ git: not found'],
    [{ name: 'Claude Code', problem: 'not found', optional: 'only for agents' }, '⚠ Claude Code: not found (only for agents)'],
  ])('shows %j', (check, line) => expect(showCheck(check)).toBe(line));

  it.each([
    ['Python 3.12.3', true],
    ['Python 3.9.18', false],
    ['Python 2.99', false],
    ['Python 4.0', true],
    [undefined, false],
  ])('knows whether %s is at least 3.12', (version, expected) => expect(isAtLeast(version, [3, 12])).toBe(expected));

  it('survives a program that is not installed', () => expect(output('no-such-program')).toBeUndefined());
});
