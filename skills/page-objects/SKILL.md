---
name: page-objects
description: How tests use the existing page objects, fixtures and test data — plus a live index of every page object member, fixture and library export.
---
# Page objects, fixtures and test data

The index below is generated from the real source every time this skill is loaded. Trust it over guesses.

## Rules
1. NEVER use raw selectors in a test. Use page-object getters and methods only.
2. NEVER construct a page object in an api or e2e test. Get one from:
   - a fixture: `loginPage` (login screen, already opened) or `loggedInInventoryPage` (all patterns, logged in as `anna`);
   - or the return value of a navigation method, e.g. `const cartPage = await inventory.header.goToCart()`.
3. Every page-object method is async: `await` it. Getters return a `Locator` and are not awaited.
4. A product is its name, written in the YAML file: `inventory.addToCart(data.product)`, or `addToCart(...data.products)` for a list. The names, API numbers and prices in cents are in `src/data/products`. Write a shown price as text: `$14.50`.
5. Everything at the top of a screen (cart badge, menu, messages, log out) is on `header`, which every page object has: `inventory.header.cartBadge`.
6. For state that isn't the point of a UI test, e.g. an order to cancel, use the `annaApi` fixture with `orderWithStatus(...)`. It uses the same shop as the browser. Every test starts without orders, so the first order is number 1001.
7. Write the username and password of an account from `src/data/users` in the YAML file. Never use other credentials, except wrong ones in a negative case. When the delivery details don't matter, `inventory.goToOverview(...)` fills in random ones.
8. If a test needs an action or locator that is NOT in the index, do not invent it and do not work around it. Report it as missing page-object API: `<ClassName>.<what is needed>`.

## Live index
{{library_index}}
