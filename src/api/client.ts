import type { APIRequestContext, APIResponse } from '@playwright/test';
import type { User } from '../data/users';

/** One line of an order. The types are loose, so that a test can send a wrong value. */
export interface OrderItem {
  product_id: unknown;
  qty: unknown;
}

export interface ShipTo {
  first_name: string;
  last_name: string;
  postal_code: string;
}

export interface OrderOptions {
  discountCode?: string;
  shipTo?: ShipTo;
}

/** Mosaic Market's API. Every method returns the response as it is, and asserts nothing. */
export class ShopApi {
  constructor(
    private readonly context: APIRequestContext,
    private readonly token?: string,
  ) {}

  /** The same API with this sign-in token. */
  withToken(token: string): ShopApi {
    return new ShopApi(this.context, token);
  }

  /** POST /api/auth/login */
  async signIn({ username, password }: User): Promise<APIResponse> {
    return this.send('POST', '/api/auth/login', { username, password });
  }

  /** Sign in and return the API as that user. */
  async signedInAs(user: User): Promise<ShopApi> {
    const response = await this.signIn(user);
    if (!response.ok()) throw new Error(`${user.username} could not sign in: ${response.status()} ${await response.text()}`);
    return this.withToken((await response.json()).token);
  }

  /** GET /api/health */
  async health(): Promise<APIResponse> {
    return this.send('GET', '/api/health');
  }

  /** GET /api/products */
  async products(): Promise<APIResponse> {
    return this.send('GET', '/api/products');
  }

  /** GET /api/recommendations */
  async recommendations(): Promise<APIResponse> {
    return this.send('GET', '/api/recommendations');
  }

  /** GET /api/orders: the signed-in user's orders */
  async listOrders(): Promise<APIResponse> {
    return this.send('GET', '/api/orders');
  }

  /** GET /api/orders/{id} */
  async readOrder(id: number): Promise<APIResponse> {
    return this.send('GET', `/api/orders/${id}`);
  }

  /** GET /api/orders/{id}/charges: what was paid for an order */
  async listCharges(id: number): Promise<APIResponse> {
    return this.send('GET', `/api/orders/${id}/charges`);
  }

  /** POST /api/orders */
  async createOrder(items: OrderItem[], { discountCode, shipTo }: OrderOptions = {}): Promise<APIResponse> {
    return this.send('POST', '/api/orders', { items, discount_code: discountCode ?? null, ship_to: shipTo ?? null });
  }

  /** POST /api/orders/{id}/pay */
  async payOrder(id: number): Promise<APIResponse> {
    return this.send('POST', `/api/orders/${id}/pay`);
  }

  /** POST /api/orders/{id}/ship */
  async shipOrder(id: number): Promise<APIResponse> {
    return this.send('POST', `/api/orders/${id}/ship`);
  }

  /** POST /api/orders/{id}/cancel */
  async cancelOrder(id: number): Promise<APIResponse> {
    return this.send('POST', `/api/orders/${id}/cancel`);
  }

  private async send(method: 'GET' | 'POST', path: string, data?: object): Promise<APIResponse> {
    return this.context.fetch(path, { method, data, headers: this.token ? { authorization: `Bearer ${this.token}` } : {} });
  }
}
