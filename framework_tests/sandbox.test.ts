import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sandboxMode, sandboxSetting } from '../config';
import { checkSettingPlace, sandboxArgs } from '../scripts/test';
import { readReport, requireSandbox, sandboxImages } from '../tools/sandbox';
import { LOCAL_HOST, localUrl, ONLINE_HOST } from '../shop/address';

const root = path.resolve(__dirname, '..');

describe('SANDBOX setting', () => {
  it('is Docker unless it is off', () => {
    expect(sandboxMode({})).toBe('docker');
    expect(sandboxMode({ SANDBOX: '' })).toBe('docker');
    expect(sandboxMode({ SANDBOX: 'off' })).toBe('off');
  });

  it('refuses a value it does not know, instead of running without the sandbox', () => {
    expect(() => sandboxMode({ SANDBOX: 'Docker' })).toThrow('Unknown SANDBOX "Docker". Use docker or off.');
  });

  it('stops with the reason when Docker is missing', () => {
    expect(() => requireSandbox('no-such-docker')).toThrow('The tests run in Docker, but Docker is not running');
  });
});

describe('SANDBOX in .env', () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'setting-'));
  fs.writeFileSync(path.join(folder, '.env'), 'SANDBOX=docker\nANTHROPIC_API_KEY=dummy\n');
  afterAll(() => fs.rmSync(folder, { recursive: true, force: true }));

  it('is used, unless the shell says otherwise', () => {
    expect(sandboxSetting(folder, {})).toBe('docker');
    expect(sandboxSetting(folder, { SANDBOX: 'off' })).toBe('off');
    expect(sandboxSetting(path.join(folder, 'none'), {})).toBeUndefined();
  });

  it.each([
    ['not set', undefined, {}],
    ['empty', undefined, { SANDBOX: '' }],
    ['misspelled', undefined, { SANDBOX: 'Off' }],
    ['docker in .env', 'SANDBOX=docker', {}],
  ])('stops Playwright started directly, when SANDBOX is %s', (_how, dotenv, extra) => {
    // Its own folder, so that your .env doesn't decide the result.
    const project = fs.mkdtempSync(path.join(folder, 'project-'));
    fs.copyFileSync(path.join(root, 'playwright.config.ts'), path.join(project, 'playwright.config.ts'));
    fs.symlinkSync(path.join(root, 'node_modules'), path.join(project, 'node_modules'));
    if (dotenv) fs.writeFileSync(path.join(project, '.env'), dotenv);
    const { SANDBOX: _setting, ...env } = process.env;
    const cli = path.join(root, 'node_modules/@playwright/test/cli.js');
    const run = spawnSync(process.execPath, [cli, 'test', '--list'], { cwd: project, env: { ...env, ...extra }, encoding: 'utf8' });
    expect(run.status).toBe(1);
    expect(run.stdout + run.stderr).toContain('The tests run in Docker, so they may not run directly on this machine.');
  });
});

describe('the arguments of npm test in the sandbox', () => {
  it.each([
    [[], { file: 'tests', grep: undefined }],
    [['--grep', '@unit'], { file: 'tests', grep: '@unit' }],
    [['tests/e2e', '-g', 'test_x'], { file: 'tests/e2e', grep: 'test_x' }],
    [['tests/e2e', 'test_x'], { file: 'tests/e2e', grep: 'test_x' }],
  ])('%j', (args, expected) => expect(sandboxArgs(args)).toEqual(expected));

  it('explains a setting that was put after the command', () => {
    expect(() => checkSettingPlace(['SANDBOX=off'])).toThrow('Put the setting before the command: SANDBOX=off npm test');
  });

  it('refuses an option that the sandbox would ignore', () => {
    expect(() => sandboxArgs(['--headed'])).toThrow("Unknown option '--headed'");
  });
});

describe('the images', () => {
  it('are pinned by digest, and Playwright has the same version as in package.json', () => {
    const { devDependencies } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { devDependencies: Record<string, string> };
    expect(sandboxImages()).toHaveLength(2);
    for (const image of sandboxImages()) expect(image).toMatch(/@sha256:[0-9a-f]{64}$/);
    expect(sandboxImages()[0]).toMatch(new RegExp(`:v${devDependencies['@playwright/test'].replaceAll('.', '\\.')}-noble@sha256:[0-9a-f]{64}$`));
  });
});

