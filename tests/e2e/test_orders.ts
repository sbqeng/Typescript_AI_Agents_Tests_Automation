import { doc, expect, param, parametrize, test } from '../fixtures';
import { orderWithStatus, type OrderStatus } from '../../src/api/orders';
import { FIRST_ORDER_ID, LAPIS } from '../../src/data/products';
import { discounted, formatPrice } from '../../src/utils/price_utils';

const TWO_LAPIS = [{ product_id: LAPIS.id, qty: 2 }];

/** My orders: paying and cancelling. The orders are placed over the API, as if on another device. */
test.describe('TestMyOrders', { tag: '@e2e' }, () => {
  parametrize('test_no_orders_yet', [param({ message: 'No orders yet.' }, 'new_customer')], {
    annotation: doc('Edge: a customer without orders is told so.'),
  }, ({ message }) => async ({ loggedInInventoryPage }) => {
    const ordersPage = await test.step('1. Open My orders', async () => loggedInInventoryPage.header.goToOrders());
    await test.step('2. Expect the message', async () => {
      await expect(ordersPage.emptyMessage).toHaveText(message);
    });
  });

  parametrize('test_order_can_be_paid', [param({ before: 'created', after: 'paid', toast: `Order ${FIRST_ORDER_ID} paid.` }, 'not_paid')], {
    annotation: doc('An unpaid order can be paid here, once.'),
  }, ({ before, after, toast }) => async ({ loggedInInventoryPage, annaApi }) => {
    const { id } = await test.step('1. Place an order without paying', async () => orderWithStatus(annaApi, 'created', TWO_LAPIS));
    const ordersPage = await test.step(`2. Open My orders and expect it to be ${before}`, async () => {
      const opened = await loggedInInventoryPage.header.goToOrders();
      await expect(opened.status(id)).toHaveText(before);
      return opened;
    });
    await test.step(`3. Pay it and expect it to be ${after}`, async () => {
      await ordersPage.pay(id);
      await expect(ordersPage.header.toast).toHaveText(toast);
      await expect(ordersPage.status(id)).toHaveText(after);
      await expect(ordersPage.payButton(id)).toBeHidden();
    });
  });

  parametrize<{ status: OrderStatus; discountCode?: string; toast: string }>('test_order_can_be_cancelled', [
    param({ status: 'created', toast: `Order ${FIRST_ORDER_ID} cancelled.` }, 'not_paid'),
    param({ status: 'paid', toast: `Order ${FIRST_ORDER_ID} cancelled, ${formatPrice(2 * LAPIS.price)} refunded.` }, 'paid'),
    param({
      status: 'paid',
      discountCode: 'TILE25',
      toast: `Order ${FIRST_ORDER_ID} cancelled, ${formatPrice(discounted(2 * LAPIS.price, 'TILE25'))} refunded.`,
    }, 'paid_with_discount'),
  ], {
    annotation: doc('Cancelling says how much is refunded, which is nothing for an unpaid order. The order stays in the list as cancelled.'),
  }, ({ status, discountCode, toast }) => async ({ loggedInInventoryPage, annaApi }) => {
    const { id } = await test.step(`1. Make an order that is ${status}`, async () => orderWithStatus(annaApi, status, TWO_LAPIS, { discountCode }));
    const ordersPage = await test.step('2. Cancel it in My orders', async () => {
      const opened = await loggedInInventoryPage.header.goToOrders();
      await opened.cancel(id);
      return opened;
    });
    await test.step(`3. Expect '${toast}'`, async () => {
      await expect(ordersPage.header.toast).toHaveText(toast);
    });
    await test.step('4. Expect the order to be cancelled', async () => {
      await expect(ordersPage.status(id)).toHaveText('cancelled');
    });
  });

  parametrize('test_shipped_order_cannot_be_changed', [param({ status: 'shipped' }, 'shipped')], {
    annotation: doc('Negative: a shipped order offers neither Pay nor Cancel.'),
  }, ({ status }) => async ({ loggedInInventoryPage, annaApi }) => {
    const { id } = await test.step('1. Ship an order', async () => orderWithStatus(annaApi, 'shipped', TWO_LAPIS));
    const ordersPage = await test.step('2. Open My orders', async () => loggedInInventoryPage.header.goToOrders());
    await test.step('3. Expect no buttons', async () => {
      await expect(ordersPage.status(id)).toHaveText(status);
      await expect(ordersPage.payButton(id)).toBeHidden();
      await expect(ordersPage.cancelButton(id)).toBeHidden();
    });
  });
});
