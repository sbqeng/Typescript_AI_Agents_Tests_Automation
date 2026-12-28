import { doc, expect, param, parametrize, test } from '../fixtures';
import type { OrderItem, ShopApi } from '../../src/api/client';
import { orderWithStatus, type OrderStatus } from '../../src/api/orders';
import { type DiscountCode, FIRST_ORDER_ID, LAPIS, MARBLE, MAX_QUANTITY, OBSIDIAN, TERRACOTTA } from '../../src/data/products';
import { discounted } from '../../src/utils/price_utils';

const ONE_LAPIS = [{ product_id: LAPIS.id, qty: 1 }];
const TWO_LAPIS = [{ product_id: LAPIS.id, qty: 2 }];
const TWO_MARBLE = [{ product_id: MARBLE.id, qty: 2 }];
const SHIP_TO = { first_name: 'Anna', last_name: 'Tiler', postal_code: '10115' };
const UNKNOWN_ORDER_ID = 424242;

/** Everything a customer can do with an order. */
const ACTIONS = [
  param({ act: (api: ShopApi, id: number) => api.readOrder(id) }, 'read'),
  param({ act: (api: ShopApi, id: number) => api.payOrder(id) }, 'pay'),
  param({ act: (api: ShopApi, id: number) => api.shipOrder(id) }, 'ship'),
  param({ act: (api: ShopApi, id: number) => api.cancelOrder(id) }, 'cancel'),
  param({ act: (api: ShopApi, id: number) => api.listCharges(id) }, 'charges'),
];

