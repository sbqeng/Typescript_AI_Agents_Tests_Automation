import type { Locator } from '@playwright/test';
import { AboutPage } from './about_page';
import { BasePage } from './base_page';
// Circular with the pages below: safe, because they are only used inside methods.
import { CartPage } from './cart_page';
import { InventoryPage } from './inventory_page';
import { LoginPage } from './login_page';
import { OrdersPage } from './orders_page';

/** What every screen shares: the bar at the top, the side menu and the short message (toast). */
export class SiteHeader extends BasePage {
  /** 'Signed in as anna' or 'Not signed in'. */
  get account(): Locator {
    return this.page.getByText(/^(Signed in as .+|Not signed in)$/);
  }

  /** The number of sheets in the cart: '0' when it is empty. */
  get cartBadge(): Locator {
    return this.locator('cart_badge');
  }

  get cartLink(): Locator {
    return this.locator('cart_link');
  }

  get menuButton(): Locator {
    return this.locator('menu_button');
  }

  /** The open side menu. Hidden while the menu is closed. */
  get menu(): Locator {
    return this.page.getByRole('navigation', { name: 'Menu' });
  }

  get toast(): Locator {
    return this.locator('toast');
  }

  get undoButton(): Locator {
    return this.locator('undo_button');
  }

  async goToCart(): Promise<CartPage> {
    await this.cartLink.click();
    return new CartPage(this.page);
  }

  async openMenu(): Promise<void> {
    await this.menuButton.click();
  }

  /** Press Escape, which closes the menu. */
  async closeMenuWithKeyboard(): Promise<void> {
    await this.page.keyboard.press('Escape');
  }

  /** Menu > All patterns. */
  async goToInventory(): Promise<InventoryPage> {
    await this.choose('all_patterns_link');
    return new InventoryPage(this.page);
  }

  /** Menu > My orders. */
  async goToOrders(): Promise<OrdersPage> {
    await this.choose('orders_link');
    return new OrdersPage(this.page);
  }

  /** Menu > About. */
  async goToAbout(): Promise<AboutPage> {
    await this.choose('about_link');
    return new AboutPage(this.page);
  }

  /** Menu > Reset app state. */
  async resetAppState(): Promise<void> {
    await this.choose('reset_button');
  }

  /** Menu > Log out. */
  async logout(): Promise<LoginPage> {
    await this.choose('logout_button');
    return new LoginPage(this.page);
  }

  private async choose(key: string): Promise<void> {
    await this.openMenu();
    await this.locator(key).click();
  }
}
