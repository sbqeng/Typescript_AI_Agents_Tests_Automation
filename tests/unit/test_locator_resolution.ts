import type { Page } from '@playwright/test';
import { doc, expect, param, parametrize, test } from '../fixtures';
import { BasePage, LocatorKeyError } from '../../src/pages/base_page';

/** Stands in for a Playwright Page: returns the selector string it was handed, unexecuted. */
const fakePage = { locator: (selector: string) => selector } as unknown as Page;

/** A BasePage with controlled locators, isolating resolution logic from any JSON file on disk. */
class StubPage extends BasePage {
  protected override loadLocators(): Record<string, string> {
    return {
      login_button: 'login-button',
      add_to_cart_button: 'add-to-cart-{slug}',
      blank: '',
    };
  }
}

type Placeholders = Record<string, string>;

/** `BasePage.locator` maps a JSON key (optionally templated) to a `[data-test="..."]` selector. */
test.describe('TestLocatorResolution', { tag: '@unit' }, () => {
  parametrize<{ key: string; placeholders: Placeholders; expected: string }>('test_builds_expected_selector', [
    param(
      { key: 'login_button', placeholders: {}, expected: '[data-test="login-button"]' },
      'login_button-kwargs0-[data-test="login-button"]',
    ),
    param(
      { key: 'add_to_cart_button', placeholders: { slug: 'sauce-labs-backpack' }, expected: '[data-test="add-to-cart-sauce-labs-backpack"]' },
      'add_to_cart_button-kwargs1-[data-test="add-to-cart-sauce-labs-backpack"]',
    ),
    param(
      // edge: real slug with dots/parens
      { key: 'add_to_cart_button', placeholders: { slug: 'test.allthethings()-t-shirt-(red)' }, expected: '[data-test="add-to-cart-test.allthethings()-t-shirt-(red)"]' },
      'add_to_cart_button-kwargs2-[data-test="add-to-cart-test.allthethings()-t-shirt-(red)"]',
    ),
    param({ key: 'blank', placeholders: {}, expected: '[data-test=""]' }, 'blank-kwargs3-[data-test=""]'), // edge: empty value
  ], {
    annotation: doc('Static keys resolve verbatim; templated keys substitute their placeholder before building.'),
  }, ({ key, placeholders, expected }) => async () => {
    const stubPage = new StubPage(fakePage);
    const selector = await test.step(`1. Resolve locator '${key}' with ${JSON.stringify(placeholders)}`, async () =>
      stubPage.locator(key, placeholders) as unknown as string);
    await test.step(`2. Expect selector ${expected}`, async () => {
      expect(selector).toBe(expected);
    });
  });

  parametrize<{ key: string; placeholders: Placeholders; error: string }>('test_raises_rather_than_returning_a_broken_selector', [
    // unknown key
    param({ key: 'does_not_exist', placeholders: {}, error: 'Unknown locator key "does_not_exist" in StubPage' }, 'does_not_exist-kwargs0'),
    // templated, but the required {slug} wasn't supplied
    param({ key: 'add_to_cart_button', placeholders: {}, error: 'Locator "add_to_cart_button" needs the placeholder "{slug}"' }, 'add_to_cart_button-kwargs1'),
    // templated, wrong placeholder name
    param({ key: 'add_to_cart_button', placeholders: { wrong: 'x' }, error: 'Locator "add_to_cart_button" needs the placeholder "{slug}"' }, 'add_to_cart_button-kwargs2'),
  ], {
    annotation: doc(
      'Negative: an unknown or under-specified key must fail loudly at the call site. A templated value called ' +
        'without its placeholder must throw here, not silently produce \'[data-test="add-to-cart-{slug}"]\' that ' +
        'matches nothing in the DOM later.',
    ),
  }, ({ key, placeholders, error }) => async () => {
    const stubPage = new StubPage(fakePage);
    await test.step(`1. Resolve '${key}' with ${JSON.stringify(placeholders)} and expect LocatorKeyError`, async () => {
      expect(() => stubPage.locator(key, placeholders)).toThrow(LocatorKeyError);
      expect(() => stubPage.locator(key, placeholders)).toThrow(error);
    });
  });
});
