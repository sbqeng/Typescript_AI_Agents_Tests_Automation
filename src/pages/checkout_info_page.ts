import type { Locator } from '@playwright/test';
import type { CheckoutInfo } from '../data/checkout_factory';
import { BasePage } from './base_page';
import { CheckoutOverviewPage } from './checkout_overview_page';
import { SiteHeader } from './site_header';

/** Checkout step 1: where the order goes. */
export class CheckoutInfoPage extends BasePage {
  get header(): SiteHeader {
    return new SiteHeader(this.page);
  }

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

  /** The text of the error, without its close button. */
  get errorMessage(): Locator {
    return this.locator('error_box').getByText(/\w/);
  }

  /** Go straight to this screen's address. */
  async open(): Promise<void> {
    await this.goto('/#/checkout/info');
  }

  /** Fill the form without submitting it. */
  async fillInfo({ firstName, lastName, postalCode }: CheckoutInfo): Promise<void> {
    await this.firstNameInput.fill(firstName);
    await this.lastNameInput.fill(lastName);
    await this.postalCodeInput.fill(postalCode);
  }

  /** Submit the form. */
  async continueToOverview(): Promise<CheckoutOverviewPage> {
    await this.continueButton.click();
    return new CheckoutOverviewPage(this.page);
  }
}
