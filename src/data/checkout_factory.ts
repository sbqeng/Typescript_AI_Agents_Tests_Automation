import { faker } from '@faker-js/faker';

export interface CheckoutInfo {
  readonly firstName: string;
  readonly lastName: string;
  readonly postalCode: string;
}

/** Generate a valid, random first/last name and postal code for the checkout form. */
export function randomCheckoutInfo(): CheckoutInfo {
  return Object.freeze({
    firstName: faker.person.firstName(),
    lastName: faker.person.lastName(),
    postalCode: faker.location.zipCode(),
  });
}
