import { expect, testsFrom } from '../cases';

const test = testsFrom('e2e/menu.yaml');

test('the menu closes with the keyboard', async ({ loggedInInventoryPage, data }) => {
  const { header } = loggedInInventoryPage;
  await header.openMenu();
  await expect(header.menu).toBeVisible();
  await expect(header.menuButton).toHaveAttribute('aria-expanded', data.open);

  await header.closeMenuWithKeyboard();

  await expect(header.menuButton).toHaveAttribute('aria-expanded', data.closed);
});

test('about lists the personas', async ({ loggedInInventoryPage, data }) => {
  const aboutPage = await loggedInInventoryPage.header.goToAbout();

  await expect(aboutPage.heading).toHaveText(data.heading);
  await expect(aboutPage.personas).toHaveText(data.personas);
});

test('reset empties the cart', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.addToCart(...data.products);
  await loggedInInventoryPage.header.resetAppState();

  await expect(loggedInInventoryPage.header.toast).toHaveText(data.toast);
  await expect(loggedInInventoryPage.header.cartBadge).toHaveText(data.badge);
  await expect(loggedInInventoryPage.addToCartButton(data.products[0])).toBeVisible();
});

test('all patterns leads to the inventory', async ({ loggedInInventoryPage, data }) => {
  const cartPage = await loggedInInventoryPage.header.goToCart();
  const inventoryPage = await cartPage.header.goToInventory();

  await expect(inventoryPage.itemNames).toHaveCount(data.count);
});
