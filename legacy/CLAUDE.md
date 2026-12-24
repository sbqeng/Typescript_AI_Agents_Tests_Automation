# SauceDemo Test Automation Suite

Python + pytest + Playwright test suite for `https://www.saucedemo.com`, adapted from the
conventions in [idavidov13/agentic-playwright](https://github.com/idavidov13/agentic-playwright/blob/main/CLAUDE.md)
for a Python stack and a UI-only target app.

`src/` is the library (page objects, locators, utils, data, API client) and `tests/` is kept
separate, directly under the repo root. `pytest.ini` sets `pythonpath = src`, so the packages
inside `src/` are importable as top-level names. **Test files import them with the `src.`
prefix** (`from src.pages.login_page import LoginPage`); modules *inside* `src/` import their
siblings bare (`from pages.base_page import BasePage`). Keep that split — don't mix the two
styles within one file.

## Testing levels

- **`unit`** (`tests/unit/`) — pure Python logic we wrote ourselves (`utils/price_utils.py`'s
  price parsing and tax/total math). Zero browser/network involvement, runs in milliseconds.
- **`api`** (`tests/api/`) — HTTP contract tests against the app's actual backend.
  SauceDemo's products/cart/checkout are simulated entirely client-side — there is no REST
  API for them. The *only* real backend calls the frontend makes are telemetry, sent via the
  `@backtrace/react` SDK to `events.backtrace.io` (confirmed by capturing network traffic
  through a full login→checkout journey). `src/api/endpoints.py` is the endpoint collection;
  `src/api/client.py` is a thin client built on Playwright's own `APIRequestContext` (not a
  separate HTTP library — one tool for both UI and API tests, same tracing/debugging story);
  `src/api/payloads.py` builds schema-valid request bodies. The live app sends placeholder
  credentials (`universe=UNIVERSE&token=TOKEN`, not real ones) — Backtrace correctly 401s
  them, which these tests pin down as the real, verified, deployed behavior, alongside a 400
  contract test for malformed payloads.
- **`e2e`** (`tests/e2e/`) — UI tests, from a single-page interaction (login outcomes,
  inventory sorting, cart add/remove and badge sync) up to a full multi-step journey
  (login → shop → checkout → order confirmation, including journeys that deliberately
  stop early on a validation error). Not split further — SauceDemo's UI surface doesn't
  justify a separate "functional vs e2e" distinction the way a larger app might.

Each test has exactly one of these three markers (registered in `pytest.ini`). Run a level
with `pytest -m unit`, `-m api`, or `-m e2e`.

`src/api/` and `tests/api/` share the name `api` on purpose and don't collide: `tests/`
(and every subfolder under it) has its own `__init__.py`, so pytest resolves test modules as
`tests.api.test_x`, a fully distinct dotted path from the top-level `api` package that
`pythonpath = src` exposes. Dropping `tests/__init__.py` reintroduces that collision.

## Page Object Model

- One page-object class per screen, under `src/pages/`. Locators are `@property` getters
  returning a `Locator`; action methods are plain methods with a one-line docstring
  explaining intent (locator getters don't need one — the name already says what they are).
- Tests never instantiate a page object directly (no `LoginPage(page)` inside a test body).
  Get one from a `tests/conftest.py` fixture (`login_page`, `logged_in_inventory_page`) or
  from the return value of another page object's navigation method (e.g.
  `cart_page.go_to_checkout()` returns a `CheckoutInfoPage`).
- No `components/` layer. SauceDemo's pages don't share enough markup to justify one yet —
  add it only when real duplication shows up, not preemptively.
- No locator strings live in test files, and none are hardcoded in page objects either —
  see Locator strategy below.

## Locator strategy

Every `data-test` value lives in `src/locators/{page}.json`, one file per page object, keyed
by the same name as the property that exposes it (e.g. `locators/login_page.json` has a
`"username_input"` key, matched by `LoginPage.username_input`). The file is found
automatically — `BasePage._load_locators()` derives the filename from the page object's own
class name (`LoginPage` → `login_page.json`), so there's no per-class wiring to keep in sync.

`BasePage.locator(key, **placeholders)` is the one resolver all page objects call:
```python
# static:
self.locator("login_button")
# templated (value in JSON is "add-to-cart-{slug}"):
self.locator("add_to_cart_button", slug=product_slug)
```
It reads the page's JSON file, resolves `key` to a `data-test` value (filling in any
`{placeholder}` in that value), and returns `self.page.locator('[data-test="..."]')`.

SauceDemo was purpose-built with a `data-test` attribute on nearly every interactive element
(e.g. `data-test="username"`, `data-test="add-to-cart-sauce-labs-backpack"`) — that's why the
resolver targets `[data-test="..."]` directly rather than Playwright's `get_by_test_id()`,
which defaults to the `data-testid` attribute and would silently match nothing on this app.
Fall back to `get_by_role`/`get_by_text` directly in a page object only where no `data-test`
exists (rare on this app). XPath and raw CSS selectors are forbidden.

Adding a new page: create `src/pages/{name}_page.py` and `src/locators/{name}_page.json`
together — the class name must snake_case to the JSON filename, or `BasePage` raises
`FileNotFoundError`.

## Data strategy