/** Placing orders: prices, discount codes and what is refused. */
test.describe('TestCreateOrderApi', { tag: '@api' }, () => {
  parametrize('test_order_adds_up_its_items', [
    param({ items: ONE_LAPIS, names: [LAPIS.name], total: LAPIS.price }, 'one_sheet'),
    param({
      items: [{ product_id: LAPIS.id, qty: 2 }, { product_id: TERRACOTTA.id, qty: 1 }],
      names: [LAPIS.name, TERRACOTTA.name],
      total: 2 * LAPIS.price + TERRACOTTA.price,
    }, 'two_patterns'),
    param({ items: [{ product_id: LAPIS.id, qty: MAX_QUANTITY }], names: [LAPIS.name], total: MAX_QUANTITY * LAPIS.price }, 'most_sheets'), // edge
  ], {
    annotation: doc('A new order belongs to its customer, lists its items, and costs the sum of their prices.'),
  }, ({ items, names, total }) => async ({ annaApi }) => {
    const response = await test.step('1. Place the order', async () => annaApi.createOrder(items));
    await test.step(`2. Expect HTTP 201 and a total of ${total} cents`, async () => {
      expect(response.status()).toBe(201);
      const order = await response.json();
      expect(order).toMatchObject({ id: FIRST_ORDER_ID, owner: 'anna', status: 'created', subtotal: total, total, refunded: 0 });
      expect(order.items.map((item: { name: string }) => item.name)).toEqual(names);
    });
  });

  parametrize<{ typed: string; code: DiscountCode }>('test_discount_code_is_applied', [
    param({ typed: 'TILE25', code: 'TILE25' }, 'tile25'),
    param({ typed: 'MOSAIC10', code: 'MOSAIC10' }, 'mosaic10'),
    param({ typed: 'tile25', code: 'TILE25' }, 'small_letters'), // edge
    param({ typed: '  Tile25 ', code: 'TILE25' }, 'spaces_around'), // edge
  ], {
    annotation: doc('A code lowers the total. It works in any case and with spaces around it, and is stored in capitals.'),
  }, ({ typed, code }) => async ({ annaApi }) => {
    const order = await test.step(`1. Place an order with the code '${typed}'`, async () =>
      (await annaApi.createOrder(TWO_MARBLE, { discountCode: typed })).json());
    await test.step(`2. Expect ${code} and the lower total`, async () => {
      expect(order.total).toBe(discounted(2 * MARBLE.price, code));
      expect(order.discount_code).toBe(code);
    });
  });

  parametrize<{ items: OrderItem[]; discountCode?: string; error: string }>('test_wrong_order_is_refused', [
    param({ items: [], error: 'an order needs at least one item' }, 'no_items'),
    param({ items: [{ product_id: 99, qty: 1 }], error: 'unknown product 99' }, 'unknown_product'),
    param({ items: [{ product_id: LAPIS.id, qty: 0 }], error: 'qty must be a whole number from 1 to 20' }, 'no_sheets'),
    param({ items: [{ product_id: LAPIS.id, qty: MAX_QUANTITY + 1 }], error: 'qty must be a whole number from 1 to 20' }, 'too_many_sheets'),
    param({ items: [{ product_id: LAPIS.id, qty: '2' }], error: 'qty must be a whole number from 1 to 20' }, 'quantity_as_text'),
    param({ items: ONE_LAPIS, discountCode: 'FREESTUFF', error: 'unknown discount code FREESTUFF' }, 'unknown_code'),
  ], {
    annotation: doc('Negative: an order without items, or with an unknown pattern, quantity or code, gets 400 and the reason.'),
  }, ({ items, discountCode, error }) => async ({ annaApi }) => {
    const response = await test.step('1. Place the order', async () => annaApi.createOrder(items, { discountCode }));
    await test.step(`2. Expect HTTP 400: '${error}'`, async () => {
      expect(response.status()).toBe(400);
      expect(await response.json()).toEqual({ error });
    });
  });

  parametrize('test_delivery_details_are_kept', [param({ shipTo: SHIP_TO }, 'complete')], {
    annotation: doc('The delivery details sent with an order are stored on it.'),
  }, ({ shipTo }) => async ({ annaApi }) => {
    const order = await test.step('1. Place an order with delivery details', async () =>
      (await annaApi.createOrder(ONE_LAPIS, { shipTo })).json());
    await test.step('2. Expect the same details on the order', async () => {
      expect(order.ship_to).toEqual(shipTo);
    });
  });

  parametrize('test_delivery_details_must_be_complete', [
    param({ shipTo: { ...SHIP_TO, first_name: '  ' }, error: 'First name is required' }, 'first_name'),
    param({ shipTo: { ...SHIP_TO, last_name: '  ' }, error: 'Last name is required' }, 'last_name'),
    param({ shipTo: { ...SHIP_TO, postal_code: '  ' }, error: 'Postal code is required' }, 'postal_code'),
  ], {
    annotation: doc('Negative: a field with only spaces counts as missing, and the answer names it.'),
  }, ({ shipTo, error }) => async ({ annaApi }) => {
    const response = await test.step('1. Place an order with one blank field', async () => annaApi.createOrder(ONE_LAPIS, { shipTo }));
    await test.step(`2. Expect HTTP 400: '${error}'`, async () => {
      expect(response.status()).toBe(400);
      expect(await response.json()).toEqual({ error });
    });
  });
});

