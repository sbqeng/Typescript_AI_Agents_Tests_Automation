import { doc, expect, param, parametrize, test } from '../fixtures';
import { LAPIS, OBSIDIAN } from '../../src/data/products';

/** The side menu. */
test.describe('TestMenu', { tag: '@e2e' }, () => {
  parametrize('test_menu_closes_with_the_keyboard', [param({ open: 'true', closed: 'false' }, 'escape')], {
    annotation: doc('The menu opens with its button and closes with Escape, and tells assistive technology so.'),
  }, ({ open, closed }) => async ({ loggedInInventoryPage: { header } }) => {
    await test.step('1. Open the menu', async () => {
      await header.openMenu();
      await expect(header.menu).toBeVisible();
      await expect(header.menuButton).toHaveAttribute('aria-expanded', open);
    });
    await test.step('2. Press Escape and expect it to close', async () => {
      await header.closeMenuWithKeyboard();
      await expect(header.menuButton).toHaveAttribute('aria-expanded', closed);
    });
  });

  parametrize('test_about_lists_the_personas', [
    param({ heading: 'About Mosaic Market', personas: ['standard', 'locked', 'problem', 'slow', 'error', 'visual'] }, 'all_six'),
  ], {
    annotation: doc('The about page names every persona.'),
  }, ({ heading, personas }) => async ({ loggedInInventoryPage }) => {
    const aboutPage = await test.step('1. Open About', async () => loggedInInventoryPage.header.goToAbout());
    await test.step('2. Expect the personas', async () => {
      await expect(aboutPage.heading).toHaveText(heading);
      await expect(aboutPage.personas).toHaveText(personas);
    });
  });

  parametrize('test_reset_empties_the_cart', [param({ toast: 'App state reset: your cart is empty.' }, 'two_products')], {
    annotation: doc('Reset app state empties the cart and says so.'),
  }, ({ toast }) => async ({ loggedInInventoryPage }) => {
    await test.step('1. Fill the cart and reset', async () => {
      await loggedInInventoryPage.addToCart(LAPIS, OBSIDIAN);
      await loggedInInventoryPage.header.resetAppState();
    });
    await test.step('2. Expect the message and an empty cart', async () => {
      await expect(loggedInInventoryPage.header.toast).toHaveText(toast);
      await expect(loggedInInventoryPage.header.cartBadge).toHaveText('0');
      await expect(loggedInInventoryPage.addToCartButton(LAPIS)).toBeVisible();
    });
  });

  parametrize('test_all_patterns_leads_to_the_inventory', [param({ count: 6 }, 'from_the_cart')], {
    annotation: doc('All patterns in the menu leads from another screen to the inventory.'),
  }, ({ count }) => async ({ loggedInInventoryPage }) => {
    const inventoryPage = await test.step('1. Open the cart, then choose All patterns', async () =>
      (await loggedInInventoryPage.header.goToCart()).header.goToInventory());
    await test.step(`2. Expect ${count} patterns`, async () => {
      await expect(inventoryPage.itemNames).toHaveCount(count);
    });
  });
});
