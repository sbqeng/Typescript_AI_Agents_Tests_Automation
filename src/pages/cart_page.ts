import type { Locator } from '@playwright/test';
import { BasePage } from './base_page';
import { CheckoutInfoPage } from './checkout_info_page';
// Circular with inventory_page: safe, because InventoryPage is only used inside a method.
import { InventoryPage } from './inventory_page';

export class CartPage extends BasePage {
  get itemNames(): Locator {
    return this.locator('item_names');
  }

  get itemPrices(): Locator {
    return this.locator('item_prices');
  }

  get checkoutButton(): Locator {
    return this.locator('checkout_button');
  }

  get continueShoppingButton(): Locator {
    return this.locator('continue_shopping_button');
  }

  /** Remove a product from the cart by its slug. */
  async remove(productSlug: string): Promise<void> {
    await this.locator('remove_button', { slug: productSlug }).click();
  }

  /** Proceed to the checkout information step. */
  async goToCheckout(): Promise<CheckoutInfoPage> {
    await this.checkoutButton.click();
    return new CheckoutInfoPage(this.page);
  }

  /** Return to the inventory page. */
  async continueShopping(): Promise<InventoryPage> {
    await this.continueShoppingButton.click();
    return new InventoryPage(this.page);
  }
}
