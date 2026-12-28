import { doc, expect, param, parametrize, test } from '../fixtures';
import { ALL_PRODUCTS, LAPIS, MARBLE, OBSIDIAN, type Product, SAFFRON, TERRACOTTA, VERDIGRIS } from '../../src/data/products';
import type { SortOption } from '../../src/pages/inventory_page';
import { formatPrice } from '../../src/utils/price_utils';

const names = (products: readonly Product[]): string[] => products.map((product) => product.name);
const A_TO_Z = [LAPIS, MARBLE, OBSIDIAN, SAFFRON, TERRACOTTA, VERDIGRIS];
const CHEAPEST_FIRST = [TERRACOTTA, SAFFRON, LAPIS, VERDIGRIS, OBSIDIAN, MARBLE];

/** The sort dropdown reorders the patterns by name or price. */
test.describe('TestInventorySorting', { tag: '@e2e' }, () => {
  parametrize<{ option: SortOption; expected: Product[] }>('test_sorting_orders_products', [
    param({ option: 'az', expected: A_TO_Z }, 'name_a_to_z'),
    param({ option: 'za', expected: A_TO_Z.toReversed() }, 'name_z_to_a'),
    param({ option: 'lohi', expected: CHEAPEST_FIRST }, 'price_low_to_high'),
    param({ option: 'hilo', expected: CHEAPEST_FIRST.toReversed() }, 'price_high_to_low'),
  ], {
    annotation: doc('Each option puts all six patterns in the order that it names.'),
  }, ({ option, expected }) => async ({ loggedInInventoryPage }) => {
    await test.step(`1. Sort by '${option}'`, async () => {
      await loggedInInventoryPage.sortBy(option);
    });
    await test.step(`2. Expect ${names(expected).join(', ')}`, async () => {
      await expect(loggedInInventoryPage.itemNames).toHaveText(names(expected));
    });
  });

  parametrize('test_default_sort_is_by_name', [param({ option: 'az', expected: A_TO_Z }, 'first_visit')], {
    annotation: doc('Edge: before anybody sorts, the patterns are in order from A to Z.'),
  }, ({ option, expected }) => async ({ loggedInInventoryPage }) => {
    await test.step('1. Expect the option A to Z and its order', async () => {
      await expect(loggedInInventoryPage.sortDropdown).toHaveValue(option);
      await expect(loggedInInventoryPage.itemNames).toHaveText(names(expected));
    });
  });

  parametrize<{ option: SortOption; expected: Product[] }>('test_sort_order_survives_a_reload', [
    param({ option: 'za', expected: A_TO_Z.toReversed() }, 'by_name'),
    param({ option: 'hilo', expected: CHEAPEST_FIRST.toReversed() }, 'by_price'),
  ], {
    annotation: doc('The chosen order is remembered when the page is reloaded.'),
  }, ({ option, expected }) => async ({ loggedInInventoryPage }) => {
    await test.step(`1. Sort by '${option}' and reload`, async () => {
      await loggedInInventoryPage.sortBy(option);
      await loggedInInventoryPage.reload();
    });
    await test.step('2. Expect the same option and order', async () => {
      await expect(loggedInInventoryPage.sortDropdown).toHaveValue(option);
      await expect(loggedInInventoryPage.itemNames).toHaveText(names(expected));
    });
  });
});

