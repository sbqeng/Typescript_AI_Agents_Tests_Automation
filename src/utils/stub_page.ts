import type { Page } from '@playwright/test';
import { BasePage } from '../pages/base_page';

/** Stands in for a Playwright Page: returns the test id it was asked for, as text. */
const fakePage = { getByTestId: (id: string | RegExp) => String(id) } as unknown as Page;

/** A BasePage without a browser or a JSON file, for the unit tests of locator() and locatorAll(). */
export class StubPage extends BasePage {
  constructor() {
    super(fakePage);
  }

  protected override loadLocators(): Record<string, string> {
    return { cart_link: 'cart-link', add_button: 'add-{id}', blank: '' };
  }
}
