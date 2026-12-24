# Plan: Port the SauceDemo suite from Python to TypeScript

> **Status: done (2026-12-24).** This is the original plan, kept for reference. The result differs in
> places: it lives at the repo root instead of `ts/`, and the agents were ported too. For how things
> work now, see [CLAUDE.md](../../CLAUDE.md) and [agents/README.md](../../agents/README.md).

## 1. Goal

Rewrite the Python + pytest + Playwright suite as TypeScript + `@playwright/test`, keeping
behaviour, coverage and reporting the same. The Python suite stays runnable until the
TypeScript suite reaches parity, then it is retired.

**Out of scope for this port:** changing the SauceDemo tests' intent, adding new test cases,
and rewriting the local Python agent framework (see §7, decision D2).

## 2. Current state (measured, not estimated)

| Tier | Files | Tests collected | Source it exercises |
|---|---|---|---|
| `unit` | 3 | 50 | `price_utils`, payload factories, locator resolution |
| `e2e` | 5 | 35 | login, inventory, cart, checkout journey, checkout validation |
| `api` | 1 | 6 | Backtrace telemetry endpoint (real HTTPS) |
| **Total** | **9** | **91** | |

Python code size: about 670 lines in `tests/`, about 376 lines in `src/`.

## 3. Target architecture

```
ts/                                  (new folder, Python suite untouched until parity)
├── package.json
├── playwright.config.ts             projects per tier, reporter: allure-playwright + list
├── tsconfig.json
├── src/
│   ├── pages/                       one class per screen (login-page.ts, ...)
│   ├── locators/                    the SAME *.json files, copied unchanged
│   ├── utils/price-utils.ts
│   ├── data/users.ts, checkout-factory.ts
│   └── api/endpoints.ts, client.ts, payloads.ts
└── tests/
    ├── fixtures.ts                  test.extend(...) replaces conftest.py
    ├── unit/*.spec.ts
    ├── api/*.spec.ts
    └── e2e/*.spec.ts
```

**Kept identical on purpose:** the `data-test` locator JSON files, the three-tier split,
the numbered step titles, the docstring-as-description habit (as JSDoc), and the rule that
tests never construct page objects directly.

## 4. Concept mapping

| Python / pytest today | TypeScript equivalent | Risk |
|---|---|---|
| `BasePage._load_locators()` reads JSON by class name | Same, via `fs.readFileSync` keyed by class name | Low |
| `@pytest.mark.unit/api/e2e` on a class | `tag: ['@unit']` on `test.describe` + `--grep` | Low |
| `TestX` classes | `test.describe('X', ...)` | Low |
| `@pytest.mark.parametrize` + `pytest.param(id=)` | `test.describe` + `for` loop over a table with a `name` field | Medium: needs one helper for readable test names |
| `conftest.py` fixtures (`login_page`, `logged_in_inventory_page`) | `test.extend<{...}>({...})` in `tests/fixtures.ts` | Low |
| `allure.step("1. ...")` | `test.step("1. ...", async () => ...)` plus `allure-playwright` reporter | Low (Playwright steps already appear in the report) |
| Faker (Python) | `@faker-js/faker` | Medium: random data differs; tests must not depend on exact values |
| `APIRequestContext` in `src/api/client.py` | Playwright's built-in `request` fixture | Low |
| `expect(locator)` (Python) | `expect(locator)` (TS): same web-first assertions | Low |
| `pytest --browser-channel=chrome` | `use: { channel: 'chrome' }` in config | Low |
| `price_utils` with `pytest.approx` | `expect(x).toBeCloseTo(y, 2)` | Low, but float drift cases need the same edge values |

## 5. Phases

Each phase ends with a checkpoint. Nothing moves on until the checkpoint passes.

| # | Phase | Deliverable | Checkpoint (pass = yes) |
|---|---|---|---|
| 0 | Scaffold | `ts/` with `package.json`, config, tsconfig, empty tier folders | `npx playwright test --list` runs without error |
| 1 | Pure logic | `price-utils.ts`, payload factories, locator resolver, and their unit specs | All **50** unit cases pass, same ids as Python |
| 2 | Pilot e2e | Port `LoginPage`, `BasePage`, the fixtures, and `test_login.py` (10 cases) | 10/10 pass against saucedemo.com; report shows numbered steps |
| 3 | Remaining UI | Inventory, cart, checkout pages and their specs (25 cases) | 35/35 e2e cases pass, same ids as Python |
| 4 | API tier | `endpoints.ts`, `client.ts`, `payloads.ts`, 6 specs | 6/6 pass, or a documented network failure (see §8) |
| 5 | Reporting | Allure output matches the Python run's structure | Side-by-side report review by the maintainer |
| 6 | Parity sign-off | Both suites run in CI-style order | Maintainer approves; Python suite moved to `legacy/` or deleted (D3) |

Phase 2 is the pilot on purpose: login is small, touches the base page, the fixtures and the
reporting, so it exposes most of the design problems early.

## 6. Verification

- **Parity by id:** every Python test id maps to a TypeScript test title. A script compares the
  two lists and fails on any missing case. (The Python ids come from `pytest --collect-only -q`.)
- **Same outcomes:** run both suites against the live site and compare pass/fail per case.
- **Step count:** each TypeScript test has the same number of numbered steps as its Python twin.
- **Reports:** Allure output checked side by side in phase 5.

## 7. Decisions needed from you

| ID | Question | Recommendation | Why it matters |
|---|---|---|---|
| **D1** | Port everything, or only the e2e tier first? | Everything, in the phase order above | Splitting leaves two half-suites to maintain |
| **D2** | Keep the Python local-agent framework as is, or point it at TypeScript? | Keep it as is for now. Point it at TypeScript in a later, separate task | A 2B model writing TypeScript is a bigger risk than the port itself (see §8) |
| **D3** | After parity, delete the Python tests or move them to `legacy/`? | Move to `legacy/` for one release, then delete | Gives a fallback and a comparison point |
| **D4** | Faker: keep random data, or fix seeds? | Keep random, with a seed printed on failure | Random data is the point of the factory; a seed keeps failures reproducible |

## 8. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Parametrized tests get unreadable names in TypeScript | High | Medium | One helper that builds the title from the case's `name` field |
| Faker output differs between runs and breaks a test | Medium | Medium | Tests assert on the data they entered, not on fixed values |
| The Backtrace API tests fail from a network-restricted machine | Medium | Low | Already documented in CLAUDE.md as an egress issue, not a bug; keep the same behaviour |
| Two suites drift apart during the port | Medium | High | Phase checkpoints and the id-parity script in §6 |
| Local agents can't drive the port reliably | High | Medium | Port by hand (or with Claude); D2 keeps the agents out of the critical path |
| CLAUDE.md goes stale again | Medium | Medium | Update CLAUDE.md as part of phase 0, not at the end |

## 9. Things to update when the port lands

- `CLAUDE.md`: stack, commands (`npx playwright test`), conventions, file layout.
- `AGENTS_GUIDE.md`: the `page-objects` skill still points at Python `src/`.
- Remove the stale "known gap" text about `WORKSPACE_DIR` (already fixed in `config.py`).
