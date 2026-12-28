import { doc, expect, param, parametrize, test } from '../fixtures';
import { ANNA, BOB, ERROR_USER, LOCKED_USER, PROBLEM_USER, SLOW_USER, STANDARD_USER, VISUAL_USER } from '../../src/data/users';

/** Login outcomes for the accepted accounts and every way the form can be rejected, plus logging out. */
test.describe('TestLogin', { tag: '@e2e' }, () => {
  parametrize('test_accepted_users_reach_inventory', [
    param({ user: ANNA }, 'anna'),
    param({ user: BOB }, 'bob'),
    param({ user: STANDARD_USER }, 'standard_user'),
    param({ user: PROBLEM_USER }, 'problem'),
    param({ user: SLOW_USER }, 'slow'), // edge: its sign-in takes 2.5 seconds
    param({ user: ERROR_USER }, 'error'),
    param({ user: VISUAL_USER }, 'visual_user'),
  ], {
    annotation: doc('Every account but the locked one signs in, reaches the inventory, and is named in the header.'),
  }, ({ user }) => async ({ loginPage }) => {
    await test.step(`1. Log in as ${user.username}`, async () => {
      await loginPage.login(user.username, user.password);
    });
    await test.step('2. Expect the inventory address and the name in the header', async () => {
      await expect(loginPage.page).toHaveURL('/#/inventory');
      await expect(loginPage.header.account).toHaveText(`Signed in as ${user.username}`);
    });
  });

  parametrize('test_invalid_login_shows_error', [
    param({ username: LOCKED_USER.username, password: LOCKED_USER.password, expectedError: 'Sorry, this user has been locked out' }, 'locked_out'),
    param({ username: ANNA.username, password: 'wrong-password', expectedError: 'Username and password do not match any user in this shop' }, 'wrong_password'),
    param({ username: 'nobody', password: 'x', expectedError: 'Username and password do not match any user in this shop' }, 'unknown_user'),
    param({ username: '', password: ANNA.password, expectedError: 'Username is required' }, 'empty_username'),
    param({ username: ANNA.username, password: '', expectedError: 'Password is required' }, 'empty_password'),
    param({ username: '', password: '', expectedError: 'Username is required' }, 'empty_both'),
  ], {
    annotation: doc('Negative: locked-out, wrong and missing credentials each show their error, and nobody is signed in.'),
  }, ({ username, password, expectedError }) => async ({ loginPage }) => {
    await test.step(`1. Log in as '${username}' with '${password}'`, async () => {
      await loginPage.login(username, password);
    });
    await test.step(`2. Expect the error '${expectedError}'`, async () => {
      await expect(loginPage.errorMessage).toHaveText(expectedError);
      await expect(loginPage.header.account).toHaveText('Not signed in');
    });
  });

  parametrize('test_error_can_be_dismissed', [param({ username: ANNA.username, password: 'wrong-password' }, 'wrong_password')], {
    annotation: doc('The error marks the fields as invalid, and closing it takes both away.'),
  }, ({ username, password }) => async ({ loginPage }) => {
    await test.step('1. Log in with a wrong password', async () => {
      await loginPage.login(username, password);
      await expect(loginPage.usernameInput).toHaveAttribute('aria-invalid', 'true');
    });
    await test.step('2. Close the error', async () => {
      await loginPage.dismissError();
    });
    await test.step('3. Expect no error and no invalid field', async () => {
      await expect(loginPage.errorMessage).toBeHidden();
      await expect(loginPage.usernameInput).not.toHaveAttribute('aria-invalid', 'true');
    });
  });

  parametrize('test_picking_an_account_fills_the_form', [
    param({ user: ANNA }, 'customer'),
    param({ user: STANDARD_USER }, 'persona'),
  ], {
    annotation: doc('A click on a test account fills in its name and password.'),
  }, ({ user }) => async ({ loginPage }) => {
    await test.step(`1. Pick ${user.username}`, async () => {
      await loginPage.pickAccount(user.username);
    });
    await test.step('2. Expect the form to be filled', async () => {
      await expect(loginPage.usernameInput).toHaveValue(user.username);
      await expect(loginPage.passwordInput).toHaveValue(user.password);
    });
  });

  parametrize('test_screens_need_a_login', [
    param({ path: '#/inventory' }, 'inventory'),
    param({ path: '#/cart' }, 'cart'),
    param({ path: '#/checkout/info' }, 'checkout'),
    param({ path: '#/orders' }, 'orders'),
  ], {
    annotation: doc('Negative: the address of any screen leads a signed-out visitor to the login form.'),
  }, ({ path }) => async ({ loginPage }) => {
    await test.step(`1. Open ${path} without logging in`, async () => {
      await loginPage.goto(`/${path}`);
    });
    await test.step('2. Expect the login form', async () => {
      await expect(loginPage.page).toHaveURL('/#/login');
      await expect(loginPage.loginButton).toBeVisible();
    });
  });

  parametrize('test_login_survives_a_reload', [param({ account: 'Signed in as anna' }, 'anna')], {
    annotation: doc('Reloading the page keeps the user signed in.'),
  }, ({ account }) => async ({ loggedInInventoryPage }) => {
    await test.step('1. Reload the page', async () => {
      await loggedInInventoryPage.reload();
    });
    await test.step('2. Expect the inventory and the same user', async () => {
      await expect(loggedInInventoryPage.itemNames).toHaveCount(6);
      await expect(loggedInInventoryPage.header.account).toHaveText(account);
    });
  });

  parametrize('test_logout_returns_to_login_page', [param({ next: BOB }, 'then_another_user')], {
    annotation: doc('Logging out through the menu shows the login form, and another user can log in.'),
  }, ({ next }) => async ({ loggedInInventoryPage }) => {
    const loginPage = await test.step('1. Log out', async () => loggedInInventoryPage.header.logout());
    await test.step('2. Expect the login form', async () => {
      await expect(loginPage.page).toHaveURL('/#/login');
      await expect(loginPage.header.account).toHaveText('Not signed in');
    });
    await test.step(`3. Log in as ${next.username} and expect the inventory`, async () => {
      await loginPage.login(next.username, next.password);
      await expect(loginPage.header.account).toHaveText(`Signed in as ${next.username}`);
    });
  });
});
