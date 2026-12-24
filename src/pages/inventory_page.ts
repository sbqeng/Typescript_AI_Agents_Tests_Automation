import type { Locator } from '@playwright/test';
import { BasePage } from './base_page';
import { CartPage } from './cart_page';
import { LoginPage } from './login_page';

export class InventoryPage extends BasePage {
  get sortDropdown(): Locator {
    return this.locator('sort_dropdown');
  }

  get itemNames(): Locator {
    return this.locator('item_names');
  }

  get itemPrices(): Locator {
    return this.locator('item_prices');
  }

  get cartBadge(): Locator {
    return this.locator('cart_badge');
  }

  get cartLink(): Locator {
    return this.locator('cart_link');
  }

  get menuButton(): Locator {
    // The burger button has no data-test attribute, so use its accessible role/name.
    return this.page.getByRole('button', { name: 'Open Menu' });
  }

  get logoutLink(): Locator {
    return this.locator('logout_link');
  }

  /**
   * Select a sort order: 'az', 'za', 'lohi', or 'hilo'.
   *
   * `timeout` (ms) is forwarded to Playwright; pass a small value to fail fast when
   * asserting that an unknown option is rejected.
   */
  async sortBy(optionValue: string, timeout?: number): Promise<void> {
    await this.sortDropdown.selectOption(optionValue, timeout === undefined ? {} : { timeout });
  }

  /** Add a product to the cart by its slug, e.g. 'sauce-labs-backpack'. */
  async addToCart(productSlug: string): Promise<void> {
    await this.locator('add_to_cart_button', { slug: productSlug }).click();
  }

  /** Remove a product already in the cart by its slug. */
  async removeFromCart(productSlug: string): Promise<void> {
    await this.locator('remove_button', { slug: productSlug }).click();
  }

  /** Remove products on the 'inventory' page or on the 'cart' page, ending on the inventory page. */
  async removeProducts(productSlugs: string[], from: 'inventory' | 'cart'): Promise<void> {
    if (from === 'inventory') {
      for (const slug of productSlugs) await this.removeFromCart(slug);
      return;
    }
    const cartPage = await this.goToCart();
    for (const slug of productSlugs) await cartPage.remove(slug);
    await cartPage.continueShopping();
  }

  /** Return the number shown on the cart badge, or 0 if the cart is empty. */
  async cartItemCount(): Promise<number> {
    if ((await this.cartBadge.count()) === 0) {
      return 0;
    }
    return Number.parseInt(await this.cartBadge.innerText(), 10);
  }

  /** Open the burger menu, click Logout, and return the login page. */
  async logout(): Promise<LoginPage> {
    await this.menuButton.click();
    await this.logoutLink.click();
    return new LoginPage(this.page);
  }

  /** Navigate to the cart page. */
  async goToCart(): Promise<CartPage> {
    await this.cartLink.click();
    return new CartPage(this.page);
  }
}
