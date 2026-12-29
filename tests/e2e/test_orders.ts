import { orderWithStatus } from '../../src/api/orders';
import { expect, testsFrom } from '../cases';

const test = testsFrom('e2e/orders.yaml');

test('no orders yet', async ({ loggedInInventoryPage, data }) => {
  const ordersPage = await loggedInInventoryPage.header.goToOrders();

  await expect(ordersPage.emptyMessage).toHaveText(data.message);
});

test('an order can be paid', async ({ loggedInInventoryPage, annaApi, data }) => {
  const { id } = await orderWithStatus(annaApi, 'created', data.items);
  const ordersPage = await loggedInInventoryPage.header.goToOrders();
  await expect(ordersPage.status(id)).toHaveText(data.before);

  await ordersPage.pay(id);

  await expect(ordersPage.header.toast).toHaveText(data.toast);
  await expect(ordersPage.status(id)).toHaveText(data.after);
  await expect(ordersPage.payButton(id)).toBeHidden();
});

test.each('an order can be cancelled', async ({ loggedInInventoryPage, annaApi, data }) => {
  const { id } = await orderWithStatus(annaApi, data.status, data.items, { discountCode: data.discountCode });
  const ordersPage = await loggedInInventoryPage.header.goToOrders();
  await ordersPage.cancel(id);

  await expect(ordersPage.header.toast).toHaveText(data.toast);
  await expect(ordersPage.status(id)).toHaveText('cancelled');
});

test('a shipped order cannot be changed', async ({ loggedInInventoryPage, annaApi, data }) => {
  const { id } = await orderWithStatus(annaApi, 'shipped', data.items);
  const ordersPage = await loggedInInventoryPage.header.goToOrders();

  await expect(ordersPage.status(id)).toHaveText(data.status);
  await expect(ordersPage.payButton(id)).toBeHidden();
  await expect(ordersPage.cancelButton(id)).toBeHidden();
});
