import type { OrderItem, OrderOptions, ShopApi } from './client';

export type OrderStatus = 'created' | 'paid' | 'shipped' | 'cancelled';

/** Place an order and bring it to a status. Returns its number and total, and throws if a step fails. */
export async function orderWithStatus(
  api: ShopApi,
  status: OrderStatus,
  items: OrderItem[],
  options: OrderOptions = {},
): Promise<{ id: number; total: number }> {
  const response = await api.createOrder(items, options);
  if (!response.ok()) throw new Error(`the order was not created: ${response.status()} ${await response.text()}`);
  const { id, total } = await response.json();
  const steps = {
    created: [],
    paid: [() => api.payOrder(id)],
    shipped: [() => api.payOrder(id), () => api.shipOrder(id)],
    cancelled: [() => api.cancelOrder(id)],
  }[status];
  for (const step of steps) {
    const answer = await step();
    if (!answer.ok()) throw new Error(`order ${id} did not become ${status}: ${answer.status()} ${await answer.text()}`);
  }
  return { id, total };
}
