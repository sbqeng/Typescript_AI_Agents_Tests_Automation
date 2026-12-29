import { randomCheckoutInfo } from '../../src/data/checkout_factory';
import { expect, testsFrom } from '../cases';

const test = testsFrom('unit/checkout_factory.yaml');

test.each('every field is filled', async ({ data }) => {
  expect(randomCheckoutInfo()).toHaveProperty(data.field, expect.stringMatching(/^\S(.*\S)?$/));
});
