import type { Locator } from '@playwright/test';
import { BasePage } from './base_page';
import { SiteHeader } from './site_header';

/** My orders. */
export class OrdersPage extends BasePage {
  get header(): SiteHeader {
    return new SiteHeader(this.page);
  }

  /** Every order in the list, newest first. */
  get orders(): Locator {
    return this.locatorAll('order');
  }

  get emptyMessage(): Locator {
    return this.locator('empty_message').getByText('No orders yet.');
  }

  /** 'created', 'paid', 'shipped' or 'cancelled'. */
  status(orderId: number): Locator {
    return this.locator('status', { id: orderId });
  }

  payButton(orderId: number): Locator {
    return this.locator('pay_button', { id: orderId });
  }

  cancelButton(orderId: number): Locator {
    return this.locator('cancel_button', { id: orderId });
  }

  /** Go straight to this screen's address. */
  async open(): Promise<void> {
    await this.goto('/#/orders');
  }

  async pay(orderId: number): Promise<void> {
    await this.payButton(orderId).click();
  }

  async cancel(orderId: number): Promise<void> {
    await this.cancelButton(orderId).click();
  }
}
