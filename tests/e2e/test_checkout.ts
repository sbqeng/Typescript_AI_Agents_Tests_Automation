import { parsePrice } from '../../src/utils/price_utils';
import { expect, testsFrom } from '../cases';

const test = testsFrom('e2e/checkout.yaml');

test.each('a full purchase', async ({ loggedInInventoryPage, annaApi, data }) => {
  const overviewPage = await loggedInInventoryPage.goToOverview(...data.products);
  await overviewPage.applyDiscount(data.code);
  await expect(overviewPage.itemNames).toHaveText(data.products);
  await expect(overviewPage.itemTotal).toHaveText(data.itemTotal);
  await expect(overviewPage.total).toHaveText(data.total);

  const completePage = await overviewPage.finish();
  await expect(completePage.orderNumber).toHaveText('1001');
  await expect(completePage.header.cartBadge).toHaveText('0');

  const order = await annaApi.readOrder(1001);
  expect(await order.json()).toMatchObject({ status: 'paid', total: parsePrice(data.total) });
});

test('the shop thanks the shopper', async ({ loggedInInventoryPage, data }) => {
  const overviewPage = await loggedInInventoryPage.goToOverview(data.product);
  const completePage = await overviewPage.finish();

  await expect(completePage.heading).toHaveText(data.heading);
});

test('cancel returns to the cart', async ({ loggedInInventoryPage, data }) => {
  const overviewPage = await loggedInInventoryPage.goToOverview(...data.products);
  const cartPage = await overviewPage.cancel();

  await expect(cartPage.page).toHaveURL('/#/cart');
  await expect(cartPage.itemNames).toHaveText(data.products);
});

test.each('a missing required field blocks the checkout', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.addToCart('Lapis Hexagon');
  const cartPage = await loggedInInventoryPage.header.goToCart();
  const infoPage = await cartPage.goToCheckout();
  await infoPage.fillInfo({ firstName: data.firstName, lastName: data.lastName, postalCode: data.postalCode });
  await infoPage.continueToOverview();

  await expect(infoPage.errorMessage).toHaveText(data.message);
  await expect(infoPage.page).toHaveURL('/#/checkout/info');
});

test.each('an unknown discount code is explained', async ({ loggedInInventoryPage, data }) => {
  const overviewPage = await loggedInInventoryPage.goToOverview(data.product);
  await overviewPage.applyDiscount(data.code);

  await expect(overviewPage.discountError).toHaveText(data.message);
  await expect(overviewPage.total).toHaveText(data.total);
});

test('the checkout needs a cart', async ({ loggedInInventoryPage, data }) => {
  const cartPage = await loggedInInventoryPage.header.goToCart();
  await cartPage.goto('/#/checkout/info');

  await expect(cartPage.page).toHaveURL('/#/cart');
  await expect(cartPage.emptyMessage).toHaveText(data.message);
});
