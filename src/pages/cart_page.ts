import type { Locator } from '@playwright/test';
import { productNamed, type ProductName } from '../data/products';
import { BasePage } from './base_page';
import { CheckoutInfoPage } from './checkout_info_page';
// Circular with inventory_page: safe, because InventoryPage is only used inside a method.
import { InventoryPage } from './inventory_page';
import { SiteHeader } from './site_header';

export class CartPage extends BasePage {
  get header(): SiteHeader {
    return new SiteHeader(this.page);
  }

  /** The names of the products in the cart. */
  get itemNames(): Locator {
    return this.locatorAll('line').getByRole('link');
  }

  get emptyMessage(): Locator {
    return this.locator('empty_message').getByText('Your cart is empty.');
  }

  get browseLink(): Locator {
    return this.locator('empty_message').getByRole('link', { name: 'Browse patterns' });
  }

  get checkoutButton(): Locator {
    return this.locator('checkout_button');
  }

  /** The number of sheets of a product. */
  quantity(product: ProductName): Locator {
    return this.locator('quantity', { id: productNamed(product).id });
  }

  async open(): Promise<void> {
    await this.goto('/#/cart');
  }

  /** Reload the page in the browser. */
  async reload(): Promise<void> {
    await this.page.reload();
  }

  /** Click + this many times. */
  async increase(product: ProductName, times = 1): Promise<void> {
    for (let i = 0; i < times; i += 1) await this.page.getByRole('button', { name: `One more ${product}` }).click();
  }

  /** Click − this many times. */
  async decrease(product: ProductName, times = 1): Promise<void> {
    for (let i = 0; i < times; i += 1) await this.page.getByRole('button', { name: `One fewer ${product}` }).click();
  }

  async remove(product: ProductName): Promise<void> {
    await this.locator('remove_button', { id: productNamed(product).id }).click();
  }

  async goToCheckout(): Promise<CheckoutInfoPage> {
    await this.checkoutButton.click();
    return new CheckoutInfoPage(this.page);
  }

  async continueShopping(): Promise<InventoryPage> {
    await this.locator('continue_shopping_button').click();
    return new InventoryPage(this.page);
  }
}
