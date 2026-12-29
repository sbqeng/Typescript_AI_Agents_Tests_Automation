import type { Locator } from '@playwright/test';
import { productNamed, type ProductName } from '../data/products';
import { BasePage } from './base_page';
// Circular with inventory_page: safe, because InventoryPage is only used inside a method.
import { InventoryPage } from './inventory_page';
import { SiteHeader } from './site_header';

/** One pattern in detail. */
export class ProductPage extends BasePage {
  get header(): SiteHeader {
    return new SiteHeader(this.page);
  }

  get heading(): Locator {
    return this.page.getByRole('heading', { level: 1 });
  }

  /** The whole product: name, description, price and button. */
  get detail(): Locator {
    return this.locator('detail');
  }

  removeButton(product: ProductName): Locator {
    return this.locator('remove_button', { id: productNamed(product).id });
  }

  async addToCart(product: ProductName): Promise<void> {
    await this.locator('add_to_cart_button', { id: productNamed(product).id }).click();
  }

  async backToInventory(): Promise<InventoryPage> {
    await this.locator('back_link').click();
    return new InventoryPage(this.page);
  }
}
