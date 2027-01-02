import { describe, expect, it } from 'vitest';
import { showFailures } from '../agents/debugger';

/** The debugger gets the page only when the error is about what is on it, not about a wrong value. */
describe('showFailures sends the page', () => {
  const page = '- button "Add to cart"';
  const failure = (error: string) => [{ title: 'sold out', error, page }];

  it.each([
    'Expected: 3\nReceived: 0',
    'Expected: visible\nReceived: hidden',
    'Expected: ["Sold out"]\nReceived: []',
    'locator.click: element(s) not found',
  ])('when the error is: %s', (error) => {
    expect(showFailures(failure(error))).toContain('The page when it failed');
  });

  it('leaves it out for a wrong value', () => {
    expect(showFailures(failure('Expected: "Sold out"\nReceived: "Only 3 left"'))).not.toContain('The page when it failed');
  });
});
