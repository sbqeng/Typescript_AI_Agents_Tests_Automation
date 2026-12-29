import { discounted, formatPrice, parsePrice, PriceParseError } from '../../src/utils/price_utils';
import { expect, testsFrom } from '../cases';

const test = testsFrom('unit/price_utils.yaml');

test.each('parses a shown price', async ({ data }) => {
  expect(parsePrice(data.text)).toBe(data.cents);
});

test.each('rejects other text', async ({ data }) => {
  expect(() => parsePrice(data.text)).toThrow(PriceParseError);
  expect(() => parsePrice(data.text)).toThrow(data.error);
});

test.each('formats cents', async ({ data }) => {
  expect(formatPrice(data.cents)).toBe(data.text);
});

test.each('takes off the percentage', async ({ data }) => {
  expect(discounted(data.cents, data.code)).toBe(data.left);
});
