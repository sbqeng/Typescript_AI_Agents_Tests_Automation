---
name: page-objects
description: How UI tests use the existing page objects, fixtures and test data — plus a live index of every page object method, locator key, fixture and test account.
---
# Page objects, fixtures and test data

You cannot open files under `src/`. Everything you need from it is listed in the index below, which is generated from the real source every time this skill is loaded — trust it over guesses.

## Rules
1. NEVER call `page.locator(...)`, `page.get_by_*(...)`, `page.click(...)` or `page.fill(...)` in a test. Use page-object properties and methods only.
2. NEVER construct a page object in a test (`LoginPage(page)` is forbidden). Get one from:
   - a fixture: `login_page` (login screen, already opened) or `logged_in_inventory_page` (logged in as `standard_user`);
   - or the return value of a navigation method, e.g. `cart_page = inventory.go_to_cart()`, then `info = cart_page.go_to_checkout()`.
3. Product slugs are lowercase-hyphenated product names: `sauce-labs-backpack`, `sauce-labs-bike-light`, `sauce-labs-bolt-t-shirt`, `sauce-labs-fleece-jacket`, `sauce-labs-onesie`, `test.allthethings()-t-shirt-(red)`.
4. Accounts come from `src.data.users` (e.g. `STANDARD_USER.username`). Checkout form data comes from `src.data.checkout_factory.random_checkout_info()`. Never hardcode other credentials or names.
5. If a test needs a page action or locator that is NOT in the index, do not invent it and do not work around it with raw selectors. Stop and report: `MISSING PAGE OBJECT API: <ClassName>.<what is needed>`.

## Live index
{{page_object_index}}
