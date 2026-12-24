import type { Locator } from '@playwright/test';
import { BasePage } from './base_page';
import { CheckoutOverviewPage } from './checkout_overview_page';

export class CheckoutInfoPage extends BasePage {
  get firstNameInput(): Locator {
    return this.locator('first_name_input');
  }

  get lastNameInput(): Locator {
    return this.locator('last_name_input');
  }

  get postalCodeInput(): Locator {
    return this.locator('postal_code_input');
  }

  get continueButton(): Locator {
    return this.locator('continue_button');
  }

  get errorMessage(): Locator {
    return this.locator('error_message');
  }

  /** Fill the checkout information form without submitting it. */
  async fillInfo(firstName: string, lastName: string, postalCode: string): Promise<void> {
    await this.firstNameInput.fill(firstName);
    await this.lastNameInput.fill(lastName);
    await this.postalCodeInput.fill(postalCode);
  }

  /** Submit the checkout information form. */
  async continueToOverview(): Promise<CheckoutOverviewPage> {
    await this.continueButton.click();
    return new CheckoutOverviewPage(this.page);
  }
}
