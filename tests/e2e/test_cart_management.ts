import { expect, testsFrom } from '../cases';

const test = testsFrom('e2e/cart_management.yaml');

test.each('added products are counted and listed', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.addToCart(...data.products);
  await expect(loggedInInventoryPage.header.cartBadge).toHaveText(data.badge);

  const cartPage = await loggedInInventoryPage.header.goToCart();

  await expect(cartPage.itemNames).toHaveText(data.products);
});

test.each('removing on the inventory page', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.addToCart(...data.added);
  await loggedInInventoryPage.removeFromCart(...data.removed);

  await expect(loggedInInventoryPage.header.cartBadge).toHaveText(data.badge);
  await expect(loggedInInventoryPage.addToCartButton(data.removed[0])).toBeVisible();
});

test('an empty cart offers a way back', async ({ loggedInInventoryPage, data }) => {
  const cartPage = await loggedInInventoryPage.header.goToCart();
  await expect(cartPage.emptyMessage).toHaveText(data.message);
  await expect(cartPage.checkoutButton).toBeHidden();

  await cartPage.browseLink.click();

  await expect(cartPage.page).toHaveURL('/#/inventory');
});

test.each('quantity changes in the cart', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.addToCart(data.product);
  const cartPage = await loggedInInventoryPage.header.goToCart();
  await cartPage.increase(data.product, data.plus);
  await cartPage.decrease(data.product, data.minus);

  await expect(cartPage.quantity(data.product)).toHaveText(data.quantity);
  await expect(cartPage.header.cartBadge).toHaveText(data.quantity);
});

test('the last sheet removes the line', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.addToCart(data.product, data.stays);
  const cartPage = await loggedInInventoryPage.header.goToCart();
  await cartPage.decrease(data.product);

  await expect(cartPage.itemNames).toHaveText([data.stays]);
});

test.each('a removed line can be undone', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.addToCart(data.product);
  const cartPage = await loggedInInventoryPage.header.goToCart();
  await cartPage.increase(data.product, data.plus);

  await cartPage.remove(data.product);
  await expect(cartPage.header.toast).toContainText(data.toast);
  await expect(cartPage.itemNames).toHaveCount(0);

  await cartPage.header.undoButton.click();
  await expect(cartPage.quantity(data.product)).toHaveText(data.quantity);
  await expect(cartPage.header.cartBadge).toHaveText(data.quantity);
});

test('the cart survives a reload', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.addToCart(...data.products);
  const cartPage = await loggedInInventoryPage.header.goToCart();
  await cartPage.reload();

  await expect(cartPage.itemNames).toHaveText(data.products);
  await expect(cartPage.header.cartBadge).toHaveText(data.badge);
});

test('continue shopping keeps the cart', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.addToCart(data.product);
  const cartPage = await loggedInInventoryPage.header.goToCart();
  const inventoryPage = await cartPage.continueShopping();

  await expect(inventoryPage.page).toHaveURL('/#/inventory');
  await expect(inventoryPage.header.cartBadge).toHaveText(data.badge);
});
