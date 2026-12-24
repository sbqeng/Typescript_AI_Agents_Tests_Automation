import fs from 'node:fs';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';

export const BASE_URL = 'https://www.saucedemo.com';
const LOCATORS_DIR = path.resolve(__dirname, '..', 'locators');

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

  /** Navigate to a path relative to the SauceDemo base URL. */
  async goto(urlPath = '/'): Promise<void> {
    await this.page.goto(`${BASE_URL}${urlPath}`);
  }

  /**
   * Resolve a named locator from this page's JSON file, by its `data-test` value.
   *
   * `data-test` is SauceDemo's own attribute (not Playwright's default `data-testid`).
   * Pass placeholders for templated entries, e.g. locator('add_to_cart_button', { slug }).
   * Throws LocatorKeyError instead of returning a selector that silently matches nothing.
   */
  locator(key: string, placeholders: Record<string, string> = {}): Locator {
    if (!Object.hasOwn(this.locators, key)) {
      throw new LocatorKeyError(`Unknown locator key "${key}" in ${this.constructor.name}`);
    }
    const value = this.locators[key].replace(/\{(\w+)\}/g, (_match, name: string) => {
      if (!Object.hasOwn(placeholders, name)) {
        throw new LocatorKeyError(`Locator "${key}" needs the placeholder "{${name}}"`);
      }
      return placeholders[name];
    });
    return this.page.locator(`[data-test="${value}"]`);
  }
}
