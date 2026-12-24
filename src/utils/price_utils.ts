export const TAX_RATE = 0.08;

/** Raised when price text has no valid number after its final '$'. */
export class PriceParseError extends Error {
  override name = 'PriceParseError';
}

const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

/** Round to cents. `+ 0` turns -0 into 0 so results compare equal to plain 0. */
function roundCents(value: number): number {
  return Number(value.toFixed(2)) + 0;
}

/**
 * Convert a displayed price like '$29.99' or 'Item total: $45.98' into a number.
 *
 * Only the text after the final '$' counts, surrounding whitespace is ignored, and anything
 * that is not a plain decimal number throws instead of returning a silent wrong value.
 */
export function parsePrice(priceText: string): number {
  const amount = priceText.split('$').at(-1)!.trim();
  if (!NUMBER.test(amount)) {
    throw new PriceParseError(`Cannot parse a price from "${priceText}"`);
  }
  return Number(amount);
}

/** Return the 8% sales tax SauceDemo applies to a subtotal, rounded to cents. */
export function calculateTax(subtotal: number): number {
  return roundCents(subtotal * TAX_RATE);
}

/** Return the final order total for a subtotal and its tax. */
export function calculateTotal(subtotal: number, tax: number): number {
  return roundCents(subtotal + tax);
}
