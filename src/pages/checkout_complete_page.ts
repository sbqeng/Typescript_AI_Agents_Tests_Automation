import type { Locator } from '@playwright/test';
import { BasePage } from './base_page';

export class CheckoutCompletePage extends BasePage {
  get completeHeader(): Locator {
    return this.locator('complete_header');
  }

  get backHomeButton(): Locator {
    return this.locator('back_home_button');
  }
}
