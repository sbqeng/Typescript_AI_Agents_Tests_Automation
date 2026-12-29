---
name: test-design-standard
description: The shape every test in this suite must follow — the steps in a test file, the values in a YAML file, positive/negative/edge cases, rules, imports and assertions.
---
# Test design standard

A test is always TWO files: the steps in code, and the values in YAML. Every test MUST follow these rules. A checker enforces them before the test is run, and rejects the files with the exact rule that was broken.

## Files
| Test file, only steps | YAML file, only values | Level |
|:--|:--|:--|
| `tests/unit/test_<x>.ts` | `tests/params/unit/<x>.yaml` | our own logic, no browser |
| `tests/api/test_<x>.ts` | `tests/params/api/<x>.yaml` | the shop's HTTP API |
| `tests/e2e/test_<x>.ts` | `tests/params/e2e/<x>.yaml` | the shop in the browser |

If a test for the same behaviour already exists, add a case to its YAML instead of creating a duplicate. Often that needs no code at all.

## Template
`tests/e2e/test_login.ts`
```ts
import { expect, testsFrom } from '../cases';

const test = testsFrom('e2e/login.yaml');

test.each('invalid login', async ({ loginPage, data }) => {
  await loginPage.login(data.username, data.password);

  await expect(loginPage.errorMessage).toHaveText(data.message);
});

test('login survives a reload', async ({ loggedInInventoryPage, data }) => {
  await loggedInInventoryPage.reload();

  await expect(loggedInInventoryPage.header.account).toHaveText(data.account);
});
```
`tests/params/e2e/login.yaml`
```yaml
# Rule: Negative: wrong and missing credentials each show their error.
invalid login:
  wrong password: { username: anna, password: wrong, message: Username and password do not match any user in this shop }
  empty password: { username: anna, password: '', message: Password is required }

# Rule: Reloading the page keeps the user signed in.
login survives a reload:
  account: Signed in as anna
```

## The YAML file
1. Each test has one part, under exactly the test's name.
2. Directly above it, one comment: `# Rule: ` and what the test proves. NEVER change the rule of an existing test.
3. Under `test.each(...)`: one line per case, `case name: { field: value, ... }`. Under `test(...)`: the fields themselves.
4. Cover the positive, negative AND edge cases that the plan lists. Negative cases give the exact error text.
5. Each case has exactly the fields that the test reads as `data.<field>`: none missing, none unused. When only some cases need a field, write `null` in the others.
6. Put quotes around text with a comma, a `: ` or a ` #`, around empty text (`''`), around text that looks like a number or `true` (`'3'`, `'14.50'`, `'10115'`), and around text that starts with `#`, `[`, `{`, `*`, `&`, `!`, `%`, `@` or a quote. `$14.50` needs none.
7. `toHaveText` and `toHaveValue` need text, so write `badge: '1'`. `toHaveCount` needs a number, so write `count: 3`.
8. NEVER use anchors (`&x`), aliases (`*x`) or tags (`!x`).

## The test file
1. Only imports, the one line `const test = testsFrom('<level>/<x>.yaml');`, and tests. No helper functions, constants, interfaces, types or classes.
2. `test.each('name', body)` runs once for each case. `test('name', body)` has one case.
3. Names are plain words: `invalid login`. No `:` in a test name or a case name.
4. The body is `async ({ fixtures, data }) => { ... }` with no other parameter. It MUST destructure what it uses.
5. NEVER write a loop (`for`, `while`, `forEach`), `if` or `switch`. When cases need different actions, give a page-object method the difference as a value (`cartPage.increase(data.product, data.plus)`), or write two tests.
6. Keep it short: act, an empty line, then expect. Repeat for a longer journey.
7. Use values one by one, as `data.username`. Never pass `data` itself on, destructure it or write `data[x]`.

## Imports
- `import { expect, testsFrom } from '../cases';`
- Library code by relative path: `import { orderWithStatus } from '../../src/api/orders';`
- Nothing else. Unused imports are errors.

## Assertions and waiting
- UI: web-first assertions — `await expect(locator).toHaveText(...)`, `toHaveCount(...)`, `toBeVisible()`, `await expect(page.page).toHaveURL(...)`.
- Compare the exact text with `toHaveText`. Use `toContainText` only when the element holds more than the test is about.
- NEVER `waitForTimeout` or `setTimeout`. If you need to wait, assert on the thing you are waiting for.

## Forbidden
- `test.only`, `test.skip`, `test.fixme`, `test.fail`, `test.use`, `test.step`, `test.describe`.
- Selectors in test files (`page.locator(...)`, `getByRole(...)`, CSS, XPath).
- Constructing page objects (`new LoginPage(page)`) in api or e2e tests.
- `x.page` anywhere except `expect(x.page).toHaveURL(...)` and `.toHaveTitle(...)`. For anything else, use a page-object method.
- Playwright's own fixtures (`page`, `context`, `browser`, `request`, `playwright`). Use the fixtures in the index.
- `goto(...)` with a path that doesn't start with `/` in the call itself. Write ``goto(`/${data.path}`)`` for a path from the YAML file.
- HTTP calls (`.get(...)`, `.post(...)`). Call a method of the `shopApi`, `annaApi` or `bobApi` fixture.
- `x[name]` with a variable or an expression. Write the property name, or `.at(i)` for an index.
- `test`, `testsFrom` or `x.page` under another name, `import ... as` or `import *` from `../cases`, and exports.
- Code that reaches the machine or the network, or changes built-in objects: `process`, `fetch`, `eval`, timers, `.constructor`, `.prototype`, `evaluate(...)`, file uploads and screenshots.
- `Object` and `Symbol`, assigning to a member (`x.y = z`), computed keys, `static` members, and `JSON.stringify` with more than one argument.
- Node globals beyond the basic ones (`Array`, `Map`, `Math`, `JSON`, `URL`, `Promise`, ...), and assigning to any global.
- Snapshots, attachments and element handles.
