import { expect, testsFrom } from '../cases';

const test = testsFrom('api/auth_api.yaml');

test.each('sign-in returns a token', async ({ shopApi, data }) => {
  const response = await shopApi.signIn({ username: data.username, password: data.password });

  expect(response.status()).toBe(200);
  expect(await response.json()).toEqual({ token: expect.stringMatching(/^tok-\w+$/), username: data.username, persona: data.persona });
});

test.each('sign-in is refused', async ({ shopApi, data }) => {
  const response = await shopApi.signIn({ username: data.username, password: data.password });

  expect(response.status()).toBe(data.status);
  expect(await response.json()).toEqual({ error: data.error });
});

test('each sign-in gets its own token', async ({ shopApi, data }) => {
  const first = await (await shopApi.signIn({ username: data.username, password: data.password })).json();
  const second = await (await shopApi.signIn({ username: data.username, password: data.password })).json();

  expect(first.token).not.toBe(second.token);
});

test.each('orders need a valid token', async ({ shopApi, data }) => {
  const response = await shopApi.withToken(data.token).listOrders();

  expect(response.status()).toBe(401);
  expect(await response.json()).toEqual({ error: data.error });
});
