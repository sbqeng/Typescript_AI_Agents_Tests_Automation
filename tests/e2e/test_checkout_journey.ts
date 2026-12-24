import { doc, expect, param, parametrize, test } from '../fixtures';
import { randomCheckoutInfo } from '../../src/data/checkout_factory';
import { calculateTax, calculateTotal, parsePrice } from '../../src/utils/price_utils';

const BACKPACK = 'sauce-labs-backpack';
const BIKE_LIGHT = 'sauce-labs-bike-light';
const ONESIE = 'sauce-labs-onesie';

/** Full login→cart→checkout→confirmation journeys, verifying the money math on the way. */
test.describe('TestCheckoutJourney', { tag: '@e2e' }, () => {
  parametrize('test_full_purchase_journey', [
    param({ slugs: [BACKPACK] }, 'single_item'), // edge: one line item
    param({ slugs: [BACKPACK, BIKE_LIGHT] }, 'two_items'),
    param({ slugs: [BACKPACK, BIKE_LIGHT, ONESIE] }, 'three_items'),
  ], {
    annotation: doc(
      "For any cart, the overview's subtotal/tax/total agree with our own calculation, and finishing the order " +
        "reaches the 'Thank you for your order!' confirmation.",
    ),
  }, ({ slugs }) => async ({ loggedInInventoryPage: page }) => {
    await test.step(`1. Add ${slugs.length} product(s) to the cart`, async () => {
      for (const slug of slugs) {
        await page.addToCart(slug);
      }
    });

    const infoPage = await test.step('2. Proceed from cart to the checkout information step', async () =>
      (await page.goToCart()).goToCheckout());

    const overviewPage = await test.step('3. Fill the checkout form with random valid details', async () => {
      const info = randomCheckoutInfo();
      await infoPage.fillInfo(info.firstName, info.lastName, info.postalCode);
      return infoPage.continueToOverview();
    });

    await test.step('4. Verify subtotal, tax, and total against our own computation', async () => {
      const prices = (await overviewPage.itemPrices.allInnerTexts()).map(parsePrice);
      const subtotal = prices.reduce((sum, price) => sum + price, 0);
      const expectedTax = calculateTax(subtotal);
      const expectedTotal = calculateTotal(subtotal, expectedTax);
      expect(parsePrice(await overviewPage.subtotalLabel.innerText())).toBe(subtotal);
      expect(parsePrice(await overviewPage.taxLabel.innerText())).toBe(expectedTax);
      expect(parsePrice(await overviewPage.totalLabel.innerText())).toBe(expectedTotal);
    });

    await test.step('5. Finish the order and expect the confirmation message', async () => {
      const completePage = await overviewPage.finish();
      await expect(completePage.completeHeader).toHaveText('Thank you for your order!');
    });
  });
});
