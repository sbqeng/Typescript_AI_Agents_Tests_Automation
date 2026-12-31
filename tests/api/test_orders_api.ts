import { orderWithStatus } from '../../src/api/orders';
import { expect, testsFrom } from '../cases';

const test = testsFrom('api/orders_api.yaml');

test.each('an order adds up its items', async ({ annaApi, data }) => {
  const response = await annaApi.createOrder(data.items);
  const order = await response.json();

  expect(response.status()).toBe(201);
  expect(order).toMatchObject({ id: 1001, owner: 'anna', status: 'created', subtotal: data.total, total: data.total, refunded: 0 });
  expect(order.items.map((item: { name: string }) => item.name)).toEqual(data.names);
});

test.each('a discount code is applied', async ({ annaApi, data }) => {
  const order = await (await annaApi.createOrder(data.items, { discountCode: data.typed })).json();

  expect(order.total).toBe(data.total);
  expect(order.discount_code).toBe(data.code);
});

test.each('a wrong order is refused', async ({ annaApi, data }) => {
  const response = await annaApi.createOrder(data.items, { discountCode: data.discountCode });

  expect(response.status()).toBe(400);
  expect(await response.json()).toEqual({ error: data.error });
});

test.each('an order beyond the stock is refused', async ({ annaApi, data }) => {
  const response = await annaApi.createOrder(data.items);

  expect(response.status()).toBe(409);
  expect(await response.json()).toEqual({ error: data.error });
});

test('the last sheets in stock can be ordered', async ({ annaApi, data }) => {
  const response = await annaApi.createOrder(data.items);

  expect(response.status()).toBe(201);
  expect(await response.json()).toMatchObject({ total: data.total });
});

test('delivery details are kept', async ({ annaApi, data }) => {
  const order = await (await annaApi.createOrder(data.items, { shipTo: data.shipTo })).json();

  expect(order.ship_to).toEqual(data.shipTo);
});

test.each('delivery details must be complete', async ({ annaApi, data }) => {
  const response = await annaApi.createOrder(data.items, { shipTo: data.shipTo });

  expect(response.status()).toBe(400);
  expect(await response.json()).toEqual({ error: data.error });
});

test.each('paying charges the total once', async ({ annaApi, data }) => {
  const { id } = await orderWithStatus(annaApi, 'created', data.items);
  const paid = await annaApi.payOrder(id);
  const charges = await annaApi.listCharges(id);

  expect(await paid.json()).toMatchObject({ id, status: 'paid' });
  expect(await charges.json()).toEqual([{ order_id: id, amount: data.total }]);
});

test('a paid order cannot be paid again', async ({ annaApi, data }) => {
  const { id } = await orderWithStatus(annaApi, 'paid', data.items);
  const response = await annaApi.payOrder(id);
  const charges = await annaApi.listCharges(id);

  expect(response.status()).toBe(409);
  expect(await response.json()).toEqual({ error: data.error });
  expect(await charges.json()).toHaveLength(data.charges);
});

test('a paid order ships', async ({ annaApi, data }) => {
  const { id } = await orderWithStatus(annaApi, 'paid', data.items);
  const response = await annaApi.shipOrder(id);

  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ id, status: data.status });
});

test.each('only paid orders ship', async ({ annaApi, data }) => {
  const { id } = await orderWithStatus(annaApi, data.status, data.items);
  const response = await annaApi.shipOrder(id);

  expect(response.status()).toBe(409);
  expect(await response.json()).toEqual({ error: data.error });
});

test.each('cancelling refunds what was paid', async ({ annaApi, data }) => {
  const { id } = await orderWithStatus(annaApi, data.status, data.items, { discountCode: data.discountCode });
  const response = await annaApi.cancelOrder(id);

  expect(response.status()).toBe(200);
  expect(await response.json()).toMatchObject({ id, status: 'cancelled', refunded: data.refunded });
});

test.each('some orders cannot be cancelled', async ({ annaApi, data }) => {
  const { id } = await orderWithStatus(annaApi, data.status, data.items);
  const response = await annaApi.cancelOrder(id);
  const order = await annaApi.readOrder(id);

  expect(response.status()).toBe(409);
  expect(await response.json()).toEqual({ error: data.error });
  expect(await order.json()).toMatchObject({ status: data.status });
});

test.each('my orders list every status', async ({ annaApi, data }) => {
  const { id } = await orderWithStatus(annaApi, data.status, data.items);
  const orders = await annaApi.listOrders();

  expect(await orders.json()).toEqual([expect.objectContaining({ id, status: data.status })]);
});

test('each customer lists only their own orders', async ({ annaApi, bobApi, data }) => {
  const { id } = await orderWithStatus(annaApi, 'created', data.annaItems);
  await orderWithStatus(bobApi, 'created', data.bobItems);
  const orders = await annaApi.listOrders();

  expect(await orders.json()).toEqual([expect.objectContaining({ id })]);
});

test.each('orders of others look missing', async ({ annaApi, bobApi, data }) => {
  const { id } = await orderWithStatus(annaApi, 'created', data.items);
  const response = await bobApi.useOrder(data.action, id);

  expect(response.status()).toBe(404);
  expect(await response.json()).toEqual({ error: data.error });
});

test.each('an unknown order is not found', async ({ annaApi, data }) => {
  const response = await annaApi.useOrder(data.action, data.id);

  expect(response.status()).toBe(404);
  expect(await response.json()).toEqual({ error: data.error });
});
