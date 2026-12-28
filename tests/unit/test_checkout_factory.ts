import { doc, expect, param, parametrize, test } from '../fixtures';
import { randomCheckoutInfo } from '../../src/data/checkout_factory';

/** Random delivery details, which the checkout tests rely on. */
test.describe('TestCheckoutFactory', { tag: '@unit' }, () => {
  parametrize('test_every_field_is_filled', [
    param({ read: (): string => randomCheckoutInfo().firstName }, 'first_name'),
    param({ read: (): string => randomCheckoutInfo().lastName }, 'last_name'),
    param({ read: (): string => randomCheckoutInfo().postalCode }, 'postal_code'),
  ], {
    annotation: doc('No field is blank or has spaces around it, because the shop refuses a blank and trims the rest.'),
  }, ({ read }) => async () => {
    const value = await test.step('1. Make random details and read the field', async () => read());
    await test.step('2. Expect text without spaces around it', async () => {
      expect(value).not.toBe('');
      expect(value).toBe(value.trim());
    });
  });
});
