import { expect, testsFrom } from '../cases';

const test = testsFrom('e2e/personas.yaml');

test('the error persona cannot remove', async ({ loginPage, data }) => {
  const inventoryPage = await loginPage.login(data.username, data.password);
  await inventoryPage.addToCart(data.product);
  await inventoryPage.removeFromCart(data.product);

  await expect(inventoryPage.header.toast).toHaveText(data.toast);
  await expect(inventoryPage.header.cartBadge).toHaveText(data.badge);
});

test('the error persona cannot order', async ({ loginPage, data }) => {
  const inventoryPage = await loginPage.login(data.username, data.password);
  const overviewPage = await inventoryPage.goToOverview(data.product);
  await overviewPage.finish();

  await expect(overviewPage.header.toast).toHaveText(data.toast);
  await expect(overviewPage.page).toHaveURL('/#/checkout/overview');
  await expect(overviewPage.header.cartBadge).toHaveText(data.badge);
});

test('the problem persona has a button that does nothing', async ({ loginPage, data }) => {
  const inventoryPage = await loginPage.login(data.username, data.password);
  await inventoryPage.addToCart(data.staysOut, data.goesIn);

  await expect(inventoryPage.header.cartBadge).toHaveText(data.badge);
  await expect(inventoryPage.addToCartButton(data.staysOut)).toBeVisible();
});
