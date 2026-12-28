# SauceDemo test suite and test-writing agents

TypeScript + Playwright Test. Two parts:

- **The suite** — `src/` (page objects, locators, utils, data, API client) and `tests/`, for
  `https://www.saucedemo.com`.
- **The agents** — `agent.ts`, `agents/`, `tools/`, `skills/`, `config.ts`: a
  planner, an executor, a debugger and a verifier, run by an orchestrator (`agents/orchestrator/`:
  `write_flow.ts` for `npm run agent`, `debug_flow.ts` for `npm run debug`, `decide.ts` for its role
  and how it checks claims), that write, run and debug tests for the suite. See `agents/README.md`,
  and `agents/orchestrator/README.md` for daily use, call costs and the known gaps (G1–G16).

`legacy/` is the original Python version of both. Don't extend it.

## Commands

```
npm install
npm test                    # all tests (uses the installed Google Chrome)
npm run test:unit           # no browser; also test:api, test:e2e
npm run typecheck
npm run test:framework      # tests of the agents themselves (mock models, no usage)
npm run shop:install        # download Mosaic Market, the next target, once; npm run shop opens it
npm run parity              # every legacy pytest id has a TypeScript twin
npm run agent -- "goal"     # run the agents on your Claude subscription; --local for Ollama
npm run debug -- test_name  # run a test 5 times, diagnose it, propose a fix; --fix saves it
```

## Test levels

Each `test.describe` has exactly one tag, matching its folder:

- **`@unit`** (`tests/unit/`) — our own pure logic. No browser or network.
- **`@api`** (`tests/api/`) — HTTP contract tests. SauceDemo has no REST API; its only real
  backend calls are telemetry to `events.backtrace.io`. The live app sends the placeholder
  credentials `UNIVERSE`/`TOKEN`, and Backtrace rejects them with 401, which these tests pin.
  They call the real third party on purpose, so a connection error is an environment issue.
- **`@e2e`** (`tests/e2e/`) — UI tests, from one interaction to a full purchase.

## Test design standard

The full rules are in `skills/test-design-standard/SKILL.md`, which the agents also load.
`tools/checks.ts` enforces them, and `framework_tests/checks.test.ts` runs those checks on the
whole suite, so a hand-written test that breaks a rule fails there too. The main ones:

- Declare tests with `parametrize(name, cases, details, body)` from `tests/fixtures.ts`. No
  loops around tests and no direct `test(...)` calls. Cases are `param(values, 'id')`;
  `product(a, b)` combines two lists, like stacked `@pytest.mark.parametrize`.
- What a describe block covers goes in a `/** */` comment above it. The rule a test verifies
  goes in `annotation: doc('...')`, which Allure shows as the description.
- No `if`/`else` or `switch` in a test body. Put that logic in a page-object method or a helper
  function above the describe block.
- Numbered steps: `test.step('1. ...')`, restarting at 1 in each test.
- Positive, negative and edge cases. Negative cases assert the exact error.
- Web-first assertions. Never `waitForTimeout`.
- `x.page` only as `expect(x.page).toHaveURL(...)` or `.toHaveTitle(...)`, no `x[variable]`, no HTTP calls and no built-in Playwright
  fixtures in a test. These keep generated code from running commands or reaching other sites. The
  lists are in `tools/checks.ts`, the attacks in `framework_tests/security/`.

The test function must destructure its fixtures (`async ({ loginPage }) => ...`): Playwright
reads that text to decide what to set up.

Known limitation: Playwright lists every test at `fixtures.ts`, because that is where `test()`
is called. Running one file works; `file.ts:line` filters don't. Use `-g "test_name"`.

## Page objects and locators

- One class per screen in `src/pages/`. Tests get page objects from fixtures or from navigation
  methods (`await inventory.goToCart()`), never with `new`.
- `data-test` values live in `src/locators/<page>.json`. The file is found from the class name
  (`LoginPage` → `login_page.json`), and the getter is the camelCase form of the key
  (`username_input` → `usernameInput`). Placeholders: `this.locator('remove_button', { slug })`.
- SauceDemo uses `data-test`, not Playwright's default `data-testid`, so don't use
  `getByTestId()`. Use `getByRole` in a page object only where no `data-test` exists (the burger
  menu button). No XPath or raw CSS.

## Data

- `src/data/users.ts` — the six fixed accounts. They are public, printed on the login page.
- `src/data/checkout_factory.ts` — random checkout details from Faker.

## Mosaic Market, the next target

`shop/` starts [Mosaic Market](https://github.com/mosaic-market/mosaic-market.github.io) next to the tests, one for
each worker (`shop/README.md`). The suite still targets SauceDemo.

- Never write here why one of its tests fails or that a behaviour is unintended: no comment, document, test name or
  commit message. The shop's own rules say so, because it measures how well failures are investigated.
- Its failing tests stay failing. Never skip or loosen one.
- After changing `shop/`, run `npm run test:framework` and `npm run test:sandbox`.

## Documents

People look at the pictures first, so every document (README, plan, guide, report) is visual first:

- Open with a diagram that shows the main idea. Give each main section its own where one helps:
  a flowchart for steps and decisions, a mind map for an overview, a chart for numbers.
- Short text and tables come after the picture, and give the details. Commands are exact and in order.
- Use Mermaid, which GitHub draws. Render every diagram and look at it in light and dark before you push.
- Keep a diagram to about 10 boxes, with the same colours for the same things as in `README.md`.

## Changing the agents

- No agent can write files or run commands. Only the orchestrator does, in plain code.
- The orchestrator never acts on a claim that ends a run or changes an expected value without
  checking it: in code where possible, with the verifier otherwise. Its rules are in `decide.ts`.
- `SANDBOX=docker` runs the agents' tests and `npm test` in a closed container (`sandbox/README.md`), and
  stops Playwright started directly. It is off by default. After changing `sandbox/` or `tools/sandbox.ts`, run `npm run test:sandbox`, which needs
  Docker. When `@playwright/test` changes version, change the image in `sandbox/compose.yaml` too.
- TypeScript is pinned to 5.x: `tools/` uses its compiler API, which TypeScript 7 removed.
- After changing `agents/`, `tools/` or `skills/`, run `npm run test:framework`.
