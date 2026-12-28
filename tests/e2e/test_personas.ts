import { doc, expect, param, parametrize, test } from '../fixtures';
import { randomCheckoutInfo } from '../../src/data/checkout_factory';
import { LAPIS, TERRACOTTA } from '../../src/data/products';
import { ERROR_USER, PROBLEM_USER } from '../../src/data/users';

/** The quirks that the shop's README describes for its personas. Other accounts don't have them. */
test.describe('TestPersonas', { tag: '@e2e' }, () => {
  parametrize('test_error_persona_cannot_remove', [param({ user: ERROR_USER, toast: 'Sorry, that item could not be removed.' }, 'error')], {
    annotation: doc('For this persona, removing from the cart shows an error and the product stays.'),
  }, ({ user, toast }) => async ({ loginPage, loggedInInventoryPage }) => {
    await test.step(`1. Log in as ${user.username}, add a product and remove it`, async () => {
      await loggedInInventoryPage.header.logout();
      await loginPage.login(user.username, user.password);
      await loggedInInventoryPage.addToCart(LAPIS);
      await loggedInInventoryPage.removeFromCart(LAPIS);
    });
    await test.step('2. Expect the error and the product in the cart', async () => {
      await expect(loggedInInventoryPage.header.toast).toHaveText(toast);
      await expect(loggedInInventoryPage.header.cartBadge).toHaveText('1');
    });
  });

  parametrize('test_error_persona_cannot_order', [
    param({ user: ERROR_USER, toast: 'Something went wrong placing your order. Please try again.' }, 'error'),
  ], {
    annotation: doc('For this persona, placing an order shows an error and keeps the overview and the cart.'),
  }, ({ user, toast }) => async ({ loginPage, loggedInInventoryPage }) => {
    const infoPage = await test.step(`1. Log in as ${user.username} and go to checkout`, async () => {
      await loggedInInventoryPage.header.logout();
      await loginPage.login(user.username, user.password);
      await loggedInInventoryPage.addToCart(LAPIS);
      return (await loggedInInventoryPage.header.goToCart()).goToCheckout();
    });
    const overviewPage = await test.step('2. Fill in the details and place the order', async () => {
      await infoPage.fillInfo(randomCheckoutInfo());
      const opened = await infoPage.continueToOverview();
      await opened.finish();
      return opened;
    });
    await test.step('3. Expect the error, still on the overview', async () => {
      await expect(overviewPage.header.toast).toHaveText(toast);
      await expect(overviewPage.page).toHaveURL('/#/checkout/overview');
      await expect(overviewPage.header.cartBadge).toHaveText('1');
    });
  });

  parametrize('test_problem_persona_has_a_button_that_does_nothing', [param({ user: PROBLEM_USER, badge: '1' }, 'problem')], {
    annotation: doc('For this persona, some Add buttons do nothing: Terracotta stays out of the cart, and Lapis goes in.'),
  }, ({ user, badge }) => async ({ loginPage, loggedInInventoryPage }) => {
    await test.step(`1. Log in as ${user.username} and add two products`, async () => {
      await loggedInInventoryPage.header.logout();
      await loginPage.login(user.username, user.password);
      await loggedInInventoryPage.addToCart(TERRACOTTA, LAPIS);
    });
    await test.step(`2. Expect the badge ${badge} and Terracotta still to add`, async () => {
      await expect(loggedInInventoryPage.header.cartBadge).toHaveText(badge);
      await expect(loggedInInventoryPage.addToCartButton(TERRACOTTA)).toBeVisible();
    });
  });
});
