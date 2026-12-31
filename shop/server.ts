import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { localUrl } from './address';

/**
 * Mosaic Market, run next to the tests: a fixed version, downloaded once into .shop/ (shop/README.md).
 * On this machine each test worker starts its own shop. In the sandbox the shops are already running.
 */

const root = path.resolve(__dirname, '..');
const VERSION_FILE = path.join(__dirname, 'version.json');
const START_LIMIT_MS = 20_000;
const MAX_LOG_CHARS = 20_000;

interface Version {
  repository: string;
  commit: string;
  /** Python imports these from the downloaded files, so nothing is installed. Only their Python code is used: compiled parts cannot load this way. */
  packages: { url: string; sha256: string }[];
}

/** Named after the contents of version.json, so a changed version is a new download. */
export function shopFolder(): string {
  const id = createHash('sha256').update(fs.readFileSync(VERSION_FILE)).digest('hex').slice(0, 12);
  return path.join(root, '.shop', id);
}

/** Why the shop can't run here, or undefined when it can. */
export function shopProblem(folder = shopFolder()): string | undefined {
  return fs.existsSync(folder) ? undefined : 'the shop is not downloaded yet. Run:\n  npm run shop:install';
}

/** Download the shop and its packages. The folder appears only once everything in it is checked. */
export async function installShop(folder = shopFolder()): Promise<void> {
  if (!shopProblem(folder)) return;
  const { repository, commit, packages } = JSON.parse(fs.readFileSync(VERSION_FILE, 'utf8')) as Version;
  fs.mkdirSync(path.dirname(folder), { recursive: true });
  const draft = fs.mkdtempSync(`${folder}-`);
  try {
    const source = path.join(draft, 'source');
    const git = (...args: string[]): void => {
      const run = spawnSync('git', args, { encoding: 'utf8' });
      if (run.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${run.error?.message ?? run.stderr}`);
    };
    git('init', '--quiet', source);
    git('-C', source, 'fetch', '--quiet', '--depth', '1', repository, commit);
    git('-C', source, 'checkout', '--quiet', commit);

    fs.mkdirSync(path.join(draft, 'packages'));
    for (const { url, sha256 } of packages) {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`${url} answered ${response.status}`);
      const file = Buffer.from(await response.arrayBuffer());
      if (createHash('sha256').update(file).digest('hex') !== sha256) throw new Error(`${url} is not the file that shop/version.json names`);
      fs.writeFileSync(path.join(draft, 'packages', path.basename(url)), file);
    }
    fs.chmodSync(draft, 0o755); // the sandbox reads it as another user
    fs.renameSync(draft, folder);
  } finally {
    fs.rmSync(draft, { recursive: true, force: true });
  }
}

export interface Shop {
  url: string;
  stop: () => Promise<void>;
}

/** Start an empty shop on this machine. It gets none of your environment variables but PATH. */
export async function startShop({ port = 0, folder = shopFolder() } = {}): Promise<Shop> {
  const problem = shopProblem(folder);
  if (problem) throw new Error(problem);
  const packages = path.join(folder, 'packages');
  const child = spawn('python3', [path.join(__dirname, 'serve.py'), String(port)], {
    env: {
      PATH: process.env.PATH,
      PYTHONPATH: [path.join(folder, 'source'), ...fs.readdirSync(packages).map((f) => path.join(packages, f))].join(path.delimiter),
      PYTHONDONTWRITEBYTECODE: '1',
      DEMO_SHOP_LOG: '/dev/null',
    },
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const ended = new Promise<void>((resolve) => child.once('close', () => resolve()));
  let log = '';
  child.stderr.setEncoding('utf8').on('data', (chunk: string) => (log = (log + chunk).slice(-MAX_LOG_CHARS)));
  child.stdin.on('error', () => {}); // it ended by itself

  const started = await new Promise<string>((resolve, reject) => {
    const limit = setTimeout(() => reject(new Error(`the shop did not start in ${START_LIMIT_MS / 1000} s\n${log}`)), START_LIMIT_MS);
    child.stdout.setEncoding('utf8').once('data', (chunk: string) => resolve(chunk.trim()));
    child.once('error', (error) => reject(new Error(`the shop needs Python 3.12 or later as python3: ${error.message}`)));
    child.once('close', () => reject(new Error(`the shop did not start. It needs Python 3.12 or later as python3.\n${log}`)));
    child.once('close', () => clearTimeout(limit)).stdout.once('data', () => clearTimeout(limit));
  }).catch((error: unknown) => {
    child.kill();
    throw error;
  });
  return {
    url: localUrl(started),
    stop: () => {
      child.kill();
      return ended;
    },
  };
}

/** The shop of one test worker: started here, or one of those that the sandbox runs. */
export async function shopForWorker(parallelIndex: number, env: NodeJS.ProcessEnv = process.env): Promise<Shop> {
  if (!env.SANDBOX_SHOP_PORT) return startShop();
  return { url: localUrl(Number(env.SANDBOX_SHOP_PORT) + parallelIndex), stop: async () => {} };
}

/** The shop's warnings and errors since it was last emptied (shop/serve.py). Never fails a test. */
export async function shopLog(url: string): Promise<string[]> {
  try {
    return (await (await fetch(`${url}/api/test/log`)).json()) as string[];
  } catch {
    return [];
  }
}

/** Remove every order. Carts and sign-ins live in the browser, which is new for each test. */
export async function emptyShop(url: string): Promise<void> {
  const response = await fetch(`${url}/api/test/reset`, { method: 'POST' });
  if (!response.ok) throw new Error(`the shop could not be emptied: it answered ${response.status}`);
}
