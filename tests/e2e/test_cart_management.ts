import { doc, expect, param, parametrize, test } from '../fixtures';

const BACKPACK = 'sauce-labs-backpack';
const BIKE_LIGHT = 'sauce-labs-bike-light';
const ONESIE = 'sauce-labs-onesie';

/** Adding/removing products updates the cart badge and the items shown on the cart page. */
test.describe('TestCartManagement', { tag: '@e2e' }, () => {
  parametrize<{ slugs: string[]; expectedCount: number }>('test_badge_counts_added_items', [
    param({ slugs: [], expectedCount: 0 }, 'empty_cart_has_no_badge'), // edge: fresh cart
    param({ slugs: [BACKPACK], expectedCount: 1 }, 'one_item'),
    param({ slugs: [BACKPACK, BIKE_LIGHT], expectedCount: 2 }, 'two_items'),
    param({ slugs: [BACKPACK, BIKE_LIGHT, ONESIE], expectedCount: 3 }, 'three_items'),
  ], {
    annotation: doc('The badge equals the number of distinct products added (and is absent at zero).'),
  }, ({ slugs, expectedCount }) => async ({ loggedInInventoryPage: page }) => {
    await test.step(`1. Add ${slugs.length} product(s) to the cart`, async () => {
      for (const slug of slugs) {
        await page.addToCart(slug);
      }
    });
    await test.step(`2. Assert the cart badge reads ${expectedCount}`, async () => {
      expect(await page.cartItemCount()).toBe(expectedCount);
    });
  });

  parametrize('test_removing_items_from_inventory_clears_badge', [
    param({ slugs: [BACKPACK] }, 'one_item'),
    param({ slugs: [BACKPACK, BIKE_LIGHT] }, 'two_items'),
    param({ slugs: [BACKPACK, BIKE_LIGHT, ONESIE] }, 'three_items'),
    param({ slugs: ['test.allthethings()-t-shirt-(red)'] }, 'special_characters_slug'),
  ], {
    annotation: doc(
      'Adding then removing every item leaves no cart badge. The edge cases matter because a larger cart or a ' +
        'slug with dots and parentheses could leave an item behind.',
    ),
  }, ({ slugs }) => async ({ loggedInInventoryPage: page }) => {
    await test.step(`1. Add then remove ${slugs.length} product(s)`, async () => {
      for (const slug of slugs) {
        await page.addToCart(slug);
      }
      await page.removeProducts(slugs, 'inventory');
    });
    await test.step('2. Assert there is no cart badge', async () => {
      await expect(page.cartBadge).toHaveCount(0);
    });
  });

  parametrize('test_removing_some_items_from_inventory_keeps_badge', [
    param({ slugs: [BACKPACK, BIKE_LIGHT], removeSlugs: [BACKPACK], expectedCount: '1' }, 'one_of_two_removed'),
  ], {
    annotation: doc(
      'Removing only some items on the inventory page must not clear the badge; it shows the number of items ' +
        'still in the cart. This negative case matters because one removal could wrongly empty the whole cart.',
    ),
  }, ({ slugs, removeSlugs, expectedCount }) => async ({ loggedInInventoryPage: page }) => {
    await test.step(`1. Add ${slugs.length} product(s) to the cart`, async () => {
      for (const slug of slugs) {
        await page.addToCart(slug);
      }
    });
    await test.step(`2. Remove ${removeSlugs.length} product(s) on the inventory page`, async () => {
      await page.removeProducts(removeSlugs, 'inventory');
    });
    await test.step(`3. Assert the cart badge reads ${expectedCount}`, async () => {
      await expect(page.cartBadge).toHaveText(expectedCount);
    });
  });

  parametrize('test_added_items_appear_on_cart_page', [
    param({ slugs: [BACKPACK], expectedNames: ['Sauce Labs Backpack'] }, 'single'),
    param({ slugs: [BACKPACK, BIKE_LIGHT], expectedNames: ['Sauce Labs Backpack', 'Sauce Labs Bike Light'] }, 'multiple'),
  ], {
    annotation: doc('Items added on the inventory page are listed, by name, on the cart page.'),
  }, ({ slugs, expectedNames }) => async ({ loggedInInventoryPage: page }) => {
    await test.step(`1. Add ${slugs.length} product(s)`, async () => {
      for (const slug of slugs) {
        await page.addToCart(slug);
      }
    });
    const cartPage = await test.step('2. Open the cart page', async () => page.goToCart());
    await test.step(`3. Assert the cart lists ${JSON.stringify(expectedNames)}`, async () => {
      await expect(cartPage.itemNames).toHaveText(expectedNames);
    });
  });

  parametrize('test_removing_one_item_on_cart_page', [
    param({ slugToRemove: BACKPACK, expectedRemaining: ['Sauce Labs Bike Light'] }, 'remove_backpack'),
    param({ slugToRemove: BIKE_LIGHT, expectedRemaining: ['Sauce Labs Backpack'] }, 'remove_bike_light'),
  ], {
    annotation: doc('Removing one of several items on the cart page leaves exactly the others behind.'),
  }, ({ slugToRemove, expectedRemaining }) => async ({ loggedInInventoryPage: page }) => {
    await test.step('1. Add the backpack and the bike light', async () => {
      await page.addToCart(BACKPACK);
      await page.addToCart(BIKE_LIGHT);
    });
    const cartPage = await test.step('2. Open the cart page', async () => page.goToCart());
    await test.step(`3. Remove '${slugToRemove}'`, async () => {
      await cartPage.remove(slugToRemove);
    });
    await test.step(`4. Assert the remaining items are ${JSON.stringify(expectedRemaining)}`, async () => {
      await expect(cartPage.itemNames).toHaveText(expectedRemaining);
    });
  });

  parametrize<{
    initialSlugs: string[];
    removeSlugs: string[];
    removeFrom: 'inventory' | 'cart';
    readdSlug: string;
    cycles: number;
    expectedCount: string;
    expectedNames: string[];
  }>('test_removed_item_can_be_added_again', [
    param({
      initialSlugs: [BACKPACK],
      removeSlugs: [BACKPACK],
      removeFrom: 'inventory',
      readdSlug: BACKPACK,
      cycles: 1,
      expectedCount: '1',
      expectedNames: ['Sauce Labs Backpack'],
    }, 'removed_on_inventory_page'),
    param({
      initialSlugs: [BACKPACK],
      removeSlugs: [BACKPACK],
      removeFrom: 'cart',
      readdSlug: BACKPACK,
      cycles: 1,
      expectedCount: '1',
      expectedNames: ['Sauce Labs Backpack'],
    }, 'removed_on_cart_page'),
    param({
      initialSlugs: [BACKPACK, BIKE_LIGHT],
      removeSlugs: [BACKPACK],
      removeFrom: 'inventory',
      readdSlug: BACKPACK,
      cycles: 1,
      expectedCount: '2',
      expectedNames: ['Sauce Labs Bike Light', 'Sauce Labs Backpack'], // re-added item is listed last
    }, 'other_item_stays_in_cart'),
    param({
      initialSlugs: [BACKPACK],
      removeSlugs: [BACKPACK],
      removeFrom: 'inventory',
      readdSlug: BACKPACK,
      cycles: 3,
      expectedCount: '1',
      expectedNames: ['Sauce Labs Backpack'],
    }, 'repeated_remove_and_readd'),
    param({
      initialSlugs: [BACKPACK, BIKE_LIGHT],
      removeSlugs: [BACKPACK, BIKE_LIGHT],
      removeFrom: 'inventory',
      readdSlug: BACKPACK,
      cycles: 1,
      expectedCount: '1',
      expectedNames: ['Sauce Labs Backpack'],
    }, 'other_removed_item_stays_removed'),
  ], {
    annotation: doc(
      'A removed product can be re-added and is counted and listed exactly once. The edge and negative cases ' +
        'matter because a remove/re-add could duplicate the item, disturb other cart items, or bring back ' +
        'other removed products.',
    ),
  }, ({ initialSlugs, removeSlugs, removeFrom, readdSlug, cycles, expectedCount, expectedNames }) => async ({
    loggedInInventoryPage: page,
  }) => {
    await test.step(`1. Add ${initialSlugs.length} product(s) to the cart`, async () => {
      for (const slug of initialSlugs) {
        await page.addToCart(slug);
      }
    });

    await test.step(`2. Remove on the ${removeFrom} page and re-add '${readdSlug}', ${cycles} time(s)`, async () => {
      for (let cycle = 0; cycle < cycles; cycle += 1) {
        await page.removeProducts(removeSlugs, removeFrom);
        await page.addToCart(readdSlug);
      }
    });

    await test.step(`3. Assert the cart badge reads ${expectedCount}`, async () => {
      await expect(page.cartBadge).toHaveText(expectedCount);
    });

    const cartPage = await test.step('4. Open the cart page', async () => page.goToCart());

    await test.step(`5. Assert the cart lists ${JSON.stringify(expectedNames)}`, async () => {
      await expect(cartPage.itemNames).toHaveText(expectedNames);
    });
  });
});
