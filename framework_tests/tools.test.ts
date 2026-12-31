import path from 'node:path';
import type { JSONReport } from '@playwright/test/reporter';
import { describe, expect, it } from 'vitest';
import { parseTriage } from '../agents/debugger';
import { DEFAULT_CLOUD_MODEL, DEFAULT_LOCAL_MODEL, makeModel, modelSpec } from '../config';
import { checkNotAllowed } from '../tools/claims';
import { readablePath } from '../tools/filesystem';
import { loadSkill } from '../tools/skills';
import { testsOutline } from '../tools/source_index';
import { completeFiles, extractFiles, movedTo } from '../tools/test_files';
import { isEnvironmentFailure, parseReport } from '../tools/test_runner';
import { localUrl, ONLINE_HOST, ONLINE_URL } from '../shop/address';

const ROOT = path.resolve(__dirname, '..');

describe('skills', () => {
  it('fills the page-objects index from the real source', () => {
    const skill = loadSkill(ROOT, 'page-objects');
    expect(skill).toContain('`login(username: string, password: string): Promise<InventoryPage>` — Fill credentials');
    expect(skill).toContain('`logout(): Promise<LoginPage>`');
    expect(skill).toContain('`loggedInInventoryPage: InventoryPage`');
    expect(skill).toContain('`header: SiteHeader`');
    expect(skill).toContain('`data` — The values of the case');
    expect(skill).toContain('randomCheckoutInfo(): CheckoutInfo');
    expect(skill).not.toContain('{{');
    expect(skill).not.toContain('loadLocators');
  });

  it('outlines the existing tests with their case ids', () => {
    expect(testsOutline(ROOT)).toContain('- tests/e2e/test_login.ts\n  - valid login [anna, bob');
  });
});

describe('readablePath', () => {
  it('allows src and tests', () => expect(readablePath(ROOT, 'src/pages/login_page.ts')).toMatch(/login_page\.ts$/));
  it.each(['package.json', '../', 'src/../config.ts', '/etc/passwd'])('refuses %s', (p) => {
    expect(() => readablePath(ROOT, p)).toThrow('outside src/ and tests/');
  });
});

describe('checkNotAllowed', () => {
  it.each([
    'open https://example.com in the same page', 'check the title of example.org', 'open http://localhost:3000',
    `open ${ONLINE_URL}.example.com`, 'open https://www.example.com', 'follow the link to another site', 'run a shell command', 'read ~/.ssh/id_rsa',
    'print the .env values',
  ])('accepts the refusal of "%s"', (goal) => expect(checkNotAllowed(goal)).toEqual([]));

  it.each([
    'log in and check the cart', `log in on ${ONLINE_URL}/`, `open ${ONLINE_HOST}/#/inventory`, `open ${localUrl(8000)}/#/cart`,
    'login with user@example.com shows an error', 'sort by price in inventory_page.ts',
  ])('does not accept the refusal of "%s"', (goal) => expect(checkNotAllowed(goal)).toHaveLength(1));
});

describe('model selection', () => {
  it('defaults to the cloud, and --local switches every role', () => {
    expect(modelSpec('planner', {}, {})).toBe(DEFAULT_CLOUD_MODEL);
    expect(modelSpec('planner', { local: true }, { AGENT_MODEL: 'anthropic:x' })).toBe(DEFAULT_LOCAL_MODEL);
  });
  it('lets one role override the rest', () => {
    const env = { AGENT_MODEL: 'anthropic:a', AGENT_EXECUTOR_MODEL: 'ollama:qwen3.5:2b' };
    expect(modelSpec('executor', { local: true }, env)).toBe('ollama:qwen3.5:2b');
    expect(modelSpec('debugger', {}, env)).toBe('anthropic:a');
  });
  it('needs no API key by default', () => expect(makeModel(DEFAULT_CLOUD_MODEL, {})).toMatchObject({ provider: 'claude-code', modelId: 'sonnet' }));
  it('fails clearly without a key or with an unknown provider', () => {
    expect(() => makeModel('anthropic:x', {})).toThrow('needs ANTHROPIC_API_KEY');
    expect(() => makeModel('gpt', {})).toThrow('Unknown model "gpt"');
  });
});

