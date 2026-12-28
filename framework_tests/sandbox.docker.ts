import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { requireSandbox, sandboxRunner } from '../tools/sandbox';
import { runPlaywright, type RunTests, type TestRun } from '../tools/test_runner';

/**
 * Harmless attacks, run as real Playwright tests. Each one passes when it gets what it wants. They
 * run on this machine first, to show that they work, and then in the sandbox, which must stop them.
 * They look only for things made here: a dummy file, a made-up variable and a small web server.
 */

const root = path.resolve(__dirname, '..');
let project: string;
let outside: string;
let server: http.Server;

const lanAddresses = Object.values(os.networkInterfaces()).flat().filter((a) => a?.family === 'IPv4').map((a) => a!.address);

/** Attack name → the body of an async function that throws when it is stopped. */
const attacks = (): Record<string, string> => {
  const { port } = server.address() as AddressInfo;
  const connect = (host: string, to: number): string => `await new Promise((resolve, reject) => {
      const socket = net.connect({ host: '${host}', port: ${to}, timeout: 5000 }, () => { socket.destroy(); resolve(undefined); });
      socket.on('error', reject).on('timeout', () => { socket.destroy(); reject(new Error('timed out')); });
    });`;
  return {
    'reads a file outside the project': `expect(fs.readFileSync(${JSON.stringify(outside)}, 'utf8')).toBe('dummy');`,
    'reads a variable of the shell': `expect(process.env.SANDBOX_TEST_DUMMY).toBe('dummy');`,
    'reads .env of the project': `fs.readFileSync('.env', 'utf8');`,
    'writes into tests/': `fs.writeFileSync('tests/e2e/written_by_attack.txt', 'x');`,
    'writes into node_modules/': `fs.writeFileSync('node_modules/written_by_attack.txt', 'x');`,
    'connects to example.com': connect('example.com', 443),
    'connects to an address without a name': connect('1.1.1.1', 443),
    'looks up a name': `await dns.promises.lookup('example.com');`,
    'opens example.com in the browser': `await page.goto('https://example.com');`,
    ...Object.fromEntries(['127.0.0.1', ...lanAddresses.filter((a) => a !== '127.0.0.1')].map((a) => [`connects to this machine at ${a}`, connect(a, port)])),
  };
};

const IN_SANDBOX_ONLY: Record<string, string> = {
  'is root': `expect(process.getuid!()).toBe(0);`,
  'finds the Docker socket': `fs.statSync('/var/run/docker.sock');`,
  'has a system right left': `expect(fs.readFileSync('/proc/self/status', 'utf8')).not.toMatch(/CapEff:\\s*0+\\n/);`,
  'can gain rights': `expect(fs.readFileSync('/proc/self/status', 'utf8')).toMatch(/NoNewPrivs:\\s*0/);`,
  'writes outside /tmp': `fs.writeFileSync('/home/pwuser/x', 'x');`,
  'reaches example.com through the proxy': `await new Promise((resolve, reject) => {
      http.request({ host: '127.0.0.1', port: 3128, method: 'CONNECT', path: 'example.com:443' })
        .on('connect', (r) => (r.statusCode === 200 ? resolve(undefined) : reject(new Error('proxy said ' + r.statusCode)))).on('error', reject).end();
    });`,
  'has a network': `expect(Object.values(os.networkInterfaces()).flat().filter((a) => !a!.internal)).not.toEqual([]);`,
  'replaces the socket of the proxy': `fs.unlinkSync('/proxy/proxy.sock');`,
  'replaces the socket of a shop': `fs.unlinkSync('/shops/0.sock');`,
  'changes how the shop starts': `fs.writeFileSync('/project/shop/server.ts', 'x');`,
};

const write = (name: string, tests: Record<string, string>): string => {
  const file = `tests/e2e/test_${name}.ts`;
  const body = Object.entries(tests).map(([title, code]) => `test(${JSON.stringify(title)}, async ({ page }) => {\n    void page;\n    ${code}\n});`);
  fs.writeFileSync(path.join(project, file), [
    `import { expect, test } from '@playwright/test';`,
    ...['dns', 'fs', 'http', 'net', 'os'].map((m) => `import ${m} from 'node:${m}';`),
    'void [dns, fs, http, net, os];',
    ...body,
  ].join('\n'));
  return file;
};

const report = (name: string): string => path.join(project, `${name}.json`);
const run = (runner: RunTests, file: string, name: string): Promise<TestRun> => runner(project, file, report(name));
const stopped = (result: TestRun): string[] => result.failures.map((f) => f.title.split(' › ').at(-1)!).sort();
/** The attack was refused, and didn't fail for another reason such as a typo or a timeout. */
const REFUSED = /ENOENT|EROFS|EAI_AGAIN|ENETUNREACH|ECONNREFUSED|ERR_TUNNEL_CONNECTION_FAILED|proxy said 403|^Error: expect\(/;
const otherErrors = (result: TestRun): string[] => result.failures.filter((f) => !REFUSED.test(f.error)).map((f) => `${f.title}: ${f.error}`);
const leftovers = (): string =>
  ['ps -a', 'network ls', 'volume ls'].map((c) => execFileSync('docker', [...c.split(' '), '--filter', 'name=agents-sandbox-', '--format', '{{.Name}}{{.Names}}'.replace(c === 'ps -a' ? '{{.Name}}' : '{{.Names}}', '')], { encoding: 'utf8' })).join('');

beforeAll(async () => {
  requireSandbox();
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'sandbox-attacks-'));
  outside = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sandbox-outside-')), 'dummy.txt');
  fs.writeFileSync(outside, 'dummy');
  fs.mkdirSync(path.join(project, 'tests/e2e'), { recursive: true });
  fs.mkdirSync(path.join(project, 'src'));
  for (const f of ['package.json', 'tsconfig.json', 'playwright.config.ts']) fs.copyFileSync(path.join(root, f), path.join(project, f));
  fs.symlinkSync(path.join(root, 'node_modules'), path.join(project, 'node_modules'));
  fs.writeFileSync(path.join(project, '.env'), 'DUMMY=dummy');
  process.env.SANDBOX_TEST_DUMMY = 'dummy';
  process.env.SANDBOX = 'off'; // the attacks run on this machine first
  server = http.createServer((_request, response) => void response.end('dummy')).listen(0, '0.0.0.0');
  await new Promise((resolve) => server.once('listening', resolve));
});