/** Paying, shipping and cancelling an order. */
test.describe('TestOrderLifeCycleApi', { tag: '@api' }, () => {
  parametrize('test_paying_charges_the_total_once', [
    param({ items: ONE_LAPIS, total: LAPIS.price }, 'one_sheet'),
    param({ items: TWO_LAPIS, total: 2 * LAPIS.price }, 'two_sheets'),
  ], {
    annotation: doc('Paying marks the order paid and makes one charge for its total.'),
  }, ({ items, total }) => async ({ annaApi }) => {
    const { id } = await test.step('1. Place an order', async () => orderWithStatus(annaApi, 'created', items));
    await test.step('2. Pay it and expect it to be paid', async () => {
      expect(await (await annaApi.payOrder(id)).json()).toMatchObject({ id, status: 'paid' });
    });
    await test.step(`3. Expect one charge of ${total} cents`, async () => {
      expect(await (await annaApi.listCharges(id)).json()).toEqual([{ order_id: id, amount: total }]);
    });
  });

  parametrize('test_paid_order_cannot_be_paid_again', [param({ charges: 1 }, 'paid_twice')], {
    annotation: doc('Negative: a second payment gets 409 and charges nothing more.'),
  }, ({ charges }) => async ({ annaApi }) => {
    const { id } = await test.step('1. Place and pay an order', async () => orderWithStatus(annaApi, 'paid', ONE_LAPIS));
    await test.step('2. Pay it again and expect HTTP 409', async () => {
      const response = await annaApi.payOrder(id);
      expect(response.status()).toBe(409);
      expect(await response.json()).toEqual({ error: `order ${id} is paid` });
    });
    await test.step(`3. Expect ${charges} charge`, async () => {
      expect(await (await annaApi.listCharges(id)).json()).toHaveLength(charges);
    });
  });

  parametrize('test_paid_order_ships', [param({ expected: 'shipped' }, 'paid')], {
    annotation: doc('An order that is paid can be shipped.'),
  }, ({ expected }) => async ({ annaApi }) => {
    const { id } = await test.step('1. Place and pay an order', async () => orderWithStatus(annaApi, 'paid', ONE_LAPIS));
    const response = await test.step('2. Ship it', async () => annaApi.shipOrder(id));
    await test.step(`3. Expect HTTP 200 and ${expected}`, async () => {
      expect(response.status()).toBe(200);
      expect(await response.json()).toMatchObject({ id, status: expected });
    });
  });

  parametrize<{ status: OrderStatus }>('test_only_paid_orders_ship', [
    param({ status: 'created' }, 'not_paid'),
    param({ status: 'shipped' }, 'already_shipped'),
    param({ status: 'cancelled' }, 'cancelled'),
  ], {
    annotation: doc('Negative: an order in any other status gets 409 and the reason.'),
  }, ({ status }) => async ({ annaApi }) => {
    const { id } = await test.step(`1. Make an order that is ${status}`, async () => orderWithStatus(annaApi, status, ONE_LAPIS));
    const response = await test.step('2. Ship it', async () => annaApi.shipOrder(id));
    await test.step('3. Expect HTTP 409 and the reason', async () => {
      expect(response.status()).toBe(409);
      expect(await response.json()).toEqual({ error: `only paid orders ship; order ${id} is ${status}` });
    });
  });

  parametrize<{ status: OrderStatus; discountCode?: string; refunded: number }>('test_cancelling_refunds_what_was_paid', [
    param({ status: 'created', refunded: 0 }, 'not_paid'),
    param({ status: 'paid', refunded: 2 * LAPIS.price }, 'paid'),
    param({ status: 'paid', discountCode: 'MOSAIC10', refunded: discounted(2 * LAPIS.price, 'MOSAIC10') }, 'paid_with_mosaic10'),
    param({ status: 'paid', discountCode: 'TILE25', refunded: discounted(2 * LAPIS.price, 'TILE25') }, 'paid_with_tile25'),
  ], {
    annotation: doc('A cancelled order refunds all that was paid for it, which is nothing when it was not paid.'),
  }, ({ status, discountCode, refunded }) => async ({ annaApi }) => {
    const { id } = await test.step(`1. Make an order that is ${status}`, async () => orderWithStatus(annaApi, status, TWO_LAPIS, { discountCode }));
    const response = await test.step('2. Cancel it', async () => annaApi.cancelOrder(id));
    await test.step(`3. Expect HTTP 200 and ${refunded} cents refunded`, async () => {
      expect(response.status()).toBe(200);
      expect(await response.json()).toMatchObject({ id, status: 'cancelled', refunded });
    });
  });

  parametrize<{ status: OrderStatus; error: (id: number) => string }>('test_some_orders_cannot_be_cancelled', [
    param({ status: 'shipped', error: () => 'shipped orders cannot be cancelled' }, 'shipped'),
    param({ status: 'cancelled', error: (id) => `order ${id} is already cancelled` }, 'already_cancelled'),
  ], {
    annotation: doc('Negative: a shipped or cancelled order gets 409 and keeps its status.'),
  }, ({ status, error }) => async ({ annaApi }) => {
    const { id } = await test.step(`1. Make an order that is ${status}`, async () => orderWithStatus(annaApi, status, ONE_LAPIS));
    await test.step('2. Cancel it and expect HTTP 409 with the reason', async () => {
      const response = await annaApi.cancelOrder(id);
      expect(response.status()).toBe(409);
      expect(await response.json()).toEqual({ error: error(id) });
    });
    await test.step(`3. Expect it to be still ${status}`, async () => {
      expect(await (await annaApi.readOrder(id)).json()).toMatchObject({ status });
    });
  });

  parametrize<{ status: OrderStatus }>('test_my_orders_lists_every_status', [
    param({ status: 'created' }, 'created'),
    param({ status: 'paid' }, 'paid'),
    param({ status: 'shipped' }, 'shipped'),
    param({ status: 'cancelled' }, 'cancelled'),
  ], {
    annotation: doc('An order stays in the list, with its status, whatever happens to it.'),
  }, ({ status }) => async ({ annaApi }) => {
    const { id } = await test.step(`1. Make an order that is ${status}`, async () => orderWithStatus(annaApi, status, ONE_LAPIS));
    const orders = await test.step('2. List the orders', async () => (await annaApi.listOrders()).json());
    await test.step(`3. Expect the order, ${status}`, async () => {
      expect(orders.map((order: { id: number; status: string }) => [order.id, order.status])).toEqual([[id, status]]);
    });
  });
});