Two tiers only, each with a concrete reason to exist:
- `src/data/users.py` — the six fixed SauceDemo accounts (`standard_user`, `locked_out_user`,
  etc.). These are literal, unchangeable app constants, not secrets — they're printed on
  SauceDemo's own login page — so hardcoding them here is correct, not a shortcut.
- `src/data/checkout_factory.py` — one Faker-backed factory for checkout form data
  (first/last name, postal code), the only field set that benefits from randomization.

Don't add a third tier (e.g. a static "invalid values" module) unless a specific test
actually needs it.

## Assertions

Web-first Playwright assertions only (`expect(locator).to_have_text(...)`,
`to_have_count(...)`, etc.). Never `page.wait_for_timeout()` — if something needs waiting for,
assert on it instead.

## Test design standard

Every test in every tier follows the same shape — look at any existing test as a template:

- **Grouped in a class** per behaviour (`TestLogin`, `TestCalculateTax`, …). The class carries
  the `@pytest.mark.{unit,api,e2e}` marker, so individual methods don't repeat it.
- **Parametrized.** Every test method is `@pytest.mark.parametrize`d — one method defines one
  behaviour across many cases, rather than many near-duplicate functions. Use `pytest.param(..., id=...)`
  so each case has a readable id.
- **Covers positive, negative, and edge cases.** A behaviour isn't "done" with only the happy
  path: include the rejections (bad input → error/raise) and the boundaries (empty, zero,
  first/last, float drift, missing placeholder, …). Negative cases assert the failure is
  *loud and specific* (exact error text, exact exception), never a silent wrong value.
- **Docstring** on the class (what the unit under test is) and on each test method (the rule
  being verified, including why the edge/negative cases matter). allure-pytest captures the
  docstring as the test's description in the report.
- **Numbered Allure steps.** The body is organised into `with allure.step("…"):` blocks —
  typically act / assert, or domain steps for a journey. **Each step title is prefixed with
  its 1-based number**, restarting per test method, e.g. `allure.step("1. Add the item to the
  cart")`, `allure.step("2. Assert the badge reads 1")`.

We deliberately do **not** use `@allure.feature`/`@allure.story`/`@allure.title`/`@allure.severity`
— they're report-only grouping/labelling metadata that duplicated the docstring and the
class/marker structure without earning their keep here. The docstring (description) plus
numbered steps are enough. Don't reintroduce them.

When adding a test, extend an existing parametrize list if the behaviour already has a method;
only add a new method for a genuinely new behaviour.

## Running

```
pip install -r requirements.txt
playwright install chromium   # or rely on channel=chrome via pytest.ini if download is blocked
pytest                        # all levels, run from the repo root
pytest -m unit                # fast, no browser
pytest -m api
pytest -m e2e
pytest --headed -m e2e        # watch it drive a real browser
```
`pytest.ini` lives at the repo root — invoking pytest from anywhere else (or passing a path
that doesn't resolve back to this directory) means it won't be found, and
`--browser-channel=chrome` won't apply, which surfaces as Playwright trying to launch a
Chromium binary that was never downloaded.

### Allure reports

`allure-pytest` (in `requirements.txt`) records results when you pass `--alluredir`:

```
pytest --alluredir=allure-results           # run and write raw results
allure serve allure-results                 # open the HTML report (needs the Allure CLI)
```

The `allure-pytest` *plugin* (results) is a Python package and installs with
`requirements.txt`. The `allure` *CLI* (viewer) is a separate Node/Java tool installed
outside pip (e.g. `npm i -g allure-commandline` or your package manager) — raw results are
still written without it; you just can't render the HTML locally until it's installed.

## File organization

```
src/pages/{name}_page.py        page objects (one class per screen)
src/locators/{name}_page.json   that page's data-test values, keyed by property name
src/utils/price_utils.py        pure price/tax calculation helpers
src/data/users.py               fixed SauceDemo test accounts
src/data/checkout_factory.py    Faker-backed checkout form data factory
src/api/endpoints.py            Backtrace telemetry endpoint collection + placeholder creds
src/api/client.py               thin Playwright APIRequestContext-based client
src/api/payloads.py             schema-valid request body factories
tests/unit/                     pure logic tests
tests/api/                       HTTP contract tests against the Backtrace API
tests/e2e/                      UI tests (single-interaction through full journey)
tests/conftest.py               login_page / logged_in_inventory_page / backtrace_api_context fixtures
pytest.ini                      markers, pythonpath=src, --browser-channel=chrome default
```

## A note on the `api` tests

These make real HTTPS calls to a third-party vendor (`events.backtrace.io`) that isn't under
our control. They're written to hit the real endpoint rather than a mock, per explicit
direction — if they fail with a connection error/timeout in a given environment, that's a
network/egress issue in that environment, not a bug in the test or the app.

## Known gap: the agent framework's sandbox

The repo also has an LLM multi-agent framework (`agent.py`, `agents/`, `tools/`,
`config.py`) whose Planner/Executor/Debugger agents sandbox their file/shell tools to
`config.WORKSPACE_DIR`, previously `"workspace"`. That directory no longer exists — `src/`
and `tests/` are now top-level siblings instead of both nesting inside one `workspace/`
folder. `config.WORKSPACE_DIR` has **not** been updated to match; fixing it is a separate
task (and a real decision, not a mechanical rename — it affects what those agents can
read/write/execute).
