import {
  test as base,
  expect,
  type PlaywrightTestArgs,
  type PlaywrightTestOptions,
  type PlaywrightWorkerArgs,
  type PlaywrightWorkerOptions,
  type TestDetailsAnnotation,
  type TestInfo,
} from '@playwright/test';
import { emptyShop, shopForWorker } from '../shop/server';
import { ShopApi } from '../src/api/client';
import { ANNA, BOB } from '../src/data/users';
import { InventoryPage } from '../src/pages/inventory_page';
import { LoginPage } from '../src/pages/login_page';

interface Fixtures {
  /** The sign-in screen, already opened. */
  loginPage: LoginPage;
  /** All patterns, signed in as anna, with an empty cart. */
  loggedInInventoryPage: InventoryPage;
  /** The shop's API, not signed in. It uses the same shop as the browser. */
  shopApi: ShopApi;
  /** The shop's API, signed in as anna. */
  annaApi: ShopApi;
  /** The shop's API, signed in as bob. */
  bobApi: ShopApi;
}

export const test = base.extend<Fixtures & { emptyShopUrl: string }, { shopUrl: string }>({
  // One shop for each worker (shop/README.md), without orders for each test. A unit test starts none.
  shopUrl: [
    async ({}, use, { parallelIndex }) => {
      const shop = await shopForWorker(parallelIndex);
      await use(shop.url);
      await shop.stop();
    },
    { scope: 'worker' },
  ],

  emptyShopUrl: async ({ shopUrl }, use) => {
    await emptyShop(shopUrl);
    await use(shopUrl);
  },

  // Not the baseURL option: Playwright reads it for every test, so unit tests would start a shop too.
  context: async ({ browser, emptyShopUrl }, use) => {
    const context = await browser.newContext({ baseURL: emptyShopUrl });
    await use(context);
    await context.close();
  },

  loginPage: async ({ page }, use) => {
    const login = new LoginPage(page);
    await login.open();
    await use(login);
  },

  loggedInInventoryPage: async ({ loginPage }, use) => {
    await loginPage.login(ANNA.username, ANNA.password);
    const inventory = new InventoryPage(loginPage.page);
    await expect(inventory.header.account).toHaveText(`Signed in as ${ANNA.username}`);
    await use(inventory);
  },

  shopApi: async ({ playwright, emptyShopUrl }, use) => {
    const context = await playwright.request.newContext({ baseURL: emptyShopUrl });
    await use(new ShopApi(context));
    await context.dispose();
  },

  annaApi: async ({ shopApi }, use) => use(await shopApi.signedInAs(ANNA)),

  bobApi: async ({ shopApi }, use) => use(await shopApi.signedInAs(BOB)),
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
