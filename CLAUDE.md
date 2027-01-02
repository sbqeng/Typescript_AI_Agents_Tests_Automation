# Mosaic Market test suite and test-writing agents

TypeScript + Playwright Test. Two parts:

- **The suite** — `src/` (page objects, locators, utils, data, API client) and `tests/`, for
  [Mosaic Market](https://github.com/mosaic-market/mosaic-market.github.io), started locally by `shop/`.
- **The agents** — `agent.ts`, `agents/`, `tools/`, `skills/`, `config.ts`: a
  planner, an executor, a debugger and a verifier, run by an orchestrator (`agents/orchestrator/`:
  `write_flow.ts` for `npm run agent`, `debug_flow.ts` for `npm run debug`, `decide.ts` for its role
  and how it checks claims), that write, run and debug tests for the suite. See `agents/README.md`,
  and `agents/orchestrator/README.md` for daily use, call costs and the known gaps (G1–G16).

The only shop is Mosaic Market. `framework_tests/repository.test.ts` fails if the name of the old one comes back.

## Commands

```
npm run setup               # once: checks this computer, downloads packages, shop and Docker images
npm test                    # all tests, in Docker; SANDBOX=off npm test uses the installed Google Chrome
npm run test:unit           # no browser; also test:api, test:e2e
npm run typecheck
npm run test:framework      # tests of the agents themselves (mock models, no usage)
npm run shop                # open the shop; npm run shop:install downloads only the shop
npm run agent -- "goal"     # run the agents on your Claude subscription; --local for Ollama
npm run debug -- "name"     # run a test 5 times, diagnose it, propose a fix; --fix saves it
```

## Test levels

The folder gives each test its tag:

- **`@unit`** (`tests/unit/`) — our own pure logic. No browser or network.
- **`@api`** (`tests/api/`) — the shop's HTTP API, through `ShopApi` (`src/api/client.ts`).
- **`@e2e`** (`tests/e2e/`) — UI tests, from one interaction to a full purchase.

## Test design standard

The full rules are in `skills/test-design-standard/SKILL.md`, which the agents also load.
`tools/checks.ts` enforces them, and `framework_tests/checks.test.ts` runs those checks on the
whole suite, so a hand-written test that breaks a rule fails there too. The main ones:

- A test is always two files: the steps in `tests/<level>/test_<x>.ts`, the values in
  `tests/params/<level>/<x>.yaml`. Never put both in one file.
- `const test = testsFrom('e2e/login.yaml')` (`tests/cases.ts`), then `test.each('name', ...)` for several
  cases, or `test('name', ...)` for one. The name is the same in both files, in plain words.
- No loops, `if`, `switch`, interfaces, types, constants or helper functions in a test file. Put logic in
  a page-object method or in `src/`. No `parametrize`, `doc` or `test.step`.
- One comment above each name in the YAML file: `# Rule: ` and what the test proves. Allure shows it as the
  description, and the agents judge every fix against it.
- Read values one by one, as `data.username`. Each case has exactly the fields that its test reads.
- Keep tests short: act, an empty line, expect.
- Positive, negative and edge cases. Negative cases compare the exact error.
- Web-first assertions. Never `waitForTimeout`.
- `x.page` only as `expect(x.page).toHaveURL(...)` or `.toHaveTitle(...)`, no `x[variable]`, no HTTP calls and no built-in Playwright
  fixtures in a test. These keep generated code from running commands or reaching other sites. The
  lists are in `tools/checks.ts`, the attacks in `framework_tests/security/`.

The test function must destructure its fixtures (`async ({ loginPage, data }) => ...`): Playwright
reads that text to decide what to set up.

Known limitation: Playwright lists every test at `cases.ts`, because that is where `test()`
is called. Running one file works; `file.ts:line` filters don't. Use `-g "invalid login: empty password"`.

## Page objects and locators

- One class per screen in `src/pages/`. Tests get page objects from fixtures or from navigation
  methods (`await inventory.header.goToCart()`), never with `new`.
- `data-testid` values live in `src/locators/<page>.json`. The file is found from the class name
  (`LoginPage` → `login_page.json`). Placeholders: `this.locator('remove_button', { id })`;
  `this.locatorAll('item_name')` finds them all.
- What is on every screen (cart badge, menu, toast) is in `SiteHeader`, as `header` on each page object.
- Use `getByRole` or `getByLabel` in a page object only where no `data-testid` exists. No XPath or raw CSS.

## Data

- `src/data/users.ts` — two customers and six personas, whose names and passwords the YAML files repeat. They are public, in the shop's README.
- `src/data/products.ts` — the twelve products, in whole cents (page objects take a product by its name), and the discount codes.
- `src/data/checkout_factory.ts` — random checkout details from Faker.

## The shop

`shop/` starts one Mosaic Market for each test worker (`shop/README.md`). Every test starts without orders.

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
- The agents' tests and `npm test` run in a closed Docker container (`sandbox/README.md`), and Playwright
  started directly stops. `SANDBOX=off` runs them on this machine. After changing `sandbox/` or `tools/sandbox.ts`, run `npm run test:sandbox`, which needs
  Docker. When `@playwright/test` changes version, change the image in `sandbox/compose.yaml` too.
- TypeScript is pinned to 5.x: `tools/` uses its compiler API, which TypeScript 7 removed.
- After changing `agents/`, `tools/` or `skills/`, run `npm run test:framework`.
