import type { Locator } from '@playwright/test';
import { BasePage } from './base_page';

export class LoginPage extends BasePage {
  get usernameInput(): Locator {
    return this.locator('username_input');
  }

  get passwordInput(): Locator {
    return this.locator('password_input');
  }

  get loginButton(): Locator {
    return this.locator('login_button');
  }

  get errorMessage(): Locator {
    return this.locator('error_message');
  }

  /** Navigate to the login page. */
  async open(): Promise<void> {
    await this.goto('/');
  }

  /** Fill credentials and submit the login form. */
  async login(username: string, password: string): Promise<void> {
    await this.usernameInput.fill(username);
    await this.passwordInput.fill(password);
    await this.loginButton.click();
  }
}
