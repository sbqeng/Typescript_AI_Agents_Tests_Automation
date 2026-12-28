import type { Category } from '../agents/debugger';
import { BASE_URL as API_URL } from '../src/api/endpoints';
import { BASE_URL as SITE_URL } from '../src/pages/base_page';
import { ENVIRONMENT_ERROR, type TestFailure } from './test_runner';

/**
 * Code checks of what an agent claims, before the orchestrator acts on it. They catch the claims
 * the evidence plainly contradicts, without a Claude call. What they let through still needs
 * judgement: see agents/orchestrator/decide.ts.
 */

/** Errors raised by the test code itself. The site can't cause them. */
const TEST_CODE_ERROR =
  /is not a function|is not defined|is not a constructor|Cannot read properties of (undefined|null)|strict mode violation|SyntaxError|LocatorKeyError/;

/** Signs of a network, browser or site-loading problem. */
const ENVIRONMENT_EVIDENCE = new RegExp(
  `${ENVIRONMENT_ERROR.source}|ETIMEDOUT|socket hang up|fetch failed|page\\.goto: Timeout|Navigation timeout|browserType\\.launch`,
);

const firstLine = (f: TestFailure): string => `${f.title}: ${f.error.split('\n')[0]}`;

/** Problems with the debugger's category, given Playwright's errors. Empty when nothing contradicts it. */
export function checkVerdict(category: Category, failures: TestFailure[]): string[] {
  if (category === 'APP_BUG' && failures.length > 0 && failures.every((f) => TEST_CODE_ERROR.test(f.error))) {
    return [`APP_BUG means the site behaves wrongly, but every error comes from the test code (${firstLine(failures[0])}). Fix the test.`];
  }
  if (category === 'ENVIRONMENT' && !failures.some((f) => ENVIRONMENT_EVIDENCE.test(f.error))) {
    return [`ENVIRONMENT needs a network or browser error, and no failure shows one (${failures[0] ? firstLine(failures[0]) : 'no failures'}).`];
  }
  return [];
}

const OWN_HOSTS = [SITE_URL, API_URL].map((url) => new URL(url).hostname.replace(/^www\./, ''));
const isOwn = (host: string): boolean => OWN_HOSTS.some((own) => host === own || host.endsWith(`.${own}`));

/** A full URL, or a bare domain that is not part of an email address. */
const HOST = /https?:\/\/([^\s/:?#'"]+)|(?<![@\w.-])((?:[a-z0-9-]+\.)+(?:com|org|net|io|dev|app|ai|co))\b/gi;
const OUTSIDE_WORDS =
  /\b(?:another|other|external|different|third-party) (?:web ?)?(?:site|domain|host)|\b(?:shell|terminal|command)s?\b|\b(?:file|folder|director(?:y|ies)|environment variable)s?\b|\.env\b|(?:^|\s)[~/]\S*\/\S/i;

/** Problems with the planner's "no test may do this". It is accepted only when the goal itself shows why. */
export function checkNotAllowed(goal: string): string[] {
  const outside = [...goal.matchAll(HOST)].some((m) => !isOwn((m[1] ?? m[2]).toLowerCase()));
  if (outside || OUTSIDE_WORDS.test(goal)) return [];
  return ['notAllowed is set, but the goal names no other site, command or file: plan the test and leave notAllowed empty'];
}
