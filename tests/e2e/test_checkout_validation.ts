import { doc, expect, param, parametrize, test } from '../fixtures';

const BACKPACK = 'sauce-labs-backpack';

/** The checkout information step blocks progress until every required field is filled. */
test.describe('TestCheckoutValidation', { tag: '@e2e' }, () => {
  parametrize('test_missing_required_field_blocks_checkout', [
    param({ firstName: '', lastName: 'Doe', postalCode: '12345', expectedError: 'Error: First Name is required', missingField: 'first name' }, 'first_name'),
    param({ firstName: 'John', lastName: '', postalCode: '12345', expectedError: 'Error: Last Name is required', missingField: 'last name' }, 'last_name'),
    param({ firstName: 'John', lastName: 'Doe', postalCode: '', expectedError: 'Error: Postal Code is required', missingField: 'postal code' }, 'postal_code'),
    param({ firstName: '', lastName: '', postalCode: '', expectedError: 'Error: First Name is required', missingField: 'all fields' }, 'all_empty'),
  ], {
    annotation: doc(
      "Negative: continuing with any required field blank surfaces that field's error. When several are blank, " +
        'SauceDemo reports the first missing field (first name), which the `all_empty` case pins down.',
    ),
  }, ({ firstName, lastName, postalCode, expectedError, missingField }) => async ({ loggedInInventoryPage }) => {
    const infoPage = await test.step('1. Add a product and advance to the checkout information step', async () => {
      await loggedInInventoryPage.addToCart(BACKPACK);
      return (await loggedInInventoryPage.goToCart()).goToCheckout();
    });
    await test.step(`2. Submit the form with ${missingField} missing`, async () => {
      await infoPage.fillInfo(firstName, lastName, postalCode);
      await infoPage.continueButton.click();
    });
    await test.step(`3. Expect error: '${expectedError}'`, async () => {
      await expect(infoPage.errorMessage).toHaveText(expectedError);
    });
  });
});
