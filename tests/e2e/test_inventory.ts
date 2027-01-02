import { expect, testsFrom } from '../cases';

const test = testsFrom('e2e/inventory.yaml');

test.each('sorting orders the products', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.sortBy(data.option);

  await expect(loggedInInventoryPage.itemNames).toHaveText(data.products);
});

test('the default sort is by name', async ({ loggedInInventoryPage, data }) => {
  await expect(loggedInInventoryPage.sortDropdown).toHaveValue(data.option);
  await expect(loggedInInventoryPage.itemNames).toHaveText(data.products);
});

test.each('the sort order survives a reload', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.sortBy(data.option);
  await loggedInInventoryPage.reload();

  await expect(loggedInInventoryPage.sortDropdown).toHaveValue(data.option);
  await expect(loggedInInventoryPage.itemNames).toHaveText(data.products);
});

test.each('search filters the products', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.search(data.text);

  await expect(loggedInInventoryPage.itemNames).toHaveText(data.products);
});

test('a search without a match can be cleared', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.search(data.text);
  await expect(loggedInInventoryPage.noResultsMessage).toHaveText(data.message);
  await expect(loggedInInventoryPage.itemNames).toHaveCount(0);

  await loggedInInventoryPage.clearSearch();

  await expect(loggedInInventoryPage.searchInput).toHaveValue('');
  await expect(loggedInInventoryPage.itemNames).toHaveText(data.products);
});

test('prices are shown per sheet', async ({ loggedInInventoryPage, data }) => {
  await expect(loggedInInventoryPage.itemPrices).toHaveText(data.prices);
});

test.each('the product page shows the product', async ({ loggedInInventoryPage, data }) => {
  const productPage = await loggedInInventoryPage.openProduct(data.product);
  await expect(productPage.heading).toHaveText(data.product);
  await expect(productPage.detail).toContainText(data.price);

  const inventoryPage = await productPage.backToInventory();

  await expect(inventoryPage.itemNames).toHaveCount(12);
});

test('the product page adds to the cart', async ({ loggedInInventoryPage, data }) => {
  const productPage = await loggedInInventoryPage.openProduct(data.product);
  await productPage.addToCart(data.product);

  await expect(productPage.header.cartBadge).toHaveText(data.badge);
  await expect(productPage.removeButton(data.product)).toBeVisible();
});

test('recommendations are shown', async ({ loggedInInventoryPage, data }) => {
  await expect(loggedInInventoryPage.recommendations).toHaveCount(data.count);
});

test('a sold out pattern cannot be added', async ({ loggedInInventoryPage, data }) => {
  await expect(loggedInInventoryPage.stockLabel(data.product)).toHaveText(data.label);
  await expect(loggedInInventoryPage.soldOutButton(data.product)).toHaveText(data.label);
  await expect(loggedInInventoryPage.soldOutButton(data.product)).toBeDisabled();
});

test('a low stock pattern says how many are left', async ({ loggedInInventoryPage, data }) => {
  await expect(loggedInInventoryPage.stockLabel(data.product)).toHaveText(data.label);
});

test.each('the cart stops at the sheets left', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.addToCart(data.product);
  const cartPage = await loggedInInventoryPage.header.goToCart();
  await cartPage.increase(data.product, data.plus);

  await expect(cartPage.quantity(data.product)).toHaveText(data.quantity);
  await expect(cartPage.header.cartBadge).toHaveText(data.quantity);
});

test('ordering the last sheets gives an order number', async ({ loggedInInventoryPage, data }) => {
  const completePage = await loggedInInventoryPage.orderMore(data.product, data.plus, { firstName: data.firstName, lastName: data.lastName, postalCode: data.postalCode });

  await expect(completePage.orderNumber).toHaveText(data.orderNumber);
});

test('ordering the last sheets sells a pattern out', async ({ loggedInInventoryPage, data }) => {
  const completePage = await loggedInInventoryPage.orderMore(data.product, data.plus, { firstName: data.firstName, lastName: data.lastName, postalCode: data.postalCode });
  const inventoryPage = await completePage.backToInventory();

  await expect(inventoryPage.stockLabel(data.product)).toHaveText(data.label);
  await expect(inventoryPage.soldOutButton(data.product)).toHaveText(data.label);
  await expect(inventoryPage.soldOutButton(data.product)).toBeDisabled();
});

test('the product page of a sold out pattern cannot add it', async ({ loggedInInventoryPage, data }) => {
  const productPage = await loggedInInventoryPage.openProduct(data.product);

  await expect(productPage.stockLabel(data.product)).toHaveText(data.label);
  await expect(productPage.soldOutButton(data.product)).toHaveText(data.label);
  await expect(productPage.soldOutButton(data.product)).toBeDisabled();
});
