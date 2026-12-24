# SauceDemo suite: Python → TypeScript port

> [!IMPORTANT]
> **The port is done.** All 91 tests run in TypeScript, and the agent framework was rebuilt with
> them. The Python version is in [`legacy/`](../../legacy).
> How to run the agents: [agents/README.md](../../agents/README.md) · Original plan: [PLAN.md](PLAN.md)

---

## At a glance

| | Before (Python) | Now (TypeScript) |
|---|---|---|
| Language | Python 3 | TypeScript |
| Runner | pytest | `@playwright/test` |
| Tests | **91** | **91** (same ids) |
| Reporting | allure-pytest | allure-playwright |
| Status | 📦 In `legacy/` | ✅ Working |

---

## 1. What the suite covers

```mermaid
pie showData title Tests per tier (91 total)
    "unit: pure logic (50)" : 50
    "e2e: browser journeys (35)" : 35
    "api: Backtrace telemetry (6)" : 6
```

| Tier | Tests | Files | What it checks |
|:---|---:|---:|:---|
| 🟦 **unit** | **50** | 3 | Price and tax math, payload factories, locator resolution. No browser. |
| 🟩 **e2e** | **35** | 5 | Login, inventory sorting, cart, checkout, validation errors |
| 🟨 **api** | **6** | 1 | Real HTTPS calls to `events.backtrace.io` |

---

## 2. Architecture: what moved and what stayed

```mermaid
flowchart LR
    subgraph PY["🐍 Python (legacy/)"]
        direction TB
        P1["src/pages/*.py<br/>page objects"]
        P2["src/locators/*.json<br/>data-test values"]
        P3["tests/*.py<br/>pytest classes"]
        P4["conftest.py<br/>fixtures"]
    end

    subgraph TS["🟦 TypeScript"]
        direction TB
        T1["src/pages/*.ts<br/>page classes"]
        T2["src/locators/*.json<br/>✅ copied unchanged"]
        T3["tests/test_*.ts<br/>test.describe"]
        T4["tests/fixtures.ts<br/>test.extend"]
    end

    P1 -- "port" --> T1
    P2 == "same files" ==> T2
    P3 -- "port" --> T3
    P4 -- "port" --> T4

    classDef keep fill:#d1fae5,stroke:#059669,stroke-width:3px,color:#064e3b;
    classDef move fill:#dbeafe,stroke:#2563eb,color:#1e3a8a;
    class T2 keep
    class T1,T3,T4 move
```

> [!TIP]
> **The locator JSON files moved across unchanged**, and the test files kept their names.

---

## 3. The pieces, one by one

| Python | TypeScript |
|:---|:---|
| `BasePage` + `locator()` | Same logic, `fs.readFileSync` |
| `@pytest.mark.unit/api/e2e` | `tag: '@unit'` + `--grep` |
| `@pytest.mark.parametrize`, `pytest.param` | `parametrize(...)`, `param(...)` in `tests/fixtures.ts` |
| Stacked `parametrize` | `product(a, b)` |
| Class docstring / method docstring | `/** */` comment / `doc('...')` |
| `conftest.py` fixtures | `test.extend(...)` |
| `allure.step("1. …")` | `test.step("1. …")` |
| Faker | `@faker-js/faker` |
| `agent.py`, `agents/`, `tools/`, `skills/` | `agent.ts` and the same folders |

---

## 4. Decisions

| Question | Decision |
|:---|:---|
| Which tiers to port? | All of them |
| The local agents? | Rebuilt in TypeScript, using your Claude subscription by default, with Ollama as an option |
| The Python version? | Moved to `legacy/` |
| Checkout data | Random, from Faker |

---

## 5. Definition of done

- [x] Every Python test id has a TypeScript twin (`npm run parity`)
- [x] All 91 pass against the live site
- [x] Allure results carry each test's description and numbered steps
- [x] `CLAUDE.md` describes the TypeScript stack
- [x] Python version moved to `legacy/`
- [ ] Allure report reviewed by the maintainer

---

## 6. Commands

```bash
npm test                  # all tests
npm run test:unit         # 50 tests, no browser
npm run test:e2e          # 35 tests
npm run test:api          # 6 tests, needs internet
npm run agent -- "goal"   # let the agents write a test
```

The Python version still runs:

```bash
cd legacy && ../venv/bin/pytest
```
