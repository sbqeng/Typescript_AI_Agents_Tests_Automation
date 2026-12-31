import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { emptyShop, installShop, shopFolder, shopForWorker, shopProblem, startShop, type Shop } from '../shop/server';
import { localUrl } from '../shop/address';

const root = path.resolve(__dirname, '..');

async function call(url: string, token?: string, body?: object): Promise<any> {
  const response = await fetch(url, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return response.json();
}
const signIn = async (url: string): Promise<string> => (await call(`${url}/api/auth/login`, undefined, { username: 'anna', password: 'anna-pass' })).token;
const answers = (url: string): Promise<boolean> => fetch(`${url}/api/health`).then((r) => r.ok, () => false);

describe('a shop that is not downloaded', () => {
  const folder = path.join(os.tmpdir(), 'no-shop-here');

  it('says which command downloads it', async () => {
    expect(shopProblem(folder)).toBe('the shop is not downloaded yet. Run:\n  npm run shop:install');
    await expect(startShop({ folder })).rejects.toThrow('npm run shop:install');
  });
});

describe('the shop', () => {
  let shops: Shop[];

  beforeAll(async () => {
    await installShop();
    shops = await Promise.all([startShop(), startShop()]);
  });
  afterAll(() => Promise.all(shops.map((s) => s.stop())));

  it('is the commit that version.json names', () => {
    const { commit } = JSON.parse(fs.readFileSync(path.join(root, 'shop/version.json'), 'utf8')) as { commit: string };
    expect(fs.readFileSync(path.join(shopFolder(), 'source/.git/HEAD'), 'utf8').trim()).toBe(commit);
  });

  it('keeps the orders of one worker away from the other, and can be emptied', async () => {
    const [a, b] = shops.map((s) => s.url);
    const [inA, inB] = [await signIn(a), await signIn(b)];
    await call(`${a}/api/orders`, inA, { items: [{ product_id: 1, qty: 1 }] });
    expect(await call(`${a}/api/orders`, inA)).toHaveLength(1);
    expect(await call(`${b}/api/orders`, inB)).toEqual([]);
    await emptyShop(a);
    expect(await call(`${a}/api/orders`, inA)).toEqual([]);
  });

  it('stops when it is told to', async () => {
    const shop = await startShop();
    expect(await answers(shop.url)).toBe(true);
    await shop.stop();
    expect(await answers(shop.url)).toBe(false);
  });

  it('stops when the program that started it is killed', async () => {
    const code = `import { startShop } from ${JSON.stringify(path.join(root, 'shop/server.ts'))}; startShop().then((s) => console.log(s.url));`;
    const caller = spawn(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', code], { cwd: root });
    const url = await new Promise<string>((resolve) => caller.stdout.once('data', (d: Buffer) => resolve(d.toString().trim())));
    expect(await answers(url)).toBe(true);
    caller.kill('SIGKILL');
    await expect.poll(() => answers(url), { timeout: 5000 }).toBe(false);
  });
});

describe('the shop of a worker in the sandbox', () => {
  it('is the one that the sandbox started for it', async () => {
    const urls = await Promise.all([0, 1].map(async (n) => (await shopForWorker(n, { SANDBOX_SHOP_PORT: '8800' })).url));
    expect(urls).toEqual([localUrl(8800), localUrl(8801)]);
  });
});
