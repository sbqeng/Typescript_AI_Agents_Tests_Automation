import { doc, expect, param, parametrize, test } from '../fixtures';
import { ALL_PRODUCTS } from '../../src/data/products';

/** Health, products and recommendations, which need no sign-in. */
test.describe('TestCatalogueApi', { tag: '@api' }, () => {
  parametrize('test_health', [param({ expected: { status: 'ok' } }, 'shop_is_up')], {
    annotation: doc('The health check says that the shop is up.'),
  }, ({ expected }) => async ({ shopApi }) => {
    const response = await test.step('1. Ask for the health', async () => shopApi.health());
    await test.step('2. Expect HTTP 200 and ok', async () => {
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual(expected);
    });
  });

  parametrize('test_products_match_the_catalogue', ALL_PRODUCTS.map((product, index) => param({ product, index }, product.name)), {
    annotation: doc('Every pattern is listed once, in order, with its number, name, price in cents, description and picture.'),
  }, ({ product, index }) => async ({ shopApi }) => {
    const products = await test.step('1. List the products', async () => (await shopApi.products()).json());
    await test.step(`2. Expect ${product.name} at place ${index + 1} of ${ALL_PRODUCTS.length}`, async () => {
      expect(products).toHaveLength(ALL_PRODUCTS.length);
      expect(products.at(index)).toEqual({ ...product, desc: expect.stringMatching(/\w/), art: expect.stringMatching(/\w/), colour: expect.stringMatching(/^#/) });
    });
  });

  parametrize('test_recommendations_are_known_products', [param({ count: 3 }, 'three_different')], {
    annotation: doc('The shop recommends three different patterns, all from its catalogue.'),
  }, ({ count }) => async ({ shopApi }) => {
    const ids = await test.step('1. Ask for recommendations', async (): Promise<number[]> =>
      (await (await shopApi.recommendations()).json()).map((product: { id: number }) => product.id));
    await test.step(`2. Expect ${count} different known products`, async () => {
      expect(new Set(ids).size).toBe(count);
      expect(ids).toHaveLength(count);
      expect(ALL_PRODUCTS.map((product) => product.id)).toEqual(expect.arrayContaining(ids));
    });
  });

  parametrize('test_recommendations_respond_quickly', [param({ budgetMs: 800 }, 'within_800_ms')], {
    annotation: doc("Recommendations answer within 0.8 seconds, the time that the shop's own tests allow."),
  }, ({ budgetMs }) => async ({ shopApi }) => {
    const elapsed = await test.step('1. Ask for recommendations and measure the time', async () => {
      const started = Date.now();
      expect((await shopApi.recommendations()).status()).toBe(200);
      return Date.now() - started;
    });
    await test.step(`2. Expect less than ${budgetMs} ms`, async () => {
      expect(elapsed).toBeLessThan(budgetMs);
    });
  });
});
