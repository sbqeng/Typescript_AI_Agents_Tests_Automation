import type { Locator } from '@playwright/test';
import { BasePage } from './base_page';
import { CheckoutCompletePage } from './checkout_complete_page';

export class CheckoutOverviewPage extends BasePage {
  get itemNames(): Locator {
    return this.locator('item_names');
  }

  get itemPrices(): Locator {
    return this.locator('item_prices');
  }

  get subtotalLabel(): Locator {
    return this.locator('subtotal_label');
  }

  get taxLabel(): Locator {
    return this.locator('tax_label');
  }

  get totalLabel(): Locator {
    return this.locator('total_label');
  }

  get finishButton(): Locator {
    return this.locator('finish_button');
  }

  /** Complete the order. */
  async finish(): Promise<CheckoutCompletePage> {
    await this.finishButton.click();
    return new CheckoutCompletePage(this.page);
  }
}
