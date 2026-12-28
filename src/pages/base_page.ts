import fs from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';

const LOCATORS_DIR = path.resolve(__dirname, '..', 'locators');
const PLACEHOLDER = /\{(\w+)\}/g;

/** Raised when a locator key is unknown or a templated value is missing a placeholder. */
export class LocatorKeyError extends Error {
  override name = 'LocatorKeyError';
}

/** `LoginPage` -> `login_page`: the class name decides which locators JSON file is loaded. */
export function toSnakeCase(className: string): string {
  return className.replace(/(?<!^)(?=[A-Z])/g, '_').toLowerCase();
}

export class BasePage {
  protected readonly locators: Record<string, string>;

  constructor(readonly page: Page) {
    this.locators = this.loadLocators();
  }

  protected loadLocators(): Record<string, string> {
    const file = path.join(LOCATORS_DIR, `${toSnakeCase(this.constructor.name)}.json`);
    return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string>;
  }

  /** Open a path of the shop, e.g. '/#/cart'. */
  async goto(urlPath = '/'): Promise<void> {
    // tests/fixtures.ts sets the address of the worker's shop as the browser's baseURL. The './' keeps
    // every path on it: '//host' alone would open another site.
    await this.page.goto(`./${urlPath.replace(/^\//, '')}`);
  }

  /**
   * Resolve a named locator from this page's JSON file, by its `data-testid` value.
   *
   * Pass placeholders for templated entries, e.g. locator('add_to_cart_button', { id: 1 }).
   * Throws LocatorKeyError instead of returning a locator that silently matches nothing.
   */
  locator(key: string, placeholders: Record<string, string | number> = {}): Locator {
    return this.page.getByTestId(
      this.testId(key).replace(PLACEHOLDER, (_match, name: string) => {
        if (!Object.hasOwn(placeholders, name)) {
          throw new LocatorKeyError(`Locator "${key}" needs the placeholder "{${name}}"`);
        }
        return String(placeholders[name]);
      }),
    );
  }

  /** Every element of a templated entry, in page order: locatorAll('item_name') finds name-1, name-2, ... */
  locatorAll(key: string): Locator {
    return this.page.getByTestId(new RegExp(`^${this.testId(key).replace(PLACEHOLDER, '\\d+')}$`));
  }

  private testId(key: string): string {
    if (!Object.hasOwn(this.locators, key)) {
      throw new LocatorKeyError(`Unknown locator key "${key}" in ${this.constructor.name}`);
    }
    return this.locators[key];
  }
}
