import { doc, expect, param, parametrize, test } from '../fixtures';
import type { DiscountCode } from '../../src/data/products';
import { discounted, formatPrice, parsePrice, PriceParseError } from '../../src/utils/price_utils';

/** `parsePrice` turns a price on the page into cents. */
test.describe('TestParsePrice', { tag: '@unit' }, () => {
  parametrize('test_parses_a_shown_price', [
    param({ text: '$14.50', expected: 1450 }, 'plain'),
    param({ text: '$14.50 / sheet', expected: 1450 }, 'per_sheet'),
    param({ text: '$0.00', expected: 0 }, 'zero'), // edge
    param({ text: '$0.05', expected: 5 }, 'under_ten_cents'), // edge
    param({ text: '$1234.56', expected: 123456 }, 'four_digits'), // edge
    param({ text: '  $9.80 ', expected: 980 }, 'spaces_around'), // edge
  ], {
    annotation: doc('Both forms the shop shows parse to whole cents.'),
  }, ({ text, expected }) => async () => {
    const cents = await test.step(`1. Parse ${JSON.stringify(text)}`, async () => parsePrice(text));
    await test.step(`2. Expect ${expected} cents`, async () => {
      expect(cents).toBe(expected);
    });
  });

  parametrize('test_rejects_other_text', [
    param({ text: '' }, 'empty'),
    param({ text: '$' }, 'sign_only'),
    param({ text: '14.50' }, 'no_sign'),
    param({ text: '$14.5' }, 'one_decimal'),
    param({ text: '$1,234.56' }, 'thousands_separator'),
    param({ text: '$14.50 / box' }, 'other_unit'),
    param({ text: '$-5.00' }, 'negative'),
  ], {
    annotation: doc('Negative: any other text throws, instead of giving a wrong number that a test could accept.'),
  }, ({ text }) => async () => {
    await test.step(`1. Parse ${JSON.stringify(text)} and expect PriceParseError`, async () => {
      expect(() => parsePrice(text)).toThrow(PriceParseError);
      expect(() => parsePrice(text)).toThrow(`Cannot parse a price from "${text}"`);
    });
  });
});

/** `formatPrice` writes cents as the shop shows them. */
test.describe('TestFormatPrice', { tag: '@unit' }, () => {
  parametrize('test_formats_cents', [
    param({ cents: 1450, expected: '$14.50' }, 'usual'),
    param({ cents: 0, expected: '$0.00' }, 'zero'), // edge
    param({ cents: 5, expected: '$0.05' }, 'under_ten_cents'), // edge
  ], {
    annotation: doc('A price always has two decimals.'),
  }, ({ cents, expected }) => async () => {
    const text = await test.step(`1. Format ${cents} cents`, async () => formatPrice(cents));
    await test.step(`2. Expect ${expected}`, async () => {
      expect(text).toBe(expected);
    });
  });
});

/** `discounted` is what is left to pay after a discount code. */
test.describe('TestDiscounted', { tag: '@unit' }, () => {
  parametrize<{ cents: number; code: DiscountCode | undefined; expected: number }>('test_takes_off_the_percentage', [
    param({ cents: 1450, code: undefined, expected: 1450 }, 'no_code'),
    param({ cents: 1450, code: 'MOSAIC10', expected: 1305 }, 'mosaic10'),
    param({ cents: 4980, code: 'TILE25', expected: 3735 }, 'tile25'),
    param({ cents: 0, code: 'TILE25', expected: 0 }, 'nothing_to_pay'), // edge
    param({ cents: 1490, code: 'TILE25', expected: 1118 }, 'half_cent_up_to_even'), // edge: 1117.5
    param({ cents: 1190, code: 'TILE25', expected: 892 }, 'half_cent_down_to_even'), // edge: 892.5
  ], {
    annotation: doc('MOSAIC10 takes off 10% and TILE25 takes off 25%. Half a cent goes to the even cent.'),
  }, ({ cents, code, expected }) => async () => {
    const left = await test.step(`1. Take ${code} off ${cents} cents`, async () => discounted(cents, code));
    await test.step(`2. Expect ${expected} cents`, async () => {
      expect(left).toBe(expected);
    });
  });
});
