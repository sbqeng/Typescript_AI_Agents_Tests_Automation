import { doc, expect, param, parametrize, test } from '../fixtures';
import { LAPIS, MARBLE, MAX_QUANTITY, OBSIDIAN, type Product, TERRACOTTA } from '../../src/data/products';

const names = (products: Product[]): string[] => products.map((product) => product.name);

/** Adding, counting and removing products, on the inventory page and in the cart. */
test.describe('TestCartManagement', { tag: '@e2e' }, () => {
  parametrize<{ products: Product[]; badge: string }>('test_added_products_are_counted_and_listed', [
    param({ products: [LAPIS], badge: '1' }, 'one_product'),
    param({ products: [LAPIS, TERRACOTTA], badge: '2' }, 'two_products'),
    param({ products: [OBSIDIAN, LAPIS, MARBLE], badge: '3' }, 'three_products'),
  ], {
    annotation: doc('The badge counts the sheets, and the cart lists the products in the order they were added.'),
  }, ({ products, badge }) => async ({ loggedInInventoryPage }) => {
    await test.step(`1. Add ${names(products).join(', ')}`, async () => {
      await loggedInInventoryPage.addToCart(...products);
    });
    await test.step(`2. Expect the badge ${badge}`, async () => {
      await expect(loggedInInventoryPage.header.cartBadge).toHaveText(badge);
    });
    await test.step('3. Open the cart and expect the products', async () => {
      const cartPage = await loggedInInventoryPage.header.goToCart();
      await expect(cartPage.itemNames).toHaveText(names(products));
    });
  });

  parametrize<{ added: Product[]; removed: Product[]; badge: string }>('test_removing_on_the_inventory_page', [
    param({ added: [LAPIS], removed: [LAPIS], badge: '0' }, 'only_product'),
    param({ added: [LAPIS, TERRACOTTA], removed: [LAPIS], badge: '1' }, 'one_of_two'),
    param({ added: [LAPIS, TERRACOTTA, MARBLE], removed: [LAPIS, TERRACOTTA, MARBLE], badge: '0' }, 'all_three'),
  ], {
    annotation: doc('Removing products lowers the badge by those products only, and they can be added again.'),
  }, ({ added, removed, badge }) => async ({ loggedInInventoryPage }) => {
    await test.step(`1. Add ${names(added).join(', ')}, then remove ${names(removed).join(', ')}`, async () => {
      await loggedInInventoryPage.addToCart(...added);
      await loggedInInventoryPage.removeFromCart(...removed);
    });
    await test.step(`2. Expect the badge ${badge} and an Add button`, async () => {
      await expect(loggedInInventoryPage.header.cartBadge).toHaveText(badge);
      await expect(loggedInInventoryPage.addToCartButton(removed[0])).toBeVisible();
    });
  });

  parametrize('test_empty_cart_offers_a_way_back', [param({ message: 'Your cart is empty.' }, 'nothing_added')], {
    annotation: doc('Edge: an empty cart says so, offers no checkout, and links to the patterns.'),
  }, ({ message }) => async ({ loggedInInventoryPage }) => {
    const cartPage = await test.step('1. Open the empty cart', async () => loggedInInventoryPage.header.goToCart());
    await test.step('2. Expect the message and no checkout', async () => {
      await expect(cartPage.emptyMessage).toHaveText(message);
      await expect(cartPage.checkoutButton).toBeHidden();
    });
    await test.step('3. Follow the link and expect the inventory', async () => {
      await cartPage.browseLink.click();
      await expect(cartPage.page).toHaveURL('/#/inventory');
    });
  });

  parametrize('test_quantity_changes_in_the_cart', [
    param({ up: 2, down: 0, quantity: '3' }, 'up'),
    param({ up: 2, down: 1, quantity: '2' }, 'up_and_down'),
    param({ up: MAX_QUANTITY, down: 0, quantity: '20' }, 'stops_at_twenty'), // edge: one more click than allowed
  ], {
    annotation: doc('Plus and minus change the number of sheets, up to 20, and the badge follows.'),
  }, ({ up, down, quantity }) => async ({ loggedInInventoryPage }) => {
    const cartPage = await test.step('1. Add one sheet and open the cart', async () => {
      await loggedInInventoryPage.addToCart(LAPIS);
      return loggedInInventoryPage.header.goToCart();
    });
    await test.step(`2. Click plus ${up} time(s) and minus ${down} time(s)`, async () => {
      await cartPage.increase(LAPIS, up);
      await cartPage.decrease(LAPIS, down);
    });
    await test.step(`3. Expect ${quantity} sheets`, async () => {
      await expect(cartPage.quantity(LAPIS)).toHaveText(quantity);
      await expect(cartPage.header.cartBadge).toHaveText(quantity);
    });
  });

  parametrize('test_last_sheet_removes_the_line', [param({ stays: [TERRACOTTA] }, 'other_line_stays')], {
    annotation: doc('Edge: minus on the last sheet takes the product out, and the others stay.'),
  }, ({ stays }) => async ({ loggedInInventoryPage }) => {
    const cartPage = await test.step('1. Add two products and open the cart', async () => {
      await loggedInInventoryPage.addToCart(LAPIS, ...stays);
      return loggedInInventoryPage.header.goToCart();
    });
    await test.step(`2. Click minus on ${LAPIS.name}`, async () => {
      await cartPage.decrease(LAPIS);
    });
    await test.step(`3. Expect only ${names(stays).join(', ')}`, async () => {
      await expect(cartPage.itemNames).toHaveText(names(stays));
    });
  });

  parametrize('test_removed_line_can_be_undone', [
    param({ quantity: '1', increase: 0 }, 'one_sheet'),
    param({ quantity: '3', increase: 2 }, 'three_sheets'),
  ], {
    annotation: doc('Removing a product in the cart says so, and Undo brings it back with all its sheets.'),
  }, ({ quantity, increase }) => async ({ loggedInInventoryPage }) => {
    const cartPage = await test.step(`1. Put ${quantity} sheet(s) in the cart`, async () => {
      await loggedInInventoryPage.addToCart(LAPIS);
      const opened = await loggedInInventoryPage.header.goToCart();
      await opened.increase(LAPIS, increase);
      return opened;
    });
    await test.step('2. Remove the product and expect the message', async () => {
      await cartPage.remove(LAPIS);
      await expect(cartPage.header.toast).toContainText(`${LAPIS.name} removed from your cart.`);
      await expect(cartPage.itemNames).toHaveCount(0);
    });
    await test.step(`3. Undo and expect ${quantity} sheet(s) again`, async () => {
      await cartPage.header.undoButton.click();
      await expect(cartPage.quantity(LAPIS)).toHaveText(quantity);
      await expect(cartPage.header.cartBadge).toHaveText(quantity);
    });
  });

  parametrize('test_cart_survives_a_reload', [param({ products: [LAPIS, OBSIDIAN], badge: '2' }, 'two_products')], {
    annotation: doc('Reloading the page keeps the cart.'),
  }, ({ products, badge }) => async ({ loggedInInventoryPage }) => {
    const cartPage = await test.step('1. Fill the cart, open it and reload', async () => {
      await loggedInInventoryPage.addToCart(...products);
      const opened = await loggedInInventoryPage.header.goToCart();
      await opened.reload();
      return opened;
    });
    await test.step('2. Expect the same products and badge', async () => {
      await expect(cartPage.itemNames).toHaveText(names(products));
      await expect(cartPage.header.cartBadge).toHaveText(badge);
    });
  });

  parametrize('test_continue_shopping_keeps_the_cart', [param({ badge: '1' }, 'one_product')], {
    annotation: doc('Continue shopping leads back to the patterns, and the cart stays as it was.'),
  }, ({ badge }) => async ({ loggedInInventoryPage }) => {
    await test.step('1. Add a product, open the cart and continue shopping', async () => {
      await loggedInInventoryPage.addToCart(LAPIS);
      await (await loggedInInventoryPage.header.goToCart()).continueShopping();
    });
    await test.step(`2. Expect the inventory and the badge ${badge}`, async () => {
      await expect(loggedInInventoryPage.page).toHaveURL('/#/inventory');
      await expect(loggedInInventoryPage.header.cartBadge).toHaveText(badge);
    });
  });
});
