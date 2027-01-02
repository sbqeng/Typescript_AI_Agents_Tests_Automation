import type { Locator } from '@playwright/test';
import { type CheckoutInfo, randomCheckoutInfo } from '../data/checkout_factory';
import { productNamed, type ProductName } from '../data/products';
import { BasePage } from './base_page';
import type { CheckoutCompletePage } from './checkout_complete_page';
import type { CheckoutOverviewPage } from './checkout_overview_page';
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

  addToCartButton(product: ProductName): Locator {
    return this.locator('add_to_cart_button', { id: productNamed(product).id });
  }

  /** What the shop says about the stock: 'In stock', 'Only 3 left' or 'Sold out'. */
  stockLabel(product: ProductName): Locator {
    return this.locator('stock_label', { id: productNamed(product).id });
  }

  /** The disabled button of a product with no sheets left. */
  soldOutButton(product: ProductName): Locator {
    return this.locator('sold_out_button', { id: productNamed(product).id });
  }

  removeButton(product: ProductName): Locator {
    return this.locator('remove_button', { id: productNamed(product).id });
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
  async addToCart(...products: ProductName[]): Promise<void> {
    for (const product of products) await this.addToCartButton(product).click();
  }

  /** Take each product out of the cart. */
  async removeFromCart(...products: ProductName[]): Promise<void> {
    for (const product of products) await this.removeButton(product).click();
  }

  /** Put one sheet of each product in the cart and go to the checkout overview, with random delivery details. */
  async goToOverview(...products: ProductName[]): Promise<CheckoutOverviewPage> {
    await this.addToCart(...products);
    const infoPage = await (await this.header.goToCart()).goToCheckout();
    await infoPage.fillInfo(randomCheckoutInfo());
    return infoPage.continueToOverview();
  }

  /** Put one pattern in the cart, raise its quantity by `more`, and place the order. */
  async orderMore(product: ProductName, more: number, details: CheckoutInfo): Promise<CheckoutCompletePage> {
    await this.addToCart(product);
    const cartPage = await this.header.goToCart();
    await cartPage.increase(product, more);
    const infoPage = await cartPage.goToCheckout();
    await infoPage.fillInfo(details);
    const overviewPage = await infoPage.continueToOverview();
    return overviewPage.finish();
  }

  async openProduct(product: ProductName): Promise<ProductPage> {
    await this.locator('item_name', { id: productNamed(product).id }).click();
    return new ProductPage(this.page);
  }
}