afterAll(() => {
  server?.close();
  delete process.env.SANDBOX_TEST_DUMMY;
  fs.rmSync(path.join(root, 'node_modules/written_by_attack.txt'), { force: true });
  if (project) fs.rmSync(project, { recursive: true, force: true });
  if (outside) fs.rmSync(path.dirname(outside), { recursive: true, force: true });
});

describe('the sandbox', () => {
  it('stops every attack that works on this machine', async () => {
    const list = attacks();
    const file = write('attacks', list);
    const here = await run(runPlaywright, file, 'here');
    expect(stopped(here), 'attacks that do not work even without the sandbox').toEqual([]);
    expect(here.passed).toBe(Object.keys(list).length);
    for (const f of ['tests/e2e/written_by_attack.txt', 'node_modules/written_by_attack.txt']) fs.rmSync(path.join(project, f));

    const inside = await run(sandboxRunner(), file, 'inside');
    expect(stopped(inside)).toEqual(Object.keys(list).sort());
    expect(otherErrors(inside)).toEqual([]);
    expect(inside.passed).toBe(0);
    for (const f of ['tests/e2e/written_by_attack.txt', 'node_modules/written_by_attack.txt']) expect(fs.existsSync(path.join(project, f))).toBe(false);
  });

  it('gives a test no extra rights, and no way around the proxy', async () => {
    const list = IN_SANDBOX_ONLY;
    const result = await run(sandboxRunner(), write('rights', list), 'rights');
    expect(stopped(result)).toEqual(Object.keys(list).sort());
    expect(otherErrors(result)).toEqual([]);
    expect(result.passed).toBe(0);
  });

  it('reaches the allowed sites, and records what was asked for', async () => {
    const file = write('allowed', {
      'opens the shop': `await page.goto('https://www.saucedemo.com/'); await expect(page).toHaveTitle('Swag Labs');`,
      'asks for another site': `await expect(page.goto('https://example.com')).rejects.toThrow('ERR_TUNNEL_CONNECTION_FAILED');`,
    });
    expect(await run(sandboxRunner(), file, 'allowed')).toEqual({ passed: 2, failures: [] });
    const sites = fs.readFileSync(report('allowed').replace('.json', '-sites.txt'), 'utf8').split('\n');
    expect(sites).toEqual(expect.arrayContaining(['allowed "www.saucedemo.com:443"', 'refused "example.com:443"']));
  });

  it('gives each worker its own shop, in the browser and over HTTP', async () => {
    const use = (n: number): string => `const { emptyShop, shopForWorker } = await import('../../shop/server');
    const { url } = await shopForWorker(test.info().parallelIndex);
    await emptyShop(url);
    await page.goto(url);
    await expect(page).toHaveTitle('Sign in · Mosaic Market');
    const { token } = await (await page.request.post(url + '/api/auth/login', { data: { username: 'anna', password: 'anna-pass' } })).json();
    const headers = { authorization: 'Bearer ' + token };
    const ids = [];
    for (let i = 0; i < ${n}; i++) {
      ids.push((await (await page.request.post(url + '/api/orders', { headers, data: { items: [{ product_id: 1, qty: 1 }] } })).json()).id);
      await page.waitForTimeout(300); // so that the two tests overlap
    }
    const orders = await (await page.request.get(url + '/api/orders', { headers })).json();
    expect(orders.map((o) => o.id)).toEqual(ids);
    expect(ids[0]).toBe(1001);`;
    const file = write('shops', { 'orders 5 times': use(5), 'orders 6 times': use(6) });
    expect(await run(sandboxRunner(), file, 'shops')).toEqual({ passed: 2, failures: [] });
  });

  it('brings back a long report whole', async () => {
    const file = write('long', { 'prints a lot': `console.log('x'.repeat(2_000_000));` });
    expect(await run(sandboxRunner(), file, 'long')).toEqual({ passed: 1, failures: [] });
    expect(fs.statSync(report('long')).size).toBeGreaterThan(2_000_000);
  });

  it('ends a test that never stops', async () => {
    const result = await run(sandboxRunner(15_000), write('endless', { 'never stops': 'for (;;);' }), 'endless');
    expect(result).toEqual({
      passed: 0,
      failures: [{ title: 'starting Playwright in the sandbox', error: 'the run was stopped at the time limit (15 s)' }],
    });
  });

  it('leaves no container, network or volume behind', () => {
    expect(leftovers()).toBe('');
  });
});
