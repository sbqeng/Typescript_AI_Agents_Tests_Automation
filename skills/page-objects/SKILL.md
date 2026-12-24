---
name: page-objects
description: How tests use the existing page objects, fixtures and test data — plus a live index of every page object member, fixture and library export.
---
# Page objects, fixtures and test data

The index below is generated from the real source every time this skill is loaded. Trust it over guesses.

## Rules
1. NEVER use raw selectors in a test. Use page-object getters and methods only.
2. NEVER construct a page object in an api or e2e test. Get one from:
   - a fixture: `loginPage` (login screen, already opened) or `loggedInInventoryPage` (logged in as `standard_user`);
   - or the return value of a navigation method, e.g. `const cartPage = await inventory.goToCart()`.
3. Every page-object method is async: `await` it. Getters return a `Locator` and are not awaited.
4. Product slugs are lowercase-hyphenated product names: `sauce-labs-backpack`, `sauce-labs-bike-light`, `sauce-labs-bolt-t-shirt`, `sauce-labs-fleece-jacket`, `sauce-labs-onesie`, `test.allthethings()-t-shirt-(red)`.
5. Accounts come from `src/data/users`. Checkout form data comes from `randomCheckoutInfo()`. Never hardcode other credentials.
6. If a test needs an action or locator that is NOT in the index, do not invent it and do not work around it. Report it as missing page-object API: `<ClassName>.<what is needed>`.

## Live index
{{library_index}}
