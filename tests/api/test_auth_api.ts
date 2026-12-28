import { doc, expect, param, parametrize, test } from '../fixtures';
import { ANNA, ERROR_USER, LOCKED_USER, PROBLEM_USER, STANDARD_USER, type User, VISUAL_USER } from '../../src/data/users';

/** Signing in over the API, and what its token opens. */
test.describe('TestAuthApi', { tag: '@api' }, () => {
  parametrize<{ user: User; persona: string | null }>('test_sign_in_returns_a_token', [
    param({ user: ANNA, persona: null }, 'customer'),
    param({ user: STANDARD_USER, persona: 'standard' }, 'standard'),
    param({ user: PROBLEM_USER, persona: 'problem' }, 'problem'),
    param({ user: ERROR_USER, persona: 'error' }, 'error'),
    param({ user: VISUAL_USER, persona: 'visual' }, 'visual'),
  ], {
    annotation: doc('The right password gives a token, the username, and the persona, which is null for a customer.'),
  }, ({ user, persona }) => async ({ shopApi }) => {
    const response = await test.step(`1. Sign in as ${user.username}`, async () => shopApi.signIn(user));
    await test.step('2. Expect HTTP 200 with a token and the names', async () => {
      expect(response.status()).toBe(200);
      expect(await response.json()).toEqual({ token: expect.stringMatching(/^tok-\w+$/), username: user.username, persona });
    });
  });

  parametrize('test_sign_in_is_refused', [
    param({ user: { username: 'anna', password: 'not-the-password' }, status: 401, error: 'Username and password do not match any user in this shop' }, 'wrong_password'),
    param({ user: { username: 'nobody', password: 'x' }, status: 401, error: 'Username and password do not match any user in this shop' }, 'unknown_user'),
    param({ user: { username: '', password: '' }, status: 401, error: 'Username and password do not match any user in this shop' }, 'both_empty'),
    param({ user: LOCKED_USER, status: 403, error: 'Sorry, this user has been locked out' }, 'locked_out'),
  ], {
    annotation: doc('Negative: wrong credentials get 401. The locked persona gets 403 and the reason, even with the right password.'),
  }, ({ user, status, error }) => async ({ shopApi }) => {
    const response = await test.step(`1. Sign in as '${user.username}'`, async () => shopApi.signIn(user));
    await test.step(`2. Expect HTTP ${status}: '${error}'`, async () => {
      expect(response.status()).toBe(status);
      expect(await response.json()).toEqual({ error });
    });
  });

  parametrize('test_each_sign_in_gets_its_own_token', [param({ user: ANNA }, 'same_customer_twice')], {
    annotation: doc('Edge: signing in twice gives two different tokens.'),
  }, ({ user }) => async ({ shopApi }) => {
    const tokens = await test.step('1. Sign in twice', async () => [
      (await (await shopApi.signIn(user)).json()).token,
      (await (await shopApi.signIn(user)).json()).token,
    ]);
    await test.step('2. Expect different tokens', async () => {
      expect(tokens[0]).not.toBe(tokens[1]);
    });
  });

  parametrize('test_orders_need_a_valid_token', [
    param({ token: '' }, 'no_token'),
    param({ token: 'tok-made-up' }, 'made_up_token'),
  ], {
    annotation: doc('Negative: without a token that the shop gave out, nobody can list orders.'),
  }, ({ token }) => async ({ shopApi }) => {
    const response = await test.step(`1. List orders with the token '${token}'`, async () => shopApi.withToken(token).listOrders());
    await test.step("2. Expect HTTP 401: 'log in first'", async () => {
      expect(response.status()).toBe(401);
      expect(await response.json()).toEqual({ error: 'log in first' });
    });
  });
});