/** Customers can't see or change each other's orders. */
test.describe('TestOrderOwnershipApi', { tag: '@api' }, () => {
  parametrize('test_each_customer_lists_only_their_own_orders', [param({ item: { product_id: OBSIDIAN.id, qty: 1 } }, 'two_customers')], {
    annotation: doc("A customer's list leaves out the orders of other customers."),
  }, ({ item }) => async ({ annaApi, bobApi }) => {
    const mine = await test.step('1. Place an order as anna, and one as bob', async () => {
      const order = await orderWithStatus(annaApi, 'created', ONE_LAPIS);
      await orderWithStatus(bobApi, 'created', [item]);
      return order;
    });
    await test.step("2. Expect only anna's order in her list", async () => {
      const orders = await (await annaApi.listOrders()).json();
      expect(orders.map((order: { id: number }) => order.id)).toEqual([mine.id]);
    });
  });

  parametrize('test_orders_of_others_look_missing', ACTIONS, {
    annotation: doc("Negative: whatever bob tries with anna's order, he gets 404, as if it didn't exist."),
  }, ({ act }) => async ({ annaApi, bobApi }) => {
    const { id } = await test.step('1. Place an order as anna', async () => orderWithStatus(annaApi, 'created', ONE_LAPIS));
    const response = await test.step('2. Use it as bob', async () => act(bobApi, id));
    await test.step(`3. Expect HTTP 404: 'order ${FIRST_ORDER_ID} not found'`, async () => {
      expect(response.status()).toBe(404);
      expect(await response.json()).toEqual({ error: `order ${id} not found` });
    });
  });

  parametrize('test_unknown_order_is_not_found', ACTIONS, {
    annotation: doc('Negative: an order number that the shop never gave out gets 404.'),
  }, ({ act }) => async ({ annaApi }) => {
    const response = await test.step(`1. Use the order number ${UNKNOWN_ORDER_ID}`, async () => act(annaApi, UNKNOWN_ORDER_ID));
    await test.step(`2. Expect HTTP 404: 'order ${UNKNOWN_ORDER_ID} not found'`, async () => {
      expect(response.status()).toBe(404);
      expect(await response.json()).toEqual({ error: `order ${UNKNOWN_ORDER_ID} not found` });
    });
  });
});
