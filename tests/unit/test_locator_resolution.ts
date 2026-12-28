import type { Page } from '@playwright/test';
import { doc, expect, param, parametrize, test } from '../fixtures';
import { BasePage, LocatorKeyError } from '../../src/pages/base_page';

/** Stands in for a Playwright Page: returns the test id it was asked for, as text. */
const fakePage = { getByTestId: (id: string | RegExp) => String(id) } as unknown as Page;

/** A BasePage with controlled locators, isolating resolution logic from any JSON file on disk. */
class StubPage extends BasePage {
  protected override loadLocators(): Record<string, string> {
    return { cart_link: 'cart-link', add_button: 'add-{id}', blank: '' };
  }
}

type Placeholders = Record<string, string | number>;

/** `BasePage.locator` and `locatorAll` map a JSON key, optionally templated, to a `data-testid`. */
test.describe('TestLocatorResolution', { tag: '@unit' }, () => {
  parametrize<{ key: string; placeholders: Placeholders; expected: string }>('test_finds_one_element', [
    param({ key: 'cart_link', placeholders: {}, expected: 'cart-link' }, 'static'),
    param({ key: 'add_button', placeholders: { id: 6 }, expected: 'add-6' }, 'templated'),
    param({ key: 'add_button', placeholders: { id: 'a.b(c)' }, expected: 'add-a.b(c)' }, 'special_characters'), // edge
    param({ key: 'blank', placeholders: {}, expected: '' }, 'empty_value'), // edge
  ], {
    annotation: doc('Static keys resolve as they are; templated keys get their placeholder first.'),
  }, ({ key, placeholders, expected }) => async () => {
    const testId = await test.step(`1. Resolve '${key}' with ${JSON.stringify(placeholders)}`, async () =>
      String(new StubPage(fakePage).locator(key, placeholders)));
    await test.step(`2. Expect the test id '${expected}'`, async () => {
      expect(testId).toBe(expected);
    });
  });

  parametrize('test_finds_every_element_of_a_template', [
    param({ key: 'add_button', expected: String(/^add-\d+$/) }, 'templated'),
    param({ key: 'cart_link', expected: String(/^cart-link$/) }, 'static'), // edge: nothing to vary
  ], {
    annotation: doc('A templated key matches every number, and only whole test ids, so add-1 is found and add-1-x is not.'),
  }, ({ key, expected }) => async () => {
    const pattern = await test.step(`1. Resolve every '${key}'`, async () => String(new StubPage(fakePage).locatorAll(key)));
    await test.step(`2. Expect the pattern ${expected}`, async () => {
      expect(pattern).toBe(expected);
    });
  });

  parametrize<{ key: string; placeholders: Placeholders; error: string }>('test_raises_rather_than_matching_nothing', [
    param({ key: 'does_not_exist', placeholders: {}, error: 'Unknown locator key "does_not_exist" in StubPage' }, 'unknown_key'),
    param({ key: 'add_button', placeholders: {}, error: 'Locator "add_button" needs the placeholder "{id}"' }, 'missing_placeholder'),
    param({ key: 'add_button', placeholders: { wrong: 'x' }, error: 'Locator "add_button" needs the placeholder "{id}"' }, 'wrong_placeholder'),
  ], {
    annotation: doc('Negative: an unknown or incomplete key fails at the call, instead of waiting for an element that never comes.'),
  }, ({ key, placeholders, error }) => async () => {
    await test.step(`1. Resolve '${key}' with ${JSON.stringify(placeholders)} and expect LocatorKeyError`, async () => {
      expect(() => new StubPage(fakePage).locator(key, placeholders)).toThrow(LocatorKeyError);
      expect(() => new StubPage(fakePage).locator(key, placeholders)).toThrow(error);
    });
  });
});
