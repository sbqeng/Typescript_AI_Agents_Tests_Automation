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
