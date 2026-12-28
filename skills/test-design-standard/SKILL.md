---
name: test-design-standard
description: The shape every test in this suite must follow — describe block, tag, parametrize, positive/negative/edge cases, descriptions, numbered steps, imports and assertions.
---
# Test design standard

Every test file MUST follow these rules. A checker enforces them before the test is run, and rejects the file with the exact rule that was broken.

## File
- Path: `tests/unit/test_<x>.ts`, `tests/api/test_<x>.ts` or `tests/e2e/test_<x>.ts`.
- If a test for the same behaviour already exists, extend its case list instead of creating a duplicate.

## Structure
1. One `test.describe('Test<Behaviour>', { tag: '@unit' | '@api' | '@e2e' }, () => { ... })` per behaviour. The tag matches the folder.
2. A `/** ... */` comment directly above each `test.describe` says what is under test.
3. Every test is declared with `parametrize('test_<rule>', [cases], { annotation: doc('...') }, body)`. NEVER call `test(...)` directly and NEVER write a loop around tests.
4. Each case is `param({ ...values }, 'readable_id')`. Ids are unique within a test. To combine two case lists use `product(listA, listB)`.
5. `doc('...')` states the rule being verified, and why the negative/edge cases matter.
6. Cover the positive, negative AND edge cases that the plan lists. Negative cases assert the exact error text or exact error class.
7. The body is split into numbered steps, restarting at 1 in each test: `await test.step('1. Add the item', async () => { ... })`.

## The body
The body is a function of the case values that returns the test function: `({ product, expected }) => async ({ loggedInInventoryPage }) => { ... }`.
The inner function MUST destructure the fixtures it uses. If it needs none, write `async () => { ... }`.
NEVER write `if`/`else` or `switch` in the body: a test reads as a straight list of steps. When cases need different actions, use a page-object method that takes the difference as a parameter (e.g. `cartPage.increase(LAPIS, times)`), or a small documented helper function above the `test.describe`. If the cases have little in common, write separate tests.

## Imports
- `import { doc, expect, param, parametrize, test } from '../fixtures';` (add `product` only if used). Unused imports are errors.
- Library code by relative path: `import { LAPIS } from '../../src/data/products';`
- Nothing else, except `import type { ... } from '@playwright/test'`.

## Assertions and waiting
- UI: web-first assertions — `await expect(locator).toHaveText(...)`, `toHaveCount(...)`, `toBeVisible()`, `await expect(page.page).toHaveURL(...)`.
- NEVER `waitForTimeout` or `setTimeout`. If you need to wait, assert on the thing you are waiting for.

## Forbidden
- `test.only`, `test.skip`, `test.fixme`, `test.fail`.
- Selectors in test files (`page.locator(...)`, `getByRole(...)`, CSS, XPath).
- Constructing page objects (`new LoginPage(page)`) in api or e2e tests.
- `x.page` anywhere except `expect(x.page).toHaveURL(...)` and `.toHaveTitle(...)`. For anything else, use a page-object method.
- Playwright's own fixtures (`page`, `context`, `browser`, `request`, `playwright`). Use the fixtures in the index.
- `goto(...)` with a path that doesn't start with `/` in the call itself. Write ``goto(`/${path}`)`` for a path from the case data.
- HTTP calls (`.get(...)`, `.post(...)`). Call a method of the `shopApi`, `annaApi` or `bobApi` fixture.
- `x[name]` with a variable or an expression. Write the property name, or `.at(i)` for an index. To read a different property per case, put a function in the case values.
- `test` or `x.page` under another name, `import ... as` or `import *` from `../fixtures`, and exports.
- Code that reaches the machine or the network, or changes built-in objects: `process`, `fetch`, `eval`, timers, `.constructor`, `.prototype`, `evaluate(...)`, file uploads and screenshots.
- `Object` and `Symbol`, assigning to a member (`x.y = z`), computed keys, `static` members, and `JSON.stringify` with more than one argument.
- Node globals beyond the basic ones (`Array`, `Map`, `Math`, `JSON`, `URL`, `Promise`, ...), and assigning to any global.
- A second parameter after the fixtures (Playwright's `testInfo`), snapshots, attachments and element handles.

## Minimal template
```ts
import { doc, expect, param, parametrize, test } from '../fixtures';
import { LAPIS } from '../../src/data/products';

/** What behaviour of which screen is under test. */
test.describe('TestSomething', { tag: '@e2e' }, () => {
  parametrize('test_rule_name', [
    param({ product: LAPIS, expected: '1' }, 'one_item'),
  ], {
    annotation: doc('The rule being verified, and why the edge/negative cases matter.'),
  }, ({ product, expected }) => async ({ loggedInInventoryPage }) => {
    await test.step('1. Add the item to the cart', async () => {
      await loggedInInventoryPage.addToCart(product);
    });
    await test.step(`2. Assert the badge reads ${expected}`, async () => {
      await expect(loggedInInventoryPage.header.cartBadge).toHaveText(expected);
    });
  });
});
```
