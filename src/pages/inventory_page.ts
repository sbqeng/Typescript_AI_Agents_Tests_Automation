import type { Locator } from '@playwright/test';
import type { Product } from '../data/products';
import { BasePage } from './base_page';
import { ProductPage } from './product_page';
import { SiteHeader } from './site_header';

export type SortOption = 'az' | 'za' | 'lohi' | 'hilo';

/** All patterns, with search, sorting and recommendations. */
export class InventoryPage extends BasePage {
  get header(): SiteHeader {
    return new SiteHeader(this.page);
  }

  get heading(): Locator {
    return this.page.getByRole('heading', { level: 1 });
  }

  get sortDropdown(): Locator {
    return this.locator('sort_dropdown');
  }

  get searchInput(): Locator {
    return this.locator('search_input');
  }

  get itemNames(): Locator {
    return this.locatorAll('item_name');
  }

  /** Prices as shown, e.g. '$14.50 / sheet'. */
  get itemPrices(): Locator {
    return this.locatorAll('item_price');
  }

  get noResultsMessage(): Locator {
    return this.locator('no_results').getByText('No pattern matches');
  }

  /** The recommended patterns under 'Picked for you'. */
  get recommendations(): Locator {
    return this.locator('recommendations').getByRole('link');
  }

  addToCartButton(product: Product): Locator {
    return this.locator('add_to_cart_button', { id: product.id });
  }

  removeButton(product: Product): Locator {
    return this.locator('remove_button', { id: product.id });
  }

  /** Go straight to this screen's address. */
  async open(): Promise<void> {
    await this.goto('/#/inventory');
  }

  /** Reload the page in the browser. */
  async reload(): Promise<void> {
    await this.page.reload();
  }

  async sortBy(option: SortOption): Promise<void> {
    await this.sortDropdown.selectOption(option);
  }

  async search(text: string): Promise<void> {
    await this.searchInput.fill(text);
  }

  /** Empty the search with the button in the no-results message. */
  async clearSearch(): Promise<void> {
    await this.locator('no_results').getByRole('button', { name: 'Clear the search' }).click();
  }

  /** Add one sheet of each product to the cart. */
  async addToCart(...products: Product[]): Promise<void> {
    for (const product of products) await this.addToCartButton(product).click();
  }

  /** Take each product out of the cart. */
  async removeFromCart(...products: Product[]): Promise<void> {
    for (const product of products) await this.removeButton(product).click();
  }

  async openProduct(product: Product): Promise<ProductPage> {
    await this.locator('item_name', { id: product.id }).click();
    return new ProductPage(this.page);
  }
}
