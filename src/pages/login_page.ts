import type { Locator } from '@playwright/test';
import { BasePage } from './base_page';
// Circular with inventory_page: safe, because InventoryPage is only used inside a method.
import { InventoryPage } from './inventory_page';
import { SiteHeader } from './site_header';

export class LoginPage extends BasePage {
  get header(): SiteHeader {
    return new SiteHeader(this.page);
  }

  // The form's fields and button have no data-testid, so use their labels.
  get usernameInput(): Locator {
    return this.page.getByLabel('Username');
  }

  get passwordInput(): Locator {
    return this.page.getByLabel('Password');
  }

  get loginButton(): Locator {
    return this.page.getByRole('button', { name: 'Sign in' });
  }

  /** The text of the error, without its close button. */
  get errorMessage(): Locator {
    return this.locator('error_box').getByText(/\w/);
  }

  /** Open the shop's address, which leads a signed-out visitor here. */
  async open(): Promise<void> {
    await this.goto('/');
  }

  /** Fill credentials and submit the login form. The page it returns is shown only when they are right. */
  async login(username: string, password: string): Promise<InventoryPage> {
    await this.usernameInput.fill(username);
    await this.passwordInput.fill(password);
    await this.loginButton.click();
    return new InventoryPage(this.page);
  }

  /** Click a name in the list of test accounts, which fills the form. */
  async pickAccount(username: string): Promise<void> {
    await this.page.getByRole('button', { name: username, exact: true }).click();
  }

  /** Close the error. */
  async dismissError(): Promise<void> {
    await this.locator('error_box').getByRole('button', { name: 'Dismiss' }).click();
  }
}
