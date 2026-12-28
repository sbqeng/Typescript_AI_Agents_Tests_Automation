import { DISCOUNTS, type DiscountCode } from '../data/products';

/** Raised when a text is not a price as the shop shows it. */
export class PriceParseError extends Error {
  override name = 'PriceParseError';
}

const PRICE = /^\$(\d+)\.(\d{2})(?: \/ sheet)?$/;

/** The cents in a displayed price, e.g. 1450 for '$14.50' or '$14.50 / sheet'. Anything else throws. */
export function parsePrice(priceText: string): number {
  const match = PRICE.exec(priceText.trim());
  if (!match) throw new PriceParseError(`Cannot parse a price from "${priceText}"`);
  return Number(match[1]) * 100 + Number(match[2]);
}

/** Cents as the shop shows them, e.g. '$14.50' for 1450. */
export function formatPrice(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

/** The cents left to pay after a discount code. Half a cent goes to the even cent, as in the shop. */
export function discounted(cents: number, code?: DiscountCode): number {
  const hundredths = cents * (100 - (code ? DISCOUNTS[code] : 0));
  const whole = Math.floor(hundredths / 100);
  const rest = hundredths % 100;
  return rest > 50 || (rest === 50 && whole % 2 === 1) ? whole + 1 : whole;
}
