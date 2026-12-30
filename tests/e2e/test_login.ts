import { expect, testsFrom } from '../cases';

const test = testsFrom('e2e/login.yaml');

test.each('valid login', async ({ loginPage, data }) => {
  await loginPage.login(data.username, data.password);

  await expect(loginPage.page).toHaveURL('/#/inventory');
  await expect(loginPage.header.account).toHaveText(data.account);
});

test.each('invalid login', async ({ loginPage, data }) => {
  await loginPage.login(data.username, data.password);

  await expect(loginPage.errorMessage).toHaveText(data.message);
  await expect(loginPage.header.account).toHaveText('Not signed in');
});

test('an error can be dismissed', async ({ loginPage, data }) => {
  await loginPage.login(data.username, data.password);
  await expect(loginPage.usernameInput).toHaveAttribute('aria-invalid', 'true');

  await loginPage.dismissError();

  await expect(loginPage.errorMessage).toBeHidden();
  await expect(loginPage.usernameInput).not.toHaveAttribute('aria-invalid', 'true');
});

test.each('picking an account fills the form', async ({ loginPage, data }) => {
  await loginPage.pickAccount(data.username);

  await expect(loginPage.usernameInput).toHaveValue(data.username);
  await expect(loginPage.passwordInput).toHaveValue(data.password);
});

test.each('screens need a login', async ({ loginPage, data }) => {
  await loginPage.goto(`/${data.path}`);

  await expect(loginPage.page).toHaveURL('/#/login');
  await expect(loginPage.loginButton).toBeVisible();
});

test('login survives a reload', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.reload();

  await expect(loggedInInventoryPage.itemNames).toHaveCount(data.products);
  await expect(loggedInInventoryPage.header.account).toHaveText(data.account);
});

test('logout returns to the login page', async ({ loggedInInventoryPage, data }) => {
  const loginPage = await loggedInInventoryPage.header.logout();
  await expect(loginPage.page).toHaveURL('/#/login');
  await expect(loginPage.header.account).toHaveText('Not signed in');

  await loginPage.login(data.username, data.password);

  await expect(loginPage.header.account).toHaveText(data.account);
});
