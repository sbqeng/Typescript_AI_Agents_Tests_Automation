import { doc, expect, param, parametrize, test } from '../fixtures';
import {
  ERROR_USER,
  LOCKED_OUT_USER,
  PASSWORD,
  PERFORMANCE_GLITCH_USER,
  PROBLEM_USER,
  STANDARD_USER,
  VISUAL_USER,
} from '../../src/data/users';
import { BASE_URL } from '../../src/pages/base_page';

/** Login outcomes for the accepted accounts and every way the form can be rejected, plus logging out. */
test.describe('TestLogin', { tag: '@e2e' }, () => {
  parametrize('test_accepted_users_reach_inventory', [
    param({ user: STANDARD_USER }, 'standard_user'),
    param({ user: PROBLEM_USER }, 'problem_user'),
    param({ user: PERFORMANCE_GLITCH_USER }, 'performance_glitch_user'),
    param({ user: ERROR_USER }, 'error_user'),
    param({ user: VISUAL_USER }, 'visual_user'),
  ], {
    annotation: doc(
      'Every non-locked account authenticates and is redirected to the inventory page. Their quirks (broken ' +
        'images, injected errors, visual bugs) only surface after login, so the login step itself must succeed ' +
        'for all five.',
    ),
  }, ({ user }) => async ({ loginPage }) => {
    await test.step(`1. Log in as ${user.username}`, async () => {
      await loginPage.login(user.username, user.password);
    });
    await test.step('2. Expect redirect to /inventory.html', async () => {
      await expect(loginPage.page).toHaveURL(`${BASE_URL}/inventory.html`);
    });
  });

  parametrize('test_invalid_login_shows_error', [
    param({
      username: LOCKED_OUT_USER.username,
      password: PASSWORD,
      expectedError: 'Epic sadface: Sorry, this user has been locked out.',
      caseName: 'locked-out user',
    }, 'locked_out'),
    param({
      username: STANDARD_USER.username,
      password: 'wrong_password',
      expectedError: 'Epic sadface: Username and password do not match any user in this service',
      caseName: 'wrong password',
    }, 'wrong_password'),
    param({
      username: '',
      password: PASSWORD,
      expectedError: 'Epic sadface: Username is required',
      caseName: 'missing username',
    }, 'empty_username'),
    param({
      username: STANDARD_USER.username,
      password: '',
      expectedError: 'Epic sadface: Password is required',
      caseName: 'missing password',
    }, 'empty_password'),
    param({
      username: '',
      password: '',
      expectedError: 'Epic sadface: Username is required',
      caseName: 'both fields empty',
    }, 'empty_both'),
    param({
      username: `${STANDARD_USER.username}@a`,
      password: PASSWORD,
      expectedError: 'Epic sadface: Username and password do not match any user in this service',
      caseName: 'email with one symbol after @',
    }, 'email_one_symbol_after_at'),
  ], {
    annotation: doc(
      'Negative: locked-out, wrong, and missing-field submissions each surface their error. An email-style ' +
        'username with one character after @ is not a known account, so it gets the credentials mismatch error.',
    ),
  }, ({ username, password, expectedError, caseName }) => async ({ loginPage }) => {
    await test.step(`1. Attempt login with ${caseName}`, async () => {
      await loginPage.login(username, password);
    });
    await test.step(`2. Expect error: '${expectedError}'`, async () => {
      await expect(loginPage.errorMessage).toHaveText(expectedError);
    });
  });

  parametrize('test_logout_returns_to_login_page', [
    param({ inventoryUrl: `${BASE_URL}/inventory.html`, loginUrl: `${BASE_URL}/` }, 'standard_user'),
  ], {
    annotation: doc(
      'A logged-in user who logs out through the burger menu is returned to the login page with the login form shown.',
    ),
  }, ({ inventoryUrl, loginUrl }) => async ({ loggedInInventoryPage }) => {
    await test.step('1. Confirm login succeeded', async () => {
      await expect(loggedInInventoryPage.page).toHaveURL(inventoryUrl);
    });
    const loginPage = await test.step('2. Log out', async () => loggedInInventoryPage.logout());
    await test.step('3. Expect redirect to the login page', async () => {
      await expect(loginPage.page).toHaveURL(loginUrl);
    });
    await test.step('4. Expect the login form', async () => {
      await expect(loginPage.usernameInput).toBeVisible();
      await expect(loginPage.passwordInput).toBeVisible();
      await expect(loginPage.loginButton).toBeVisible();
    });
  });

  parametrize('test_user_can_log_back_in_after_logout', [
    param({ user: STANDARD_USER, expectedProducts: 6 }, 'standard_user'),
    param({ user: PERFORMANCE_GLITCH_USER, expectedProducts: 6 }, 'performance_glitch_user'),
  ], {
    annotation: doc('After logging out, any accepted account can log in again and sees the full product list.'),
  }, ({ user, expectedProducts }) => async ({ loggedInInventoryPage }) => {
    const loginPage = await test.step('1. Log out', async () => loggedInInventoryPage.logout());
    await test.step(`2. Log in as ${user.username}`, async () => {
      await loginPage.login(user.username, user.password);
    });
    await test.step(`3. Assert ${expectedProducts} products are listed`, async () => {
      await expect(loggedInInventoryPage.itemNames).toHaveCount(expectedProducts, { timeout: 15_000 });
    });
  });
});
