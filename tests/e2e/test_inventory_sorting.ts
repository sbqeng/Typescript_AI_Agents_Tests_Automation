import { doc, expect, param, parametrize, test } from '../fixtures';
import { parsePrice } from '../../src/utils/price_utils';

/** Sort a copy ascending (or descending), comparing numbers numerically and strings by code unit. */
function sorted<T extends string | number>(values: T[], reverse: boolean): T[] {
  const ascending = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return reverse ? ascending.reverse() : ascending;
}

/** The sort dropdown reorders products by name or price, ascending or descending. */
test.describe('TestInventorySorting', { tag: '@e2e' }, () => {
  parametrize('test_sorting_orders_products', [
    param({ option: 'az', dimension: 'name', reverse: false }, 'name_a_to_z'),
    param({ option: 'za', dimension: 'name', reverse: true }, 'name_z_to_a'),
    param({ option: 'lohi', dimension: 'price', reverse: false }, 'price_low_to_high'),
    param({ option: 'hilo', dimension: 'price', reverse: true }, 'price_high_to_low'),
  ], {
    annotation: doc('Each sort option yields a list that matches our own sort of the same values.'),
  }, ({ option, dimension, reverse }) => async ({ loggedInInventoryPage: page }) => {
    await test.step(`1. Select sort order '${option}'`, async () => {
      await page.sortBy(option);
    });
    const values = await test.step(`2. Read the displayed ${dimension}s`, async (): Promise<(string | number)[]> =>
      dimension === 'name'
        ? page.itemNames.allInnerTexts()
        : (await page.itemPrices.allInnerTexts()).map(parsePrice));
    await test.step(`3. Assert the ${dimension}s are sorted (reverse=${reverse})`, async () => {
      expect(values).toEqual(sorted(values, reverse));
    });
  });

  parametrize('test_default_sort_state', [
    param({ facet: 'selected_value', expected: 'az' }, 'dropdown_defaults_to_az'),
    param({ facet: 'first_product', expected: 'Sauce Labs Backpack' }, 'first_product_is_backpack'),
  ], {
    annotation: doc('Edge: with no interaction, the page loads sorted Name (A to Z) by default.'),
  }, ({ facet, expected }) => async ({ loggedInInventoryPage: page }) => {
    const actual = await test.step(`1. Read the default ${facet}`, async () =>
      facet === 'selected_value' ? page.sortDropdown.inputValue() : page.itemNames.first().innerText());
    await test.step(`2. Assert it equals '${expected}'`, async () => {
      expect(actual).toBe(expected);
    });
  });

  parametrize('test_unknown_sort_option_is_rejected', [
    param({ bogusOption: 'price-descending' }, 'price-descending'),
    param({ bogusOption: 'ZA' }, 'ZA'),
  ], {
    annotation: doc("Negative: selecting an option the dropdown doesn't offer throws rather than silently no-ops."),
  }, ({ bogusOption }) => async ({ loggedInInventoryPage }) => {
    await test.step(`1. Attempt to select the unknown option '${bogusOption}' and expect a timeout error`, async () => {
      await expect(loggedInInventoryPage.sortBy(bogusOption, 2000)).rejects.toThrow('Timeout 2000ms exceeded');
    });
  });
});
