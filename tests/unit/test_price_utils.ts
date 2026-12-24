import { doc, expect, param, parametrize, test } from '../fixtures';
import { calculateTax, calculateTotal, parsePrice, PriceParseError } from '../../src/utils/price_utils';

/** `parsePrice` turns UI price text (e.g. '$29.99', 'Item total: $45.98') into a number. */
test.describe('TestParsePrice', { tag: '@unit' }, () => {
  parametrize('test_parses_valid_price_text', [
    param({ text: '$29.99', expected: 29.99 }, '$29.99-29.99'),
    param({ text: '$9.99', expected: 9.99 }, '$9.99-9.99'),
    param({ text: '$0.00', expected: 0 }, '$0.00-0.0'),
    param({ text: '$30', expected: 30 }, '$30-30.0'), // edge: whole number, no decimals
    param({ text: '$-5.00', expected: -5 }, '$-5.00--5.0'), // edge: negative amount
    param({ text: '$ 29.99', expected: 29.99 }, '$ 29.99-29.99'), // edge: space after the sign
    param({ text: '30.00', expected: 30 }, '30.00-30.0'), // edge: no '$' at all still parses
    param({ text: '$$29.99', expected: 29.99 }, '$$29.99-29.99'), // edge: stray extra '$'
    param({ text: 'Item total: $45.98', expected: 45.98 }, 'Item total: $45.98-45.98'), // label prefix
    param({ text: 'Total: $49.66', expected: 49.66 }, 'Total: $49.66-49.66'),
  ], {
    annotation: doc("Any string whose final '$'-delimited segment is a valid number parses to that number."),
  }, ({ text, expected }) => async () => {
    const result = await test.step(`1. Parse the price text ${JSON.stringify(text)}`, async () => parsePrice(text));
    await test.step(`2. Expect the numeric value ${expected}`, async () => {
      expect(result).toBe(expected);
    });
  });

  parametrize('test_rejects_unparseable_text', [
    param({ text: '' }, ''), // empty string
    param({ text: '$' }, '$'), // sign only, nothing after it
    param({ text: '$12.99 USD' }, '$12.99 USD'), // trailing non-numeric text
    param({ text: '$1,299.99' }, '$1,299.99'), // thousands separator is not a plain number
    param({ text: 'free' }, 'free'), // no number at all
  ], {
    annotation: doc("Text with no valid number after the final '$' must throw, not return a silent wrong value."),
  }, ({ text }) => async () => {
    await test.step(`1. Parse invalid price text ${JSON.stringify(text)} and expect PriceParseError`, async () => {
      expect(() => parsePrice(text)).toThrow(PriceParseError);
      expect(() => parsePrice(text)).toThrow(`Cannot parse a price from "${text}"`);
    });
  });
});

/** `calculateTax` returns the subtotal * 8%, rounded to cents. */
test.describe('TestCalculateTax', { tag: '@unit' }, () => {
  parametrize('test_calculates_rounded_tax', [
    param({ subtotal: 0, expectedTax: 0 }, '0.0-0.0'), // edge: no items
    param({ subtotal: 100, expectedTax: 8 }, '100.0-8.0'),
    param({ subtotal: 9.99, expectedTax: 0.8 }, '9.99-0.8'), // rounds 0.7992
    param({ subtotal: 29.99, expectedTax: 2.4 }, '29.99-2.4'), // rounds 2.3992
    param({ subtotal: 45.98, expectedTax: 3.68 }, '45.98-3.68'), // backpack + bolt t-shirt subtotal
    param({ subtotal: -10, expectedTax: -0.8 }, '-10.0--0.8'), // edge: negative subtotal, no clamping
  ], {
    annotation: doc('Tax is subtotal * 0.08 rounded to two decimals, including the fractional-cent cases.'),
  }, ({ subtotal, expectedTax }) => async () => {
    const result = await test.step(`1. Calculate tax on a subtotal of ${subtotal}`, async () => calculateTax(subtotal));
    await test.step(`2. Expect ${expectedTax}`, async () => {
      expect(result).toBe(expectedTax);
    });
  });
});

/** `calculateTotal` sums subtotal and tax, rounded to cents. */
test.describe('TestCalculateTotal', { tag: '@unit' }, () => {
  parametrize('test_sums_subtotal_and_tax', [
    param({ subtotal: 45.98, tax: 3.68, expectedTotal: 49.66 }, '45.98-3.68-49.66'),
    param({ subtotal: 0, tax: 0, expectedTotal: 0 }, '0.0-0.0-0.0'), // edge: empty order
    param({ subtotal: 0.1, tax: 0.2, expectedTotal: 0.3 }, '0.1-0.2-0.3'), // edge: 0.1 + 0.2 float drift
    param({ subtotal: -10, tax: -0.8, expectedTotal: -10.8 }, '-10.0--0.8--10.8'), // edge: negatives flow through
  ], {
    annotation: doc('The total is subtotal + tax rounded to cents, so binary-float drift never leaks into the result.'),
  }, ({ subtotal, tax, expectedTotal }) => async () => {
    const result = await test.step(`1. Add tax ${tax} to subtotal ${subtotal}`, async () => calculateTotal(subtotal, tax));
    await test.step(`2. Expect ${expectedTotal}`, async () => {
      expect(result).toBe(expectedTotal);
    });
  });
});
