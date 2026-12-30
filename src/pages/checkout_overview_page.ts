import type { Locator } from '@playwright/test';
import { BasePage } from './base_page';
// Circular with cart_page: safe, because CartPage is only used inside a method.
import { CartPage } from './cart_page';
import { CheckoutCompletePage } from './checkout_complete_page';
import { SiteHeader } from './site_header';

/** Checkout step 2: the totals, a discount code and placing the order. */
export class CheckoutOverviewPage extends BasePage {
  get header(): SiteHeader {
    return new SiteHeader(this.page);
  }

  /** The names of the products in the order. */
  get itemNames(): Locator {
    return this.locatorAll('line').getByRole('link');
  }

  /** The name and postal code the order goes to. */
  get deliverTo(): Locator {
    return this.page.getByRole('definition').nth(1);
  }

  get itemTotal(): Locator {
    return this.locator('item_total');
  }

  get total(): Locator {
    return this.locator('total');
  }

  get discountInput(): Locator {
    return this.locator('discount_input');
  }

  get discountError(): Locator {
    return this.page.getByText(/is not a discount code we know/);
  }

  get finishButton(): Locator {
    return this.locator('finish_button');
  }

  async applyDiscount(code: string): Promise<void> {
    await this.discountInput.fill(code);
    await this.locator('apply_button').click();
  }

  /** Place the order. */
  async finish(): Promise<CheckoutCompletePage> {
    await this.finishButton.click();
    return new CheckoutCompletePage(this.page);
  }

  /** Go back to the cart. */
  async cancel(): Promise<CartPage> {
    await this.locator('cancel_button').click();
    return new CartPage(this.page);
  }
}
