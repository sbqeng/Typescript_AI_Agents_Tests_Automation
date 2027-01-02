import { expect, testsFrom } from '../cases';

const test = testsFrom('api/catalogue_api.yaml');

test('the shop is up', async ({ shopApi, data }) => {
  const response = await shopApi.health();

  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ status: data.status });
});

test.each('products match the catalogue', async ({ shopApi, data }) => {
  const products = await (await shopApi.products()).json();

  expect(products).toHaveLength(12);
  expect(products.at(data.id - 1)).toEqual({
    id: data.id,
    name: data.name,
    price: data.price,
    desc: expect.stringMatching(/\w/),
    art: expect.stringMatching(/\w/),
    material: expect.stringMatching(/\w/),
    rooms: expect.any(Array),
    stock_label: data.stock,
    most_per_order: data.most,
  });
});

test('recommendations are known products', async ({ shopApi, data }) => {
  const products = await (await shopApi.recommendations()).json();
  const ids = products.map((product: { id: number }) => product.id);

  expect(ids).toHaveLength(data.count);
  expect(new Set(ids).size).toBe(data.count);
  expect(data.known).toEqual(expect.arrayContaining(ids));
});

test('recommendations respond quickly', async ({ shopApi, data }) => {
  const started = Date.now();
  const response = await shopApi.recommendations();
  const elapsed = Date.now() - started;

  expect(response.status()).toBe(200);
  expect(elapsed).toBeLessThan(data.budgetMs);
});
