/** A pattern in the catalogue. */
export interface Product {
  readonly id: number;
  readonly name: string;
  /** Cents for one sheet. */
  readonly price: number;
}

const product = (id: number, name: string, price: number): Product => Object.freeze({ id, name, price });

export const LAPIS = product(1, 'Lapis Hexagon', 1450);
export const TERRACOTTA = product(2, 'Terracotta Square', 980);
export const VERDIGRIS = product(3, 'Verdigris Fish Scale', 1620);
export const MARBLE = product(4, 'Marble Arabesque', 2490);
export const SAFFRON = product(5, 'Saffron Penny Round', 1190);
export const OBSIDIAN = product(6, 'Obsidian Chevron', 1880);
export const SAGE = product(7, 'Sage Subway', 1040);
export const IVORY = product(8, 'Ivory Zellige', 2150);
export const MIDNIGHT = product(9, 'Midnight Star and Cross', 2760);
export const BLUSH = product(10, 'Blush Picket', 1730);
export const CONFETTI = product(11, 'Confetti Terrazzo', 1990);
export const COBALT = product(12, 'Cobalt Encaustic', 2240);
export const ALL_PRODUCTS: readonly Product[] = [
  LAPIS, TERRACOTTA, VERDIGRIS, MARBLE, SAFFRON, OBSIDIAN,
  SAGE, IVORY, MIDNIGHT, BLUSH, CONFETTI, COBALT,
];

/** The name of a pattern, e.g. 'Lapis Hexagon'. */
export type ProductName = string;

/** The pattern with this name, as tests/params/ writes it. Throws when there is none. */
export function productNamed(name: ProductName): Product {
  const found = ALL_PRODUCTS.find((p) => p.name === name);
  if (!found) throw new Error(`There is no pattern "${name}". There are: ${ALL_PRODUCTS.map((p) => p.name).join(', ')}`);
  return found;
}

/** The most sheets of one pattern in an order. */
export const MAX_QUANTITY = 20;
/** The number of the first order in an empty shop. */
export const FIRST_ORDER_ID = 1001;

/** Discount codes and the percentage each takes off. */
export const DISCOUNTS = Object.freeze({ MOSAIC10: 10, TILE25: 25 });
export type DiscountCode = keyof typeof DISCOUNTS;
