import type { Locator } from '@playwright/test';
import { BasePage } from './base_page';
import { SiteHeader } from './site_header';

/** About Mosaic Market, with the list of personas. */
export class AboutPage extends BasePage {
  get header(): SiteHeader {
    return new SiteHeader(this.page);
  }

  get heading(): Locator {
    return this.page.getByRole('heading', { level: 1 });
  }

  get personas(): Locator {
    return this.page.getByRole('term');
  }
}