/** The search box filters the patterns while the shopper types. */
test.describe('TestInventorySearch', { tag: '@e2e' }, () => {
  parametrize('test_search_filters_products', [
    param({ text: 'marble', expected: [MARBLE] }, 'by_name'),
    param({ text: 'MARBLE', expected: [MARBLE] }, 'capitals'), // edge
    param({ text: '  lapis ', expected: [LAPIS] }, 'spaces_around'), // edge
    param({ text: 'corners', expected: [SAFFRON] }, 'by_description'), // only in Saffron's description
    param({ text: '', expected: A_TO_Z }, 'empty_shows_all'), // edge
  ], {
    annotation: doc('Only patterns with the text in their name or description stay, in any case and without spaces around it.'),
  }, ({ text, expected }) => async ({ loggedInInventoryPage }) => {
    await test.step(`1. Search for '${text}'`, async () => {
      await loggedInInventoryPage.search(text);
    });
    await test.step(`2. Expect ${names(expected).join(', ')}`, async () => {
      await expect(loggedInInventoryPage.itemNames).toHaveText(names(expected));
    });
  });

  parametrize('test_search_without_a_match_can_be_cleared', [param({ text: 'velvet', message: 'No pattern matches “velvet”.' }, 'velvet')], {
    annotation: doc('Negative: a text that no pattern has shows a message, and its button brings all patterns back.'),
  }, ({ text, message }) => async ({ loggedInInventoryPage }) => {
    await test.step(`1. Search for '${text}' and expect the message`, async () => {
      await loggedInInventoryPage.search(text);
      await expect(loggedInInventoryPage.noResultsMessage).toHaveText(message);
      await expect(loggedInInventoryPage.itemNames).toHaveCount(0);
    });
    await test.step('2. Clear the search and expect all patterns', async () => {
      await loggedInInventoryPage.clearSearch();
      await expect(loggedInInventoryPage.searchInput).toHaveValue('');
      await expect(loggedInInventoryPage.itemNames).toHaveText(names(A_TO_Z));
    });
  });
});

/** What the inventory and a pattern's own page show. */
test.describe('TestProducts', { tag: '@e2e' }, () => {
  parametrize('test_prices_are_shown_per_sheet', [param({ products: A_TO_Z }, 'all_patterns')], {
    annotation: doc('Every pattern shows its price for one sheet.'),
  }, ({ products }) => async ({ loggedInInventoryPage }) => {
    await test.step('1. Expect the price of every pattern, in the order shown', async () => {
      await expect(loggedInInventoryPage.itemPrices).toHaveText(products.map((product) => `${formatPrice(product.price)} / sheet`));
    });
  });

  parametrize('test_product_page_shows_the_product', ALL_PRODUCTS.map((product) => param({ product }, product.name)), {
    annotation: doc('A click on a pattern opens its page, with its name and price. The way back leads to all patterns.'),
  }, ({ product }) => async ({ loggedInInventoryPage }) => {
    const productPage = await test.step(`1. Open ${product.name}`, async () => loggedInInventoryPage.openProduct(product));
    await test.step('2. Expect its name and price', async () => {
      await expect(productPage.heading).toHaveText(product.name);
      await expect(productPage.detail).toContainText(`${formatPrice(product.price)} per sheet, VAT included`);
    });
    await test.step('3. Go back and expect all patterns', async () => {
      await productPage.backToInventory();
      await expect(loggedInInventoryPage.itemNames).toHaveCount(ALL_PRODUCTS.length);
    });
  });

  parametrize('test_product_page_adds_to_cart', [param({ product: LAPIS, badge: '1' }, 'lapis')], {
    annotation: doc("Adding from the pattern's own page counts it in the cart and offers to remove it."),
  }, ({ product, badge }) => async ({ loggedInInventoryPage }) => {
    const productPage = await test.step(`1. Open ${product.name} and add it`, async () => {
      const opened = await loggedInInventoryPage.openProduct(product);
      await opened.addToCart(product);
      return opened;
    });
    await test.step(`2. Expect the badge ${badge} and a Remove button`, async () => {
      await expect(productPage.header.cartBadge).toHaveText(badge);
      await expect(productPage.removeButton(product)).toBeVisible();
    });
  });

  parametrize('test_recommendations_are_shown', [param({ count: 3 }, 'three_patterns')], {
    annotation: doc("Three patterns are recommended under 'Picked for you'."),
  }, ({ count }) => async ({ loggedInInventoryPage }) => {
    await test.step(`1. Expect ${count} recommended patterns`, async () => {
      await expect(loggedInInventoryPage.recommendations).toHaveCount(count);
    });
  });
});