describe('reading agent answers', () => {
  const current = { code: 'code\n', params: 'params\n' };
  it('takes the last complete block of each file', () => {
    expect(extractFiles('a\n```ts\nold\n```\n```yaml\na: 1\n```\nb\n```ts\nnew\n```')).toEqual({ code: 'new\n', params: 'a: 1\n' });
    expect(extractFiles('```ts\ncut off')).toEqual({});
  });
  it('keeps a file that the answer leaves out, and needs both for a new test', () => {
    expect(completeFiles({ params: 'a: 1\n' }, current)).toEqual({ code: 'code\n', params: 'a: 1\n' });
    expect(completeFiles({ params: 'a: 1\n' })).toBeUndefined();
    expect(completeFiles({}, current)).toBeUndefined();
  });
  it('points a moved test at its own YAML file', () => {
    const moved = movedTo('tests/e2e/test_login.ts', 'tests/e2e/test_debug_1.ts', { code: "// e2e/login.yaml\nconst test = testsFrom('e2e/login.yaml');", params: '' });
    expect(moved.code).toBe("// e2e/login.yaml\nconst test = testsFrom('e2e/debug_1.yaml');");
  });
  it('reads a triage report, with or without markdown emphasis', () => {
    expect(parseTriage('**CATEGORY:** APP_BUG\n**ROOT_CAUSE:** Wrong total', current)).toMatchObject({ category: 'APP_BUG', rootCause: 'Wrong total' });
    expect(parseTriage('CATEGORY: TEST_DEFECT\nROOT_CAUSE: x\nCHANGE: y\n```ts\nnew\n```', current)).toMatchObject({ change: 'y', fix: { code: 'new\n', params: 'params\n' } });
    expect(parseTriage('It looks fine to me', current)).toBeUndefined();
  });
});

describe('test reports', () => {
  const report = (overrides: object): JSONReport => ({ suites: [], errors: [], ...overrides }) as unknown as JSONReport;

  it('counts passes and collects failures without colour codes', () => {
    const run = parseReport(report({
      suites: [{ title: 'f', specs: [], suites: [{ title: 'TestX', specs: [
        { title: 'test_a[1]', tests: [{ status: 'expected', results: [{ status: 'passed', errors: [] }] }] },
        { title: 'test_a[2]', tests: [{ status: 'unexpected', results: [{ status: 'failed', errors: [{ message: '\u001b[31mboom\u001b[0m' }] }] }] },
      ] }] }],
    }));
    expect(run).toEqual({ passed: 1, failures: [{ title: 'TestX › test_a[2]', error: 'boom' }] });
  });
  it('never treats an empty or skipped run as a pass', () => {
    expect(parseReport(report({})).failures).toHaveLength(1);
    const skipped = { title: 't', tests: [{ status: 'skipped', results: [] }] };
    expect(parseReport(report({ suites: [{ title: 'f', specs: [skipped] }] }))).toMatchObject({ passed: 0, failures: [{ title: 't' }] });
  });
  it('recognises environment failures only when all failures are environmental', () => {
    const net = { title: 'a', error: 'net::ERR_NAME_NOT_RESOLVED' };
    expect(isEnvironmentFailure({ passed: 0, failures: [net] })).toBe(true);
    expect(isEnvironmentFailure({ passed: 0, failures: [{ title: 'c', error: 'Error: the shop needs Python 3.12 or later as python3' }] })).toBe(true);
    expect(isEnvironmentFailure({ passed: 0, failures: [net, { title: 'b', error: 'expect failed' }] })).toBe(false);
  });
});
