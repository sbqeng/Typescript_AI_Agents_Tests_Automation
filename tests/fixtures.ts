import { test as base, expect } from '@playwright/test';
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
