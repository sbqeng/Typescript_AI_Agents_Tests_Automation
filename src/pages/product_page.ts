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

  /** What the shop says about the stock: 'In stock', 'Only 3 left' or 'Sold out'. */
  stockLabel(product: ProductName): Locator {
    return this.locator('stock_label', { id: productNamed(product).id });
  }

  /** The disabled button of a product with no sheets left. */
  soldOutButton(product: ProductName): Locator {
    return this.locator('sold_out_button', { id: productNamed(product).id });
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
