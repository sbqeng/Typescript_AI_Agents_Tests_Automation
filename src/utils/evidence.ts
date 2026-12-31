import type { BrowserContext } from '@playwright/test';
import { LOCAL_HOST } from '../../shop/address';

/** What a failed test reports besides its error: only errors, each line once, and only a few. */
const MAX_LINES = 10;
const MAX_LINE_CHARS = 200;

const short = (url: string): string => url.replace(/^https?:\/\/[^/]+/, '');

/** The shop runs on this machine, so a failed request to any other site is noise. */
const isShop = (url: string): boolean => new URL(url).hostname === LOCAL_HOST;

/** Collect failed requests and errors in the page's own code. */
export function collectProblems(context: BrowserContext, problems: string[]): void {
  context.on('response', (r) => {
    if (r.status() >= 400 && isShop(r.url())) problems.push(`network: ${r.request().method()} ${short(r.url())} -> ${r.status()}`);
  });
  context.on('requestfailed', (r) => {
    if (isShop(r.url())) problems.push(`network: ${r.method()} ${short(r.url())} failed: ${r.failure()?.errorText}`);
  });
  context.on('weberror', (e) => problems.push(`page error: ${e.error().message}`));
  context.on('console', (m) => {
    // The browser also writes a line for each failed request, which is already listed.
    if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) problems.push(`console: ${m.text()}`);
  });
}

export function evidence(browser: string[], shop: string[]): string {
  const few = (lines: string[], max: number): string[] => [...new Set(lines)].slice(-MAX_LINES).map((l) => l.slice(0, max));
  const lines = [...few(browser, MAX_LINE_CHARS), ...few(shop, 3 * MAX_LINE_CHARS).map((l) => `shop: ${l}`)];
  // "Nothing failed" is evidence too: it points to the test or the page, not to the shop.
  return lines.join('\n') || 'No request failed, and neither the browser nor the shop logged an error.';
}
