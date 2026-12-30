import { LocatorKeyError } from '../../src/pages/base_page';
import { StubPage } from '../../src/utils/stub_page';
import { expect, testsFrom } from '../cases';

const test = testsFrom('unit/locator_resolution.yaml');

test.each('finds one element', async ({ data }) => {
  const locator = new StubPage().locator(data.key, data.placeholders);

  expect(String(locator)).toBe(data.testId);
});

test.each('finds every element of a template', async ({ data }) => {
  const locator = new StubPage().locatorAll(data.key);

  expect(String(locator)).toBe(data.pattern);
});

test.each('raises rather than matching nothing', async ({ data }) => {
  const find = () => new StubPage().locator(data.key, data.placeholders);

  expect(find).toThrow(LocatorKeyError);
  expect(find).toThrow(data.error);
});
