import { doc, expect, param, parametrize, test } from '../fixtures';
import { randomCheckoutInfo } from '../../src/data/checkout_factory';
import { type DiscountCode, FIRST_ORDER_ID, LAPIS, MARBLE, type Product, SAFFRON, TERRACOTTA } from '../../src/data/products';
import type { CheckoutOverviewPage } from '../../src/pages/checkout_overview_page';
import type { InventoryPage } from '../../src/pages/inventory_page';
import { discounted, formatPrice } from '../../src/utils/price_utils';

const sum = (products: Product[]): number => products.reduce((total, product) => total + product.price, 0);

/** Put one sheet of each product in the cart and go to the overview, with random delivery details. */
async function goToOverview(inventoryPage: InventoryPage, products: Product[]): Promise<CheckoutOverviewPage> {
  await inventoryPage.addToCart(...products);
  const infoPage = await (await inventoryPage.header.goToCart()).goToCheckout();
  await infoPage.fillInfo(randomCheckoutInfo());
  return infoPage.continueToOverview();
}

/** Full journeys from the cart to the thank-you page, with the money checked on the way. */
test.describe('TestCheckoutJourney', { tag: '@e2e' }, () => {
  parametrize<{ products: Product[]; code: DiscountCode | '' }>('test_full_purchase_journey', [
    param({ products: [LAPIS], code: '' }, 'one_product'),
    param({ products: [LAPIS, TERRACOTTA, MARBLE], code: '' }, 'three_products'),
    param({ products: [MARBLE], code: 'MOSAIC10' }, 'with_mosaic10'),
    param({ products: [SAFFRON], code: 'TILE25' }, 'with_tile25'), // edge: the discount ends in half a cent
  ], {
    annotation: doc('The overview adds up the prices and the discount, and the order appears as paid, with that total, in My orders.'),
  }, ({ products, code }) => async ({ loggedInInventoryPage, annaApi }) => {
    const total = discounted(sum(products), code || undefined);
    const overviewPage = await test.step(`1. Take ${products.length} product(s) to the overview`, async () =>
      goToOverview(loggedInInventoryPage, products));
    await test.step(`2. Apply the code '${code}' and expect ${formatPrice(total)}`, async () => {
      await overviewPage.applyDiscount(code);
      await expect(overviewPage.itemNames).toHaveText(products.map((product) => product.name));
      await expect(overviewPage.itemTotal).toHaveText(formatPrice(sum(products)));
      await expect(overviewPage.total).toHaveText(formatPrice(total));
    });
    const completePage = await test.step('3. Place the order', async () => overviewPage.finish());
    await test.step(`4. Expect order ${FIRST_ORDER_ID} and an empty cart`, async () => {
      await expect(completePage.orderNumber).toHaveText(String(FIRST_ORDER_ID));
      await expect(completePage.header.cartBadge).toHaveText('0');
    });
    await test.step('5. Expect the paid order, with that total, over the API', async () => {
      expect(await (await annaApi.readOrder(FIRST_ORDER_ID)).json()).toMatchObject({ status: 'paid', total });
    });
  });

  parametrize('test_shop_thanks_the_shopper', [param({ heading: 'Thank you for your order!' }, 'heading')], {
    annotation: doc('After an order the shop says "Thank you for your order!".'),
  }, ({ heading }) => async ({ loggedInInventoryPage }) => {
    const completePage = await test.step('1. Buy a product', async () =>
      (await goToOverview(loggedInInventoryPage, [LAPIS])).finish());
    await test.step(`2. Expect '${heading}'`, async () => {
      await expect(completePage.heading).toHaveText(heading);
    });
  });

  parametrize('test_cancel_returns_to_the_cart', [param({ products: [LAPIS, MARBLE] }, 'two_products')], {
    annotation: doc('Cancel on the overview leads back to the cart, which keeps its products.'),
  }, ({ products }) => async ({ loggedInInventoryPage }) => {
    const cartPage = await test.step('1. Cancel on the overview', async () =>
      (await goToOverview(loggedInInventoryPage, products)).cancel());
    await test.step('2. Expect the cart with the products', async () => {
      await expect(cartPage.page).toHaveURL('/#/cart');
      await expect(cartPage.itemNames).toHaveText(products.map((product) => product.name));
    });
  });
});

/** What the checkout refuses. */
test.describe('TestCheckoutValidation', { tag: '@e2e' }, () => {
  parametrize('test_missing_required_field_blocks_checkout', [
    param({ info: { firstName: '', lastName: 'Tiler', postalCode: '10115' }, expectedError: 'First name is required' }, 'first_name'),
    param({ info: { firstName: 'Anna', lastName: '', postalCode: '10115' }, expectedError: 'Last name is required' }, 'last_name'),
    param({ info: { firstName: 'Anna', lastName: 'Tiler', postalCode: '' }, expectedError: 'Postal code is required' }, 'postal_code'),
    param({ info: { firstName: '', lastName: '', postalCode: '' }, expectedError: 'First name is required' }, 'all_empty'), // edge: the first one is named
    param({ info: { firstName: 'Anna', lastName: '   ', postalCode: '10115' }, expectedError: 'Last name is required' }, 'only_spaces'), // edge
  ], {
    annotation: doc('Negative: a blank field shows its error and keeps the shopper on this step.'),
  }, ({ info, expectedError }) => async ({ loggedInInventoryPage }) => {
    const infoPage = await test.step('1. Go to checkout with a product', async () => {
      await loggedInInventoryPage.addToCart(LAPIS);
      return (await loggedInInventoryPage.header.goToCart()).goToCheckout();
    });
    await test.step('2. Submit the form with a blank field', async () => {
      await infoPage.fillInfo(info);
      await infoPage.continueToOverview();
    });
    await test.step(`3. Expect the error '${expectedError}'`, async () => {
      await expect(infoPage.errorMessage).toHaveText(expectedError);
      await expect(infoPage.page).toHaveURL('/#/checkout/info');
    });
  });

  parametrize('test_unknown_discount_code_is_explained', [
    param({ code: 'FREESTUFF', error: 'FREESTUFF is not a discount code we know' }, 'made_up'),
    param({ code: 'TILE 25', error: 'TILE 25 is not a discount code we know' }, 'space_inside'), // edge
  ], {
    annotation: doc('Negative: an unknown code shows an error and leaves the total as it was.'),
  }, ({ code, error }) => async ({ loggedInInventoryPage }) => {
    const overviewPage = await test.step('1. Go to the overview', async () => goToOverview(loggedInInventoryPage, [LAPIS]));
    await test.step(`2. Apply '${code}' and expect the error`, async () => {
      await overviewPage.applyDiscount(code);
      await expect(overviewPage.discountError).toHaveText(error);
      await expect(overviewPage.total).toHaveText(formatPrice(LAPIS.price));
    });
  });

  parametrize('test_checkout_needs_a_cart', [param({ message: 'Your cart is empty.' }, 'empty_cart')], {
    annotation: doc('Negative: the address of the checkout leads to the cart when the cart is empty.'),
  }, ({ message }) => async ({ loggedInInventoryPage }) => {
    const cartPage = await test.step('1. Open the empty cart, then the address of the checkout', async () => {
      const opened = await loggedInInventoryPage.header.goToCart();
      await opened.goto('/#/checkout/info');
      return opened;
    });
    await test.step('2. Expect the empty cart', async () => {
      await expect(cartPage.page).toHaveURL('/#/cart');
      await expect(cartPage.emptyMessage).toHaveText(message);
    });
  });
});
