# Typescript AI Agents Tests Automation

**Tests for [Mosaic Market](https://github.com/mosaic-market/mosaic-market.github.io), a demo tile shop, and AI agents that write and debug them.**

```mermaid
flowchart LR
    YOU(["👤 You"]) -->|"goal in plain English"| A["🤖 Agents<br/>plan · write · debug"]
    YOU -->|"write by hand"| T["🧪 Tests<br/>unit · api · e2e"]
    A -->|"only tests that pass"| T
    T -->|"through page objects"| S(["🏪 The shop,<br/>on your computer"])
    T --> R(["📊 Report"])

    classDef you fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef agent fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    class YOU you
    class A agent
    class T test
    class S,R good
```

> [!IMPORTANT]
> **The agents run on a Claude subscription, no API key with API bill.**
> Give them a goal in plain English:
>
> ```bash
> npm run agent -- "add a test that a removed item can be added to the cart again"
> ```

### What you can do here

```mermaid
%%{init: {"theme": "base", "themeVariables": {"git0": "#2563eb", "gitBranchLabel0": "#ffffff", "cScale1": "#bfdbfe", "cScaleLabel1": "#1e3a8a", "cScale2": "#ddd6fe", "cScaleLabel2": "#4c1d95", "cScale3": "#a7f3d0", "cScaleLabel3": "#064e3b", "cScale4": "#fde68a", "cScaleLabel4": "#78350f"}}}%%
mindmap
  root((This project))
    🧪 Test the shop
      Run everything
      Run one test
      Watch the browser
    🤖 Use the agents
      Write a new test
      Find why a test fails
      Propose a fix
    🔒 Stay safe
      Checks on every test
      Sandbox in Docker
      You review the result
    👀 Get reviews
      Claude reads each pull request
```

| I want to… | Go to |
|:---|:---|
| Run the tests | [Quick start](#quick-start) |
| Let the agents write a test | [Create a test with the agents](#create-a-test-with-the-agents) |
| Open the shop in my browser | [shop/README.md](shop/README.md) |
| Keep agent-written tests away from my files | [Run in Docker or on your computer](#run-in-docker-or-on-your-computer) |
| Find out why a test fails | [agents/README.md](agents/README.md#6-debug-an-existing-test) |
| Write a test myself | [What a test looks like](#what-a-test-looks-like) |
| Understand or change the agents | **[agents/README.md](agents/README.md)** |

---

## Quick start

```mermaid
flowchart LR
    A["📦 npm run setup<br/><i>once</i>"] --> Q{"Docker?"}
    Q -->|"yes, the default"| D["🧪 npm test"] --> D1["🔒 Runs in a closed<br/>container"]
    Q -->|"no"| L["🧪 SANDBOX=off<br/>npm test"] --> L1["⚠️ Runs directly on<br/>your computer"]

    classDef you fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    classDef bad fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    class A,D,L test
    class Q you
    class D1 good
    class L1 bad
```

**`npm run setup` prepares everything.** It installs the npm packages, checks the programs below, and downloads
the shop and the Docker images. It installs no program itself, and says how to get what is missing. Run it again at any time.

| Way | You need | Commands |
|:---|:---|:---|
| 🔒 **In Docker**, the default | **Node.js 22**, **git**, **[Docker](#set-up-docker)**, 3.8 GB on disk | `npm run setup`<br/>`npm test` |
| 💻 **On your computer**, without protection | **Node.js 22**, **git**, **Python 3.12** or later as `python3`, **Google Chrome** | `SANDBOX=off npm run setup`<br/>`SANDBOX=off npm test` |

For the agents you also need **[Claude Code](https://claude.com/claude-code)**, signed in with your subscription.

> [!NOTE]
> **`npm test` shows failed tests, and that is expected.** Some tests of the shop fail and stay that way:
> never skip or loosen one. See [What is tested](#what-is-tested).

To get the latest version later, on the `main` branch:

```bash
git pull
npm run setup          # only does what is missing
```

---

## Run in Docker or on your computer

```mermaid
flowchart TB
    T["🤖 A test written by an agent"] --> Q{"SANDBOX=off?"}
    Q -->|"no, the default"| B["🔒 Runs in a closed<br/>Docker container"]
    Q -->|"yes"| L["💻 Runs directly<br/>on your computer"]
    B --> B1["✅ Can't see your files,<br/>reaches only the shop"]
    L --> L1["⚠️ Could read your files<br/>and reach any site"]

    classDef you fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef agent fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    classDef bad fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    class T agent
    class Q you
    class L,L1 bad
    class B,B1 good
```

If Docker isn't ready, `npm test` and the agents stop and say why. They never run the tests on your computer instead.

### Set up Docker

**1. Check Docker.** Both commands must work without `sudo`:

```bash
docker info
docker compose version
```

If they don't, [install Docker Engine](https://docs.docker.com/engine/install/ubuntu/) (it includes
Compose), then [let your user run it without `sudo`](https://docs.docker.com/engine/install/linux-postinstall/).
That gives your user, and every program you run, full control of the computer through Docker. The tests in
the sandbox don't get it.

**2. Download the rest, then try it.** The Playwright image is a 1 GB download and takes 3.7 GB on disk. The Python
image, which runs the [shop](shop/README.md), takes 75 MB:

```bash
npm run setup
npm test             # starts with "Running in the sandbox..."
```

| Now I want to… | Command |
|:---|:---|
| Run one file, or tests by name | `npm test -- tests/e2e/test_login.ts` · `npm test -- -g "logout"` |
| Watch the browser | `SANDBOX=off npx playwright test --headed` |
| Run once without Docker | `SANDBOX=off npm test` (the setting goes **before** the command) |
| Never use Docker | Add the line `SANDBOX=off` to `.env`, a file that stays on your computer |
| See if anything was left running | `docker ps -a --filter name=agents-sandbox-` |
| Remove leftovers, when no tests are running | `docker rm -f $(docker ps -aq --filter name=agents-sandbox-)` |
| Free the 3.8 GB | `docker rmi $(grep -oE '(mcr\|python)[^ ]+@sha256[^ ]+' sandbox/compose.yaml)` |

How it works and what it doesn't protect against: [sandbox/README.md](sandbox/README.md).

---

## How the tests are built

```mermaid
flowchart LR
    T["🧪 Test<br/><i>what should happen</i>"] --> P["📄 Page object<br/><i>how to do it</i>"] --> L["🏷️ Locators JSON<br/><i>where it is on the page</i>"] --> S(["🏪 The shop"])

    classDef you fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    class T,P test
    class L you
    class S good
```

**Tests never contain selectors.** When the shop changes, you fix one place: `src/locators/*.json`.

---

## What is tested

```mermaid
%%{init: {"theme": "base", "themeVariables": {"pie1": "#93c5fd", "pie2": "#c4b5fd", "pie3": "#fcd34d", "pieSectionTextColor": "#111827", "pieOpacity": "1", "pieTitleTextColor": "#7d8590", "pieLegendTextColor": "#7d8590"}}}%%
pie showData title Tests per level (28 December 2026)
    "e2e" : 86
    "api" : 66
    "unit" : 34
```

| Level | Folder | What it checks | Needs |
|:---|:---|:---|:---|
| **e2e** | `tests/e2e/` | Login, sorting, search, cart, checkout, my orders, menu | A browser, the shop |
| **api** | `tests/api/` | Signing in, products, orders from placing to cancelling | The shop |
| **unit** | `tests/unit/` | Prices and discounts, checkout details, locator lookup | Nothing |

No test needs the internet. Each test worker starts [its own shop](shop/README.md), and every test
starts without orders.

**Failing tests are part of this suite.** The shop measures how well failures are investigated, so its rules
say: a failing test stays as it is, and nothing in the repository says why it fails. To investigate one:

```bash
npm run debug -- "test name"
```

---

## Commands

```mermaid
%%{init: {"theme": "base", "themeVariables": {"git0": "#2563eb", "gitBranchLabel0": "#ffffff", "cScale1": "#bfdbfe", "cScaleLabel1": "#1e3a8a", "cScale2": "#ddd6fe", "cScaleLabel2": "#4c1d95", "cScale3": "#a7f3d0", "cScaleLabel3": "#064e3b", "cScale4": "#fde68a", "cScaleLabel4": "#78350f", "cScale5": "#e2e8f0", "cScaleLabel5": "#1e293b"}}}%%
mindmap
  root((npm))
    🧪 Tests
      npm test
      npm run test:unit
      npm run test:api
      npm run test:e2e
    🤖 Agents
      npm run agent
      npm run debug
    🔒 Sandbox
      npm run sandbox
      npm run test:sandbox
    🏪 Shop
      npm run setup
      npm run shop
    🔧 Checks
      npm run typecheck
      npm run test:framework
```

| Command | What it does |
|:---|:---|
| `npm run setup` | Check this computer, then download the packages, the shop and the Docker images. With `SANDBOX=off` in front, prepare to run without Docker |
| `npm test` | Run all tests, in Docker |
| `npm run test:unit` · `test:api` · `test:e2e` | Run one level |
| `npm test -- tests/e2e/test_login.ts` | Run one file |
| `npm test -- -g "logout"` | Run tests by name |
| `SANDBOX=off npx playwright test --headed` | Watch the browser while tests run, on this machine |
| `allure serve allure-results` | Open the report of a run with `SANDBOX=off` (needs the Allure command-line tool) |
| `npm run agent -- "goal"` | Let the agents write a test |
| `npm run debug -- "test name" --runs 5` | Run a test 5 times in a row, find why it fails and propose a fix. Add `--fix` to save it |
| `npm run typecheck` | Check the types |
| `SANDBOX=off npm test` | Run on this machine, without Docker. The setting goes before the command, not after it |
| `npm run sandbox` | Run the tests in the [closed container](sandbox/README.md), also when `.env` says `SANDBOX=off` |
| `npm run test:sandbox` | Try harmless attacks on the sandbox, which must stop them |
| `npm run shop` | Open [Mosaic Market](shop/README.md) on this machine. `npm run shop:install` downloads only the shop |
| `npm run test:framework` | Test the agents themselves, without using Claude |

> [!NOTE]
> The `npx playwright test` commands need `SANDBOX=off` in front, because they run on this machine.
>
> Run a single test with `-g "invalid login: empty password"`. Filters like `file.ts:42` don't work here, because
> Playwright sees every test as declared in `tests/cases.ts`.

---

## Create a test with the agents

```mermaid
flowchart TB
    G(["🎯 Your goal"]) --> P["📋 Planner<br/><i>lists the cases</i>"] --> E["✍️ Executor<br/><i>writes steps + YAML</i>"] --> C["🛡️ Checks<br/><i>every rule</i>"]
    C -->|"rule broken"| E
    C -->|"ok"| R["▶️ Run it"]
    R -->|"fails"| D["🔍 Debugger<br/><i>finds why</i>"] --> C
    R -->|"passes"| OK(["✅ Saved in tests/<br/>You review it"])

    classDef agent fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef code fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:3px,color:#064e3b
    class P,E,D agent
    class C,R code
    class OK good
    class G code
```

1. Run `npm run agent -- "your goal"`.
2. Wait. The first two real runs took about 1 and 1½ minutes, with 2 Claude calls each.
3. Read the new test in `tests/` and its values in `tests/params/`, and decide whether to keep it.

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

```mermaid
flowchart LR
    T["🧪 tests/e2e/test_login.ts<br/><b>the steps</b><br/><i>'invalid login'</i>"] <-->|"same name"| Y["📋 tests/params/e2e/login.yaml<br/><b>the values</b><br/><i>invalid login: 2 cases</i>"]
    Y --> R1["▶️ invalid login: wrong password"]
    Y --> R2["▶️ invalid login: empty password"]

    classDef you fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    class T test
    class Y you
    class R1,R2 good
```

**A test is always two files.** The steps, in `tests/e2e/test_login.ts`:

```ts
import { expect, testsFrom } from '../cases';

const test = testsFrom('e2e/login.yaml');                          // the values, and the tag @e2e

test.each('invalid login', async ({ loginPage, data }) => {        // once for each case
  await loginPage.login(data.username, data.password);

  await expect(loginPage.errorMessage).toHaveText(data.message);   // the exact text
});
```

The values, in `tests/params/e2e/login.yaml`:

```yaml
# Rule: Negative: wrong and missing credentials each show their error.
invalid login:
  wrong password: { username: anna, password: wrong, message: Username and password do not match any user in this shop }
  empty password: { username: anna, password: '', message: Password is required }
```

**To add a test, add a line** to the YAML file. You need new code only when the steps are different.

| In the code | Means |
|:---|:---|
| `test.each('name', ...)` | Runs once for each case under that name |
| `test('name', ...)` | Has one case: its values are directly under the name |
| `data.username` | The value of the case that is running |
| `# Rule:` | What the test proves. The agents judge every fix against it, and the report shows it |

| ✅ Do | ❌ Don't |
|:---|:---|
| Put values in the YAML file | Write a loop, a constant or an interface in a test file |
| Use page-object getters and methods | Put selectors in a test |
| Put branching in a page object, or write two tests | Write `if/else` or `switch` in a test |
| Compare the exact text | Check only that some text is there |
| Wait by asserting on the page | Use `waitForTimeout` |

A misspelled name or field stops with a message that names it. Put quotes around a value that looks like
a number but is text (`badge: '1'`), and around text with a comma or a colon followed by a space.

These rules apply to you and to the agents, and `npm run test:framework` checks every test
against them. Full version:
[skills/test-design-standard/SKILL.md](skills/test-design-standard/SKILL.md).

---

## Claude reviews pull requests

```mermaid
flowchart LR
    PR["🔀 Pull request<br/>opened or updated"] --> C["🤖 Claude reads it"] --> K["💬 Comments<br/>and a summary"] --> Y(["👤 You decide<br/>and merge"])

    classDef you fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef agent fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    class PR test
    class C,K agent
    class Y you
```

When a pull request is opened or updated, Claude reads it and comments on GitHub: one comment per
problem, plus a short summary. It never edits, approves or merges. Drafts and forks are skipped.

It needs the [Claude GitHub App](https://github.com/apps/claude) on the repository and the secret
`CLAUDE_CODE_OAUTH_TOKEN`, made with `claude setup-token`. Reviews use your Claude subscription.
The instructions and the model are in
[.github/workflows/claude-review.yml](.github/workflows/claude-review.yml).

---

## Project map

```mermaid
flowchart LR
    subgraph SUITE ["🧪 The suite"]
        T["tests/"] --> SRC["src/"]
    end
    subgraph AGENTS ["🤖 The agents"]
        AG["agent.ts"] --> O["agents/<br/>orchestrator"] --> R["planner · executor<br/>debugger · verifier"]
        O --> TL["tools/<br/>checks, runner"]
        R -.->|"follow"| SK["skills/"]
    end
    TL -->|"runs"| BOX["🔒 sandbox/"] --> T

    classDef agent fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    class T,SRC test
    class AG,O,R,TL,SK agent
    class BOX good
```

```text
├── tests/              the tests, in unit/ api/ e2e/
│   ├── params/         the values of the tests, in YAML: unit/ api/ e2e/
│   ├── cases.ts        testsFrom: connects a test to its YAML file
│   └── fixtures.ts     what a test starts with: open pages, signed-in API
├── src/
│   ├── pages/          one class per screen
│   ├── locators/       data-testid values, one JSON file per page
│   ├── data/           accounts, products, random checkout details
│   ├── api/            client for the shop's API
│   └── utils/          price helpers
│
├── agent.ts            the command you run
├── config.ts           models and limits
├── agents/             planner · executor · debugger · verifier
│   └── orchestrator/   runs them in order: write_flow · debug_flow
├── skills/             the instructions the agents follow
├── tools/              checks, test runner, Claude Code connection
├── shop/               starts the shop next to the tests
├── sandbox/            the closed Docker container that the tests run in
├── framework_tests/    tests of the agents
├── .shop/              the downloaded shop (not in git)
├── runs/               a folder for every agent run (not in git)
│
├── .github/workflows/  Claude's pull request review
└── docs/               the plan for testing the agents themselves
```

---

## Read more

| Document | For |
|:---|:---|
| [agents/README.md](agents/README.md) | How the agents work and how to change them |
| [CLAUDE.md](CLAUDE.md) | Project rules, also read by Claude Code |
| [docs/agents-test-plan.md](docs/agents-test-plan.md) | How the agents themselves are tested, and what is left to do |
