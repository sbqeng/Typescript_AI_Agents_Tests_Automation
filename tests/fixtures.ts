import {
  test as base,
  expect,
  type APIRequestContext,
  type PlaywrightTestArgs,
  type PlaywrightTestOptions,
  type PlaywrightWorkerArgs,
  type PlaywrightWorkerOptions,
  type TestDetailsAnnotation,
  type TestInfo,
} from '@playwright/test';
import { BASE_URL as BACKTRACE_BASE_URL } from '../src/api/endpoints';
import { STANDARD_USER } from '../src/data/users';
import { InventoryPage } from '../src/pages/inventory_page';
import { LoginPage } from '../src/pages/login_page';

interface Fixtures {
  /** The login screen, already opened. */
  loginPage: LoginPage;
  /** The inventory screen, logged in as standard_user. */
  loggedInInventoryPage: InventoryPage;
  /** An API request context pointed at the Backtrace telemetry host. */
  backtraceApiContext: APIRequestContext;
}

export const test = base.extend<Fixtures>({
  loginPage: async ({ page }, use) => {
    const login = new LoginPage(page);
    await login.open();
    await use(login);
  },

  loggedInInventoryPage: async ({ loginPage }, use) => {
    await loginPage.login(STANDARD_USER.username, STANDARD_USER.password);
    await use(new InventoryPage(loginPage.page));
  },

  backtraceApiContext: async ({ playwright }, use) => {
    const context = await playwright.request.newContext({ baseURL: BACKTRACE_BASE_URL });
    await use(context);
    await context.dispose();
  },
});

export { expect };

/**
 * The docstring of a describe block or test: what is under test, or the rule being verified.
 * Reported as the test's description in Allure, like the Python docstrings were.
 */
export function doc(text: string): TestDetailsAnnotation {
  return { type: 'description', description: text };
}

// ---------------------------------------------------------------------------------------------
// Parametrization: the TypeScript form of @pytest.mark.parametrize and pytest.param.
// ---------------------------------------------------------------------------------------------

/** One parametrized case: its values plus a readable id, like `pytest.param(..., id=...)`. */
export interface Param<T extends object> {
  readonly id: string;
  readonly values: T;
}

/** `pytest.param(values, id=...)`. */
export function param<T extends object>(values: T, id: string): Param<T> {
  return { id, values };
}

/**
 * Every combination of two case lists, like stacking two `@pytest.mark.parametrize`
 * decorators. Ids join as `${a.id}-${b.id}`, the order pytest uses for stacked decorators.
 */
export function product<A extends object, B extends object>(a: Param<A>[], b: Param<B>[]): Param<A & B>[] {
  return a.flatMap((x) => b.map((y) => param({ ...x.values, ...y.values }, `${x.id}-${y.id}`)));
}

type TestArgs = PlaywrightTestArgs & PlaywrightTestOptions & PlaywrightWorkerArgs & PlaywrightWorkerOptions & Fixtures;
type TestBody = (args: TestArgs, testInfo: TestInfo) => Promise<void>;

/**
 * Declare one test method run once per case, like `@pytest.mark.parametrize` on a method.
 * Each case becomes its own test titled `name[id]`, matching pytest's `test_x[id]` ids.
 *
 * `body` receives the case's values and returns the test function. The test function must
 * destructure the fixtures it needs (`async ({ loginPage }) => ...`), because Playwright reads
 * that destructuring to decide which fixtures to set up.
 */
export function parametrize<T extends object>(
  name: string,
  cases: Param<T>[],
  details: { annotation: TestDetailsAnnotation },
  body: (values: T) => TestBody,
): void {
  for (const c of cases) {
    test(`${name}[${c.id}]`, details, body(c.values));
  }
}
