# Typescript AI Agents Tests Automation

A Playwright + TypeScript test suite for [saucedemo.com](https://www.saucedemo.com), plus a team
of AI agents that can plan, write, run and debug new tests for it.

> [!IMPORTANT]
> **The agents run on a Claude subscription, no API key with API bill.**
> Give them a goal in plain English:
>
> ```bash
> npm run agent -- "add a test that a removed item can be added to the cart again"
> ```

| I want to… | Go to |
|:---|:---|
| Run the tests | [Quick start](#quick-start) |
| Let the agents write a test | [Create a test with the agents](#create-a-test-with-the-agents) |
| Find out why a test fails | [agents/README.md](agents/README.md#6-debug-an-existing-test) |
| Write a test myself | [What a test looks like](#what-a-test-looks-like) |
| Understand or change the agents | **[agents/README.md](agents/README.md)** |

---

## Quick start

You need **Node.js 22** and **Google Chrome**. For the agents you also need
**[Claude Code](https://claude.com/claude-code)**, signed in with your subscription.

```bash
npm install          # once
npm run test:unit    # fastest check: no browser
npm test             # everything, against the live site
```

---

## The big picture

```mermaid
flowchart LR
    YOU([👤 You]) -->|write by hand| T
    YOU -->|goal in plain English| A["🤖 Agents<br/>plan · write · debug"]
    A -->|only tests that pass| T["🧪 tests/<br/>unit · api · e2e"]
    T -->|use| P["📄 src/<br/>page objects · data"]
    P -->|drive Chrome| S(["🌐 saucedemo.com"])
    T --> R["📊 Allure report"]

    classDef agent fill:#ede9fe,stroke:#7c3aed,stroke-width:3px,color:#4c1d95
    classDef test fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef out fill:#d1fae5,stroke:#059669,color:#064e3b
    class A agent
    class T,P test
    class S,R out
```

**Tests never contain selectors.** They call page objects, and page objects read the selectors
from `src/locators/*.json`. When the site changes, you fix one place.

---

## What is tested

```mermaid
%%{init: {"theme": "base", "themeVariables": {"pie1": "#93c5fd", "pie2": "#c4b5fd", "pie3": "#fcd34d", "pieSectionTextColor": "#111827", "pieOpacity": "1"}}}%%
pie showData title Tests per level (24 December 2026)
    "unit" : 50
    "e2e" : 41
    "api" : 6
```

| Level | Folder | What it checks | Needs |
|:---|:---|:---|:---|
| **unit** | `tests/unit/` | Prices and tax, payloads, locator lookup | Nothing |
| **e2e** | `tests/e2e/` | Login, logout, sorting, cart, checkout | Chrome, internet |
| **api** | `tests/api/` | The site's telemetry calls to Backtrace | Internet |

SauceDemo has no API of its own. Its only real backend calls go to `events.backtrace.io`, so that
is what the API tests cover.

---

## Commands

| Command | What it does |
|:---|:---|
| `npm test` | Run all tests |
| `npm run test:unit` · `test:api` · `test:e2e` | Run one level |
| `npx playwright test tests/e2e/test_login.ts` | Run one file |
| `npx playwright test -g "test_logout"` | Run tests by name |
| `npx playwright test --headed` | Watch the browser while tests run |
| `allure serve allure-results` | Open the report (needs the Allure command-line tool) |
| `npm run agent -- "goal"` | Let the agents write a test |
| `npm run debug -- test_name --runs 5` | Run a test 5 times in a row, find why it fails and propose a fix. Add `--fix` to save it |
| `npm run typecheck` | Check the types |
| `npm run sandbox` | Run the tests in a [closed container](sandbox/README.md) that reaches only the shop |
| `SANDBOX=off npm test` | Run on this machine when `.env` switches the sandbox on. The setting goes before the command, not after it |
| `npm run test:framework` | Test the agents themselves, without using Claude |
| `npm run parity` | Check that every old Python test still has a TypeScript version |

> [!NOTE]
> Run a single test with `-g "test_name"`. Filters like `file.ts:42` don't work here, because
> Playwright sees every test as declared in `tests/fixtures.ts`.

---

## Create a test with the agents

```mermaid
flowchart LR
    G([Goal]) --> P[Planner] --> E[Executor] --> C{Checks} --> R{Run it}
    R -->|passes| OK([✅ in tests/])
    R -->|fails| D[Debugger] --> C

    classDef agent fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef code fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:3px,color:#064e3b
    class P,E,D agent
    class C,R code
    class OK good
```

1. Run `npm run agent -- "your goal"`.
2. Wait. The first two real runs took about 1 and 1½ minutes, with 2 Claude calls each.
3. Read the new test in `tests/` and decide whether to keep it.

**The goal decides the size of the test:**

| Goal | What you get |
|:---|:---|
| `"create a positive test with login and logout flow"` | 1 test, 1 case |
| `"add a test that a removed item can be added to the cart again"` | 1 test, 5 cases: the planner added edge and negative cases |

> [!WARNING]
> **A passing test still needs your review.** The checks catch broken rules and invented methods.
> They can't tell whether the test checks the right thing.

---

## What a test looks like

```ts
import { doc, expect, param, parametrize, test } from '../fixtures';

/** Adding products updates the cart badge. */                          // what is covered
test.describe('TestCart', { tag: '@e2e' }, () => {                     // tag = folder
  parametrize('test_badge_counts_items', [
    param({ slug: 'sauce-labs-backpack', expected: '1' }, 'one_item'), // one case = one test
  ], {
    annotation: doc('The badge equals the number of products added.'), // the rule
  }, ({ slug, expected }) => async ({ loggedInInventoryPage }) => {
    await test.step('1. Add the product', async () => {                // numbered steps
      await loggedInInventoryPage.addToCart(slug);
    });
    await test.step(`2. Expect the badge to read ${expected}`, async () => {
      await expect(loggedInInventoryPage.cartBadge).toHaveText(expected);
    });
  });
});
```

| ✅ Do | ❌ Don't |
|:---|:---|
| List cases with `param(...)` | Loop around tests, or call `test(...)` directly |
| Use page-object getters and methods | Put selectors in a test |
| Put branching in a page object or helper | Write `if/else` or `switch` in a test |
| Wait by asserting on the page | Use `waitForTimeout` |

These rules apply to you and to the agents, and `npm run test:framework` checks every test file
against them. Full version:
[skills/test-design-standard/SKILL.md](skills/test-design-standard/SKILL.md).

---

## Claude reviews pull requests

When a pull request is opened or updated, Claude reads it and comments on GitHub: one comment per
problem, plus a short summary. It never edits, approves or merges. Drafts and forks are skipped.

It needs the [Claude GitHub App](https://github.com/apps/claude) on the repository and the secret
`CLAUDE_CODE_OAUTH_TOKEN`, made with `claude setup-token`. Reviews use your Claude subscription.
The instructions and the model are in
[.github/workflows/claude-review.yml](.github/workflows/claude-review.yml).

---

## Project map

```text
├── tests/              the tests, in unit/ api/ e2e/
│   └── fixtures.ts     fixtures, plus parametrize · param · product · doc
├── src/
│   ├── pages/          one class per screen
│   ├── locators/       data-test values, one JSON file per page
│   ├── data/           test accounts, random checkout details
│   ├── api/            Backtrace client
│   └── utils/          price and tax helpers
│
├── agent.ts            the command you run
├── config.ts           models and limits
├── agents/             planner · executor · debugger
│   └── orchestrator/   runs them in order: write_flow · debug_flow
├── skills/             the instructions the agents follow
├── tools/              checks, test runner, Claude Code connection
├── sandbox/            a closed container for agent-written tests, off by default
├── framework_tests/    tests of the agents
├── runs/               a folder for every agent run (not in git)
│
├── .github/workflows/  Claude's pull request review
├── docs/               how the project moved from Python
└── legacy/             the original Python version, not maintained
```

---

## Read more

| Document | For |
|:---|:---|
| [agents/README.md](agents/README.md) | How the agents work and how to change them |
| [CLAUDE.md](CLAUDE.md) | Project rules, also read by Claude Code |
| [docs/typescript-port/README.md](docs/typescript-port/README.md) | The move from Python to TypeScript |
