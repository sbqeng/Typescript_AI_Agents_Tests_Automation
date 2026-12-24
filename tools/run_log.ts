import fs from 'node:fs';
import path from 'node:path';

/** One run's folder, `runs/<time>-<goal>/`, plus live progress lines in the terminal. */
export class RunLog {
  readonly dir: string;
  private readonly started = Date.now();

  constructor(root: string, goal: string, private readonly print: (line: string) => void = console.log) {
    const stamp = new Date().toISOString().slice(0, 19).replace('T', '_').replaceAll(':', '');
    const slug = goal.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-|-$/g, '');
    const runs = path.join(root, 'runs');
    fs.mkdirSync(runs, { recursive: true });
    this.dir = fs.mkdtempSync(path.join(runs, `${stamp}-${slug}-`));
  }

  /** Print a progress line and append it to progress.log. */
  step(who: string, message: string): void {
    const seconds = String(Math.round((Date.now() - this.started) / 1000)).padStart(4);
    const line = `${seconds}s  ${`[${who}]`.padEnd(15)} ${message}`;
    this.print(line);
    fs.appendFileSync(path.join(this.dir, 'progress.log'), `${line}\n`);
  }

  save(name: string, content: unknown): void {
    const text = typeof content === 'string' ? content : JSON.stringify(content, null, 2);
    fs.writeFileSync(path.join(this.dir, name), text);
  }

  path(name: string): string {
    return path.join(this.dir, name);
  }
}
