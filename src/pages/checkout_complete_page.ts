import type { Locator } from '@playwright/test';
import { BasePage } from './base_page';
// Circular with inventory_page: safe, because InventoryPage is only used inside a method.
import { InventoryPage } from './inventory_page';
import { SiteHeader } from './site_header';

/** Checkout step 3: the shop thanks the shopper. */
export class CheckoutCompletePage extends BasePage {
  get header(): SiteHeader {
    return new SiteHeader(this.page);
  }

  get heading(): Locator {
    return this.page.getByRole('heading', { level: 1 });
  }

  get orderNumber(): Locator {
    return this.locator('order_number');
  }

  async backToInventory(): Promise<InventoryPage> {
    await this.locator('back_home_button').click();
    return new InventoryPage(this.page);
  }
}
