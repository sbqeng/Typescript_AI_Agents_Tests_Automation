# Plan: tests for the agents themselves

**Goal:** prove, without using Claude, that every agent is called the right way, that the orchestrator
decides correctly, and that nothing an agent writes can harm your computer.

```mermaid
flowchart LR
    subgraph DONE ["✅ Done"]
        A["Attack tests on<br/>generated code"] --> B["Closed two holes:<br/>G22, G23"] --> C["🔒 Sandbox<br/>in Docker"]
    end
    subgraph NEXT ["○ To do"]
        D["1 · Tests for each<br/>agent and tool"] --> E["2 · Decisions as tables,<br/>counted calls"] --> F["3 · Command line,<br/>more attacks"] --> G["4 · Coverage and<br/>mutation testing"]
    end
    C --> D

    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    class A,B,C good
    class D,E,F,G test
```

Run what exists today, with no Claude calls:

```bash
npm run test:framework   # the agents' own tests, seconds
npm run test:sandbox     # harmless attacks on the sandbox, needs Docker
```

---

## What we protect against

```mermaid
flowchart LR
    X["⚠️ Text from outside<br/>reaches an agent"] --> Y["🤖 It writes<br/>harmful code"] --> C1{"🛡️ Checks"}
    C1 -->|"known trick"| R(["Refused"])
    C1 -->|"new trick"| S{"🔒 Sandbox"} --> R2(["Can't see your files,<br/>reaches only the shop"])

    classDef bad fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    classDef code fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    class X,Y bad
    class C1,S code
    class R,R2 good
```

| Danger | Protected by | State |
|:---|:---|:---|
| Generated code runs commands (**G22**) or reaches another site (**G23**) | [Attack tests](../framework_tests/security/generated_code.test.ts) on the checks | ✅ |
| A trick that the checks don't know | [The sandbox](../sandbox/README.md) | ✅ off by default |
| A rule stops working after a change | One test for each forbidden name | ✅ |
| An agent reads files outside `src/` and `tests/` | Tests of `readablePath`; a link inside `src/` is still to test | ◐ |
| The orchestrator decides wrong | Flow tests with scripted answers; tables are step 2 | ◐ |
| Costs grow unnoticed | Counted Claude calls for each kind of run | ○ step 2 |
| A test that checks nothing | Mutation testing | ○ step 4 |

---

## What is left

Each step is one pull request, and none changes how the agents behave.

| Step | What | Done when |
|:---|:---|:---|
| **1** | Shared helpers for the scripted agents and the project copy, which are written twice today. Then one test file for each agent (what it is told, which tools it gets, what a bad answer does) and each tool | Every exported function in `agents/` and `tools/` has its own test |
| **2** | One table row for each decision of the orchestrator. The exact Claude calls for each run in [the orchestrator guide](../agents/orchestrator/README.md#6-calls-and-cost), with the most possible: 11 and 12 | Every row of its call tables has a test |
| **3** | `agent.ts` takes its options as input, so its output and exit codes can be tested. Attacks: a link in `src/` that points outside, and an error text that gives orders to an agent | Every line it prints is checked, and every attack is refused |
| **4** | `@vitest/coverage-v8` with 100% of branches in the five safety files, then StrykerJS on the same files | At least 90% of the deliberate mistakes are caught in each |

The five safety files are `tools/checks.ts`, `tools/claims.ts`, `tools/filesystem.ts`,
`tools/claude_code_model.ts` and `agents/orchestrator/decide.ts`.

**Rules for every step:** exact versions, `npm audit` after an install, scripted answers instead of Claude,
and `npm run typecheck` and `npm run test:framework` before each commit.