describe('readReport', () => {
  it('shows why nothing was written', () => {
    expect(readReport('', 'some error').failures).toEqual([{ title: 'starting Playwright in the sandbox', error: 'some error' }]);
  });

  it.each(['not json', '{}', 'null', '{"suites":[{"specs":5}],"errors":[]}'])('counts %s as a failure, never as a pass', (text) => {
    const run = readReport(text, '');
    expect(run.passed).toBe(0);
    expect(run.failures).toEqual([{ title: 'starting Playwright in the sandbox', error: 'the report could not be read' }]);
  });
});

describe('the proxy', () => {
  const socketPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'proxy-')), 'proxy.sock');
  let proxy: ChildProcess;

  beforeAll(async () => {
    proxy = spawn(process.execPath, [path.join(root, 'sandbox/proxy.mjs'), socketPath]);
    await new Promise((resolve) => proxy.stdout!.once('data', resolve));
  });
  afterAll(() => {
    proxy.kill();
    fs.rmSync(path.dirname(socketPath), { recursive: true, force: true });
  });

  const ask = (site: string, at = socketPath): Promise<number> =>
    new Promise((resolve, reject) => {
      const request = http.request({ socketPath: at, method: 'CONNECT', path: site });
      request.on('connect', (response, socket) => (socket.destroy(), resolve(response.statusCode!))).on('error', reject).end();
    });

  it.each([
    'example.com:443',
    `${ONLINE_HOST}:80`,
    `${ONLINE_HOST}:22`,
    `${ONLINE_HOST}.example.com:443`,
    `evil-${ONLINE_HOST}:443`,
    `${ONLINE_HOST}@example.com:443`,
    'localhost:443',
    `${LOCAL_HOST}:443`,
    '169.254.169.254:80',
    '[::1]:443',
  ])('refuses %s', async (site) => {
    expect(await ask(site)).toBe(403);
  });

  it('allows no site, because the shop runs next to the tests', () => {
    const lines = fs.readFileSync(path.join(root, 'sandbox/allowed_sites.txt'), 'utf8').split('\n');
    expect(lines.filter((line) => line && !line.startsWith('#'))).toEqual([]);
  });

  it('reaches an allowed site, or says why it could not', async () => {
    const site = http.createServer().listen(0, LOCAL_HOST);
    await new Promise((resolve) => site.once('listening', resolve));
    const up = `${LOCAL_HOST}:${(site.address() as AddressInfo).port}`;
    const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'proxy-down-'));
    fs.copyFileSync(path.join(root, 'sandbox/proxy.mjs'), path.join(folder, 'proxy.mjs'));
    fs.writeFileSync(path.join(folder, 'allowed_sites.txt'), `# comment\n${up}\n${LOCAL_HOST}:1\n`);
    const down = spawn(process.execPath, [path.join(folder, 'proxy.mjs'), path.join(folder, 'proxy.sock')]);
    let output = '';
    down.stdout.on('data', (chunk) => (output += chunk));
    await new Promise((resolve) => down.stdout.once('data', resolve));
    expect(await ask(up, path.join(folder, 'proxy.sock'))).toBe(200);
    expect(await ask(`${LOCAL_HOST}:1`, path.join(folder, 'proxy.sock'))).toBe(502);
    await expect.poll(() => output).toContain(`failed "${LOCAL_HOST}:1 ECONNREFUSED"`);
    site.close();
    down.kill();
    fs.rmSync(folder, { recursive: true, force: true });
  });

  it('refuses plain http, even to this machine', async () => {
    const target = http.createServer((_request, response) => void response.end('reached')).listen(0, LOCAL_HOST);
    await new Promise((resolve) => target.once('listening', resolve));
    const status = await new Promise((resolve, reject) => {
      const url = `${localUrl((target.address() as AddressInfo).port)}/`;
      http.get({ socketPath, path: url }, (response) => (response.resume(), resolve(response.statusCode))).on('error', reject);
    });
    target.close();
    expect(status).toBe(403);
  });
});
