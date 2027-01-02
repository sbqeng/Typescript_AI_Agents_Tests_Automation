# How the agents work

Four AI agents plan, write, debug and verify tests. A fifth part, the **orchestrator**, is ordinary
code that runs them in order and makes every decision.

> [!IMPORTANT]
> **Agents only answer. Code acts.**
> No agent can save a file or run a command. The orchestrator checks each answer, saves the test,
> runs Playwright and decides what happens next, so an agent can't skip a step or claim that a
> failing test passed. It also checks every claim that would end a run, before acting on it.
> Its role and rules are written at the top of [decide.ts](orchestrator/decide.ts).

> [!TIP]
> **Using the agents day to day?** Start with [the orchestrator guide](orchestrator/README.md):
> step-by-step flow, how it decides, what each run costs, how to extend it, and its known gaps.

**On this page**

1. [Run it](#1-run-it)
2. [The architecture](#2-the-architecture)
3. [The five parts](#3-the-five-parts)
4. [How Claude is called](#4-how-claude-is-called)
5. [The checks](#5-the-checks), and [how claims are checked](#how-the-orchestrator-checks-a-claim)
6. [**Debug an existing test**](#6-debug-an-existing-test)
7. [Results and the run folder](#7-results-and-the-run-folder)
8. [Limits, time and usage](#8-limits-time-and-usage)
9. [**How to change things**](#9-how-to-change-things)
10. [Problems and fixes](#10-problems-and-fixes)

---

## 1. Run it

Install [Claude Code](https://claude.com/claude-code) and sign in once by running `claude`. Then,
from the project root:

```bash
npm run agent -- "create a positive test with login and logout flow"
```

There are two commands:

| Command | Job | Steps |
|:---|:---|:---|
| `npm run agent -- "goal"` | Write a new test | [The architecture](#2-the-architecture) |
| `npm run debug -- "test name"` | Find out why an existing test fails, and propose a fix | [Debug an existing test](#6-debug-an-existing-test) |

A real `npm run agent` run looks like this:

```text
   0s  [planner]       writing the test plan (attempt 1/2)
  13s  [planner]       tests/e2e/test_login.ts: 1 test(s), 1 case(s)
  13s  [executor]      writing tests/e2e/test_login.ts (attempt 1/3)
  29s  [checks]        conventions, plan and types OK
  29s  [playwright]    running tests/e2e/test_login.ts
  65s  [playwright]    11 passed, 0 failed
  65s  [orchestrator]  passed: tests/e2e/test_login.ts passes and is ready for your review
```

---

## 2. The architecture

This is how a new test is written. Debugging an existing test has
[its own steps](#6-debug-an-existing-test), with the same agents.

```mermaid
flowchart TD
    G([🎯 Your goal]) --> P["🧠 Planner<br/>makes a test plan"]
    P --> PC{"🔍 Check<br/>the plan"}
    PC -->|"invalid, or 'missing' but exists (2 tries)"| P
    PC -->|page object lacks something| B([⛔ blocked])
    PC -->|no test may do this| N([🚫 not_allowed])
    PC -->|OK| E["✍️ Executor<br/>writes the steps<br/>and the YAML values"]
    E --> C{"🔍 Checks<br/>rules · plan · types"}
    C -->|"problems (3 tries)"| E
    C -->|OK| R{"▶️ Run with<br/>Playwright"}
    R -->|pass| OK(["✅ passed<br/>the test stays in tests/"])
    R -->|fail| D["🔧 Debugger<br/>finds the cause"]
    D -->|"the test is wrong (3 rounds)"| C2{"🔍 Checks<br/>+ not weakened"}
    C2 -->|"OK, same expected values"| R
    C2 -->|"OK, expected values changed"| V2["⚖️ Verifier<br/>do they follow the rule?"]
    V2 -->|confirmed| R
    V2 -->|not confirmed| D
    C2 -->|problems| D
    D -->|the app or the network is wrong| CV{"🔍 Check<br/>the verdict"}
    CV -->|contradicted| D
    CV -->|"network: shown in the errors"| S([📣 stop and report])
    CV -->|site bug| V1["⚖️ Verifier<br/>is the site really wrong?"]
    V1 -->|confirmed| S
    V1 -->|not confirmed| D

    classDef agent fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef code fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:3px,color:#064e3b
    classDef stop fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    class P,E,D,V1,V2 agent
    class PC,C,C2,CV,R code
    class OK good
    class B,N,S stop
```

🟪 **Purple** = Claude answers.  🟨 **Yellow** = plain code decides.

**Which file does what**

```mermaid
flowchart LR
    CLI["agent.ts<br/>the commands"] --> O["agents/orchestrator/write_flow.ts<br/>agents/orchestrator/debug_flow.ts<br/>agents/orchestrator/decide.ts<br/>order · retries · decisions"]
    CFG["config.ts<br/>models · limits"] --> CLI
    O --> P["agents/planner.ts"]
    O --> E["agents/executor.ts"]
    O --> D["agents/debugger.ts"]
    O --> V["agents/verifier.ts"]
    SK["skills/*/SKILL.md<br/>instructions"] --> P & E & D & V
    P & E & D & V --> M["tools/claude_code_model.ts<br/>runs claude -p"]
    O --> CH["tools/checks.ts<br/>tools/claims.ts"]
    O --> TR["tools/test_runner.ts<br/>runs Playwright"]
    O --> L["tools/run_log.ts<br/>writes runs/"]

    classDef agent fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef code fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef input fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    class P,E,D,V agent
    class O,CLI,CH,TR,L,M code
    class SK,CFG input
```

---

## 3. The five parts

The four agents are in `agents/`. The orchestrator has its own subfolder, `agents/orchestrator/`,
with one file per command and one for its role and its decisions on claims:

| Command | File | Order |
|:---|:---|:---|
| `npm run agent` | [write_flow.ts](orchestrator/write_flow.ts) | planner → executor → run → debugger, only if it fails → verifier, only for a claim |
| `npm run debug` | [debug_flow.ts](orchestrator/debug_flow.ts) | run → debugger → (verifier, or planner → executor → run again) |
| Both | [decide.ts](orchestrator/decide.ts) | The orchestrator's role and rules, and how it checks a claim |

> [!NOTE]
> **`debugger.ts` is not `debug_flow.ts`.** The debugger is an agent: it reads an error and answers
> with a cause and a fix. The debug flow is code: it runs the test, calls the agents and decides.

| | 🧠 Planner | ✍️ Executor | 🔧 Debugger | ⚖️ Verifier | ⚙️ Orchestrator |
|:---|:---|:---|:---|:---|:---|
| **File** | [planner.ts](planner.ts) | [executor.ts](executor.ts) | [debugger.ts](debugger.ts) | [verifier.ts](verifier.ts) | [write_flow.ts](orchestrator/write_flow.ts), [debug_flow.ts](orchestrator/debug_flow.ts), [decide.ts](orchestrator/decide.ts) |
| **Uses Claude** | Yes | Yes | Yes | Yes | **No, it is code** |
| **Gets** | Your goal, a list of existing tests | The plan, the current files, an example test | The plan, the test, Playwright's errors | Another agent's claim, the test, its errors, a diff | Everything |
| **Gives back** | A plan as structured data | The test file and its YAML file | A cause, and the fixed files if the test is wrong | Confirmed or not, and why | The final result |
| **Skills** | test-design-standard, page-objects | test-design-standard, page-objects | triage-failure, test-design-standard, page-objects | triage-failure, test-design-standard, page-objects | – |
| **Can read files** | `src/`, `tests/` | No, it gets what it needs | `src/`, `tests/` | `src/`, `tests/` | All |
| **Can write files** | No | No | No | No | **Yes, only the two test files and `runs/`** |

**What each answer looks like**

- **Plan:** level, file, tests, cases and steps. It also lists anything missing from
  the page objects. The exact shape is `TestPlanSchema` in [planner.ts](planner.ts).
- **Test:** a complete `ts` code block for the steps and a `yaml` one for the values. A file that stays as it is
  is left out, so a new case for an existing test is only YAML.
- **Verdict:** `confirmed` and a one-sentence `reason`. The exact shape is `VerdictSchema` in
  [verifier.ts](verifier.ts).
- **Diagnosis:** one of three categories, each with its own next step:

| Category | Meaning | What the orchestrator does |
|:---|:---|:---|
| `TEST_DEFECT` | The test is wrong | Checks the fix, has the verifier confirm any changed expected value, and runs it again |
| `APP_BUG` | The site is wrong | Checks the errors and asks the verifier. Stops and reports if confirmed, otherwise back to the debugger |
| `ENVIRONMENT` | Network or browser problem | Stops and reports if an error shows it, otherwise back to the debugger |

---

## 4. How Claude is called

Each agent call starts one `claude -p` process: Claude Code answering a single question, with no
chat window. It uses your Claude Code login, which is why no API key is needed.

```mermaid
sequenceDiagram
    autonumber
    participant O as Orchestrator
    participant A as Agent (planner.ts)
    participant M as claude_code_model.ts
    participant C as claude -p
    participant S as Claude (cloud)

    O->>A: goal
    A->>A: add the skills and the list of tests
    A->>M: instructions + prompt + answer format
    M->>C: start the process, prompt on stdin
    C->>S: ask, using your subscription
    S-->>C: may ask to read files in src/ or tests/
    C-->>S: file contents
    S-->>C: answer
    C-->>M: JSON: answer + tokens used
    M-->>A: answer
    A-->>O: typed test plan
    O->>O: check the plan, then call the next agent
```

**What an agent is told**

```mermaid
flowchart LR
    R["Role<br/><i>'You are the Planner…'</i>"] --> I
    S["Skills<br/>skills/*/SKILL.md"] --> I
    X["Live index of src/<br/>every page object and fixture"] --> S
    I["Instructions<br/>(system prompt)"] --> C(["claude -p"])
    G["Goal, plan or errors"] --> U["Prompt"] --> C
    F["Problems with the<br/>previous attempt"] -.->|on a retry| U

    classDef hot fill:#d1fae5,stroke:#059669,stroke-width:3px,color:#064e3b
    class X hot
```

> [!TIP]
> **The index is built from the real code on every run.** Add a method to a page object and the
> agents know about it next time. You don't need to update a prompt.

**The options it uses**, set in [claude_code_model.ts](../tools/claude_code_model.ts):

| Option | Why |
|:---|:---|
| `--model sonnet` | The model, from `config.ts` |
| `--system-prompt` | The agent's role and skills |
| `--json-schema` | Makes the planner answer in the exact plan format |
| `--tools "Read,Grep,Glob"` | Read-only tools for the planner and debugger. The executor gets none |
| `--max-turns` | Limits how often an agent can go back to read more files (`agentSteps`) |
| `--restricted`, `--add-dir` | Files outside `src/` and `tests/` can't be read |
| `--safe-mode`, `--strict-mcp-config` | Ignores your own Claude Code settings, hooks, plugins and `CLAUDE.md` |
| `--no-session-persistence` | Agent calls don't appear in your chat history |

> [!NOTE]
> **It can't use an API key by accident.** `ANTHROPIC_API_KEY` is removed before `claude` starts,
> even if it is in your `.env`. Your prompts, page objects and tests are sent to Anthropic.

---

## 5. The checks

Every generated test, both files, is checked **before** it is saved or run. The exact problems go back to the
agent for the next attempt.

| Check | Catches | In [checks.ts](../tools/checks.ts) |
|:---|:---|:---|
| **Rules** | Selectors, waits, loops, `if/else`, values in the code, a missing `# Rule:`, names or fields that differ between the two files | `checkConventions` |
| **Safety** | Code that could run commands, open other sites, send requests or touch files, also under another name | `checkSafety`, part of `checkConventions` |
| **Plan** | A planned test or case that is missing | `checkMatchesPlan` |
| **Types** | Invented methods, wrong arguments | `checkTypes` |
| **Not weakened** | Removed tests, cases or assertions, changed rules, and exact checks made loose | `checkNotWeakened` |
| **Only this test** | Changes to other tests or their values, when debugging | `checkOnlyChanges` |

"Not weakened" runs when a file already existed, and on every fix from the debugger.

### How the orchestrator checks a claim

Some answers are claims that would end a run or change what a test expects. The orchestrator
doesn't act on them until they are checked. Code checks come first, because they cost nothing. The
verifier agent is asked only when it takes judgement. A claim that isn't confirmed goes back to
the agent that made it, with the reason, and uses up one of its attempts.

| Claim | By | Checked by | Refused when |
|:---|:---|:---|:---|
| "The page objects lack X" | Planner | Code ([source_index.ts](../tools/source_index.ts)) | X already exists in `src/` |
| "No test may do this" | Planner | Code ([claims.ts](../tools/claims.ts)) | The goal names no other site, command or file |
| "The network or browser failed" | Debugger | Code ([claims.ts](../tools/claims.ts)) | No error shows a network or browser problem |
| "The site is wrong" | Debugger | Code, then the verifier | Every error comes from the test code, or the verifier doesn't confirm it |
| "The cause is in `src/`" | Debugger | The verifier | The verifier finds nothing wrong in `src/` |
| A fix changes expected values | Debugger | The verifier in `npm run agent`; the planner reviews every fix in `npm run debug` | The new values match what the site did, not the test's rule |

Each verifier answer is saved as `verifier-N.json` in the run folder.

> [!WARNING]
> **What the checks can't catch:** a test that passes but checks the wrong thing. The debugger may
> also change an expected value to match what the site does. Review every test before you keep it.
> The safety check blocks the known ways to run commands or reach other sites. It is a filter, not a
> security sandbox: a new trick could still get past it.

---

## 6. Debug an existing test

`npm run agent` **writes** tests. To find out why an existing test fails, or whether it is flaky, use
`npm run debug`:

```bash
npm run debug -- "invalid login" --runs 5
```

| Option | Meaning |
|:---|:---|
| `"invalid login"` | The test to debug, by its name. `"invalid login: empty password"` runs one case |
| `--runs 5` | How often to run it, before **and** after the fix. 5 is the default, 50 the most |
| `--fix` | Save a fix that passes every run. **Without it, the fix is only shown** |
| `--local` | Use the local model |

### The steps

```mermaid
flowchart TD
    T(["🎯 test name"]) --> R1{"▶️ 1. Run it N times<br/>unchanged"}
    R1 -->|all pass| H(["✅ healthy<br/>no Claude calls"])
    R1 -->|some or all fail| D["🔧 2. Debugger<br/>cause + proposed fix"]
    D -->|"the site, the network or src/ is wrong"| V{"⚖️ Checks + verifier<br/>is it really?"}
    V -->|confirmed| S([📣 stop and report])
    V -->|not confirmed| D
    D -->|the test is wrong| P["🧠 3. Planner<br/>does the fix respect the rule?"]
    P -->|rejected| D
    P -->|"approved as it is"| C
    P -->|"approved, with other steps"| E["✍️ 4. Executor<br/>writes the change"]
    E --> C{"🔍 5. Checks<br/>only this test changed?"}
    C -->|"problems (2 tries)"| E
    C -->|OK| R2{"▶️ 6. Run the fix<br/>N times"}
    R2 -->|any run fails| D
    R2 -->|all pass| F{"--fix ?"}
    F -->|no| SHOW(["💡 proposed<br/>fix is shown"])
    F -->|yes| SAVE(["💾 fixed<br/>fix is saved"])

    classDef agent fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef code fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:3px,color:#064e3b
    classDef stop fill:#fee2e2,stroke:#dc2626,color:#7f1d1d
    class D,P,E agent
    class R1,C,R2,F,V code
    class H,SHOW,SAVE good
    class S stop
```

| Step | Who | What happens |
|---:|:---|:---|
| 1 | ⚙️ Orchestrator | Runs the test N times in a row and counts failures for each case |
| 2 | 🔧 Debugger | Gets the errors and the counts, e.g. "failed 2 of 5 runs (FLAKY)". Names the cause and proposes a fix |
| 2a | ⚖️ Verifier | Only when the debugger blames the site or `src/`: confirms it, or the debugger tries again. See [how a claim is checked](#how-the-orchestrator-checks-a-claim) |
| 3 | 🧠 Planner | A second opinion. Rejects a fix that hides the failure, or approves it: as it is, or with the exact changes to make |
| 4 | ✍️ Executor | Makes only those changes. **Skipped, which saves a call,** when the planner approved the debugger's file as it is and that file passes the checks |
| 5 | ⚙️ Orchestrator | Runs [the checks](#5-the-checks), and makes sure no other test in the file changed |
| 6 | ⚙️ Orchestrator | Runs the fixed test N times. Every run must pass |

After a rejected or failing fix, or a verdict that isn't confirmed, the debugger is told why and
tries again, for up to **3 rounds**.
The order and the decisions are code, in [debug_flow.ts](orchestrator/debug_flow.ts).

> [!IMPORTANT]
> **Your files aren't touched while this runs.** Fixes are tried in temporary
> `test_debug_….ts` and `debug_….yaml` files, which are then deleted. With `--fix`, your files are saved only at the end,
> and not at all if you edited it in the meantime.

### A real example

This run is from before the values moved to YAML, on an older test. It expected 1 cart badge after every item was removed:

```text
   0s  [playwright]    running test_removing_items_from_inventory_clears_badge 5 time(s) in a row
 127s  [playwright]    0 passed, 10 failed
 152s  [debugger]      TEST_DEFECT: Step 2 expects one cart badge (`toHaveCount(1)`), which contradicts the test's rule…
 165s  [planner]       approved: The rule and step 2's title both require no cart badge…
 187s  [checks]        rules, types and "only this test changed" OK
 245s  [playwright]    10 passed, 0 failed

Status:  proposed

-       await expect(page.cartBadge).toHaveCount(1);
+       await expect(page.cartBadge).toHaveCount(0);

⚠ Expected values or other data changed. Confirm that the new ones are right, not just what the site does:
  …toHaveCount(1)  →  …toHaveCount(0)
```

It has 2 cases, so 5 runs are 10 results. It used 3 Claude calls. Most of the time went on running
the test.

### The results

| Status | Meaning | What to do |
|:---|:---|:---|
| ✅ `healthy` | Every run passed | Nothing. For a rare failure, try more `--runs` |
| 💡 `proposed` | A fix passed every run and is shown | Review it, then use the `cp` commands it prints |
| 💾 `fixed` | The same, and saved (`--fix`) | Review the change |
| 🔎 `diagnosed` | The cause is outside the test and its YAML file, e.g. in `src/pages/`, and the verifier confirmed it | Fix it there. Agents can't change `src/` |
| ❌ `not_fixed` | No fix passed every run, and no other cause was confirmed, in 3 rounds | Read the run folder |
| 🐞 `app_bug` | The debugger and the verifier both think the site is wrong | Check it yourself |
| ✅ `already_covered` | An existing test covers the goal, confirmed by the verifier. Nothing was written. Exit code 0 | Read the test it names |
| ❓ `needs_input` | The goal leaves open which result is right. The question is shown. Nothing was written. Exit code 0 | Answer the question, then run again |
| 🛠 `diagnosed` | The cause is in `src/`, confirmed by the verifier. The change is shown, not made | Make the change in `src/` |
| 🤔 `undecided` | The same cause was not confirmed twice. Nothing was changed | Read both opinions in the message |
| 🌐 `environment` | Network, browser or loading problem. The error is shown | Check the address in it first, then the network |

> [!WARNING]
> - **⚠ Expected values changed** means a person must decide. A new expected value can be a correct
>   fix, or can hide a real bug. `npm run agent` shows this warning too.
> - **Passing 5 times doesn't prove a flaky test is fixed.** Use more runs for rare failures.
> - The printed `cp` commands replace both whole files, so use them before you edit those files again.
>   Running again with `--fix` also works, but starts over and uses more Claude calls.

---

## 7. Results and the run folder

| Status | Meaning | What to do |
|:---|:---|:---|
| ✅ `passed` | The test passes and is in `tests/` | Review it |
| ⛔ `blocked` | A page object lacks something | Add it to `src/pages/`, run again |
| 🚫 `not_allowed` | No test may do this, e.g. open another site. The reason is shown | Change the goal |
| 📝 `invalid_plan` | No usable plan | Reword the goal |
| 📝 `rejected` | No version passed the checks | Read the problems in the run folder |
| ❌ `failed` | Still failing after 3 debug rounds | Read the run folder |
| 🐞 `app_bug` | The debugger and the verifier both think the site is wrong | Check it yourself |
| ✅ `already_covered` | An existing test covers the goal, confirmed by the verifier. Nothing was written. Exit code 0 | Read the test it names |
| ❓ `needs_input` | The goal leaves open which result is right. The question is shown. Nothing was written. Exit code 0 | Answer the question, then run again |
| 🛠 `diagnosed` | The cause is in `src/`, confirmed by the verifier. The change is shown, not made | Make the change in `src/` |
| 🤔 `undecided` | The same cause was not confirmed twice. Nothing was changed | Read both opinions in the message |
| 🌐 `environment` | Network or browser problem. The error is shown | Check the address in it first, then the network |

**Only a passing test stays in `tests/`.** When the file existed already, its old tests run first. Those that
fail already are named in the result and left as they are, without a Claude call. An old test that fails only after the change, and that the plan doesn't touch, runs again
up to 3 times without a Claude call. If it passes once, it fails only sometimes: the result names it and the new
tests are kept. Otherwise both files are put back as they were, also after a
crash or Ctrl+C.

Every run keeps its work in `runs/<time>-<goal>/`. A debug run also has `fix-plan-1.json` (the
planner's review), `proposal.ts`, `proposal.yaml` and `proposal.diff`:

| File | Content |
|:---|:---|
| `progress.log` | The lines you saw in the terminal |
| `plan-1.json` | The planner's plan |
| `executor-1.md` | The executor's answer |
| `executor-1-problems.txt` | Why that answer was rejected |
| `version-1.ts`, `version-1.yaml` | Each version that was run |
| `report-before.json` | Playwright's report for the file before the run, when it existed |
| `report-1.json` | Playwright's report for that version |
| `debugger-1.md` | The debugger's diagnosis |
| `verifier-1.json` | A claim the verifier checked, and its answer |
| `original.ts`, `original.yaml` | Your files before the run |
| `summary.json` | Final status, failures and tokens |

---

## 8. Limits, time and usage

| Command | When all goes well | Most possible |
|:---|---:|---:|
| `npm run agent` | 2 calls | 11 calls |
| `npm run debug`, healthy test | 0 calls | 0 calls |
| `npm run debug`, failing test | 2 calls | 12 calls |

```mermaid
%%{init: {"theme": "base", "themeVariables": {"pie1": "#93c5fd", "pie2": "#c4b5fd", "pie3": "#fcd34d", "pie4": "#86efac", "pieSectionTextColor": "#111827", "pieOpacity": "1"}}}%%
pie showData title Maximum Claude calls for npm run agent (11)
    "Planner" : 2
    "Executor" : 3
    "Debugger" : 3
    "Verifier" : 3
```

**Where the time goes** in a real run (the 5-case cart test, 95 seconds):

```mermaid
gantt
    dateFormat X
    axisFormat %M:%S
    section Claude
    Planner 24s            :a1, 0, 24s
    Executor + checks 28s  :a2, after a1, 28s
    section Your laptop
    Playwright 43s         :active, a3, after a2, 43s
```

| Real run | Claude calls | Total time | Tokens in | Tokens out |
|:---|---:|---:|---:|---:|
| Login and logout (1 case) | 2 | 65 s | 30,286 | 2,923 |
| Re-add a removed item (5 cases) | 2 | 95 s | 31,347 | 7,107 |
| Debug the cart badge test (2 cases × 5 runs, twice), before the executor could be skipped | 3 | 245 s | 61,934 | 7,415 |

Calls count toward your subscription's usage limits, which you share with your own Claude chats.
At the limit the run stops with an error. Try again after the limit resets.

---

## 9. How to change things

| I want to change… | Edit | Example |
|:---|:---|:---|
| [The model](#change-the-model) | `.env` or `config.ts` | Use Opus for the planner |
| [How many retries](#change-the-limits) | `config.ts` → `LIMITS` | 5 debug rounds |
| [How tests are written](#change-the-instructions) | `skills/*/SKILL.md` | A new naming rule |
| [One agent's role](#change-the-instructions) | `instructions` in `agents/<agent>.ts` | "Plan at most 3 cases" |
| [Which claims are checked](#how-the-orchestrator-checks-a-claim) | `agents/orchestrator/decide.ts`, `tools/claims.ts` | Verify every fix, not only changed values |
| [What is enforced](#add-an-enforced-rule) | `tools/checks.ts` | Reject a pattern |
| What agents can use | `src/pages/`, `src/data/` | Add a page-object method |
| [The agents themselves](#add-a-new-agent) | A new file + `agents/orchestrator/write_flow.ts` | A reviewer |

> [!IMPORTANT]
> After any change, run `npm run typecheck` and `npm run test:framework`. They use scripted
> answers instead of Claude, so they don't use your subscription.

### Change the model

A model is written as `<provider>:<model>`:

| Provider | Example | Cost | Needs |
|:---|:---|:---|:---|
| `claude-code` **(default)** | `claude-code:sonnet` | Your subscription | Claude Code, signed in |
| `anthropic` | `anthropic:claude-sonnet-5-6` | Billed per call | `ANTHROPIC_API_KEY` in `.env` |
| `ollama` | `ollama:qwen3.5-16k` | Free, on your computer | Ollama and enough memory |

Put your choice in a `.env` file in the project root:

```bash
AGENT_MODEL=claude-code:sonnet            # all agents
AGENT_PLANNER_MODEL=claude-code:opus      # only the planner
```

The first one that is set wins:

```mermaid
flowchart LR
    A["AGENT_PLANNER_MODEL<br/>AGENT_EXECUTOR_MODEL<br/>AGENT_DEBUGGER_MODEL<br/>AGENT_VERIFIER_MODEL"] --> B["--local"] --> C["AGENT_MODEL"] --> D["the default<br/>in config.ts"]
```

Larger models use more of your limits.

<details>
<summary><b>Using a local model with <code>--local</code></b></summary>

`--local` uses `qwen3.5-16k`: `qwen3.5:2b` with a larger context, because Ollama's default is too
small for these prompts. Create it once:

```bash
printf 'FROM qwen3.5:2b\nPARAMETER num_ctx 16384\n' > Modelfile
ollama create qwen3.5-16k -f Modelfile
npm run agent -- --local "your goal"
```

It is free and private, but this 2B model failed at the planning step when it was tried here.

</details>

### Change the limits

In [config.ts](../config.ts):

| Setting | Now | Meaning |
|:---|---:|:---|
| `planAttempts` | 2 | Tries for a valid plan |
| `writeAttempts` | 3 | Tries for a file that passes the checks |
| `debugAttempts` | 3 | Debug rounds, in both commands. A verdict that isn't confirmed uses one |
| `fixWriteAttempts` | 2 | `npm run debug`: tries to write one approved fix |
| `claudeCodeTimeoutMs` | 10 min | Longest single Claude call |
| `testRunTimeoutMs` | 10 min | Longest Playwright run |
| `agentSteps` | 8 | Turns per call for an agent that reads files, its answer included. Out of turns counts as an unreadable answer |
| `maxOutputTokens` | 16,000 | Answer length. Only for `anthropic` and `ollama` |

### Change the instructions

**For a rule about tests, edit a skill.** All agents that load it follow the new rule.

| Skill | Teaches |
|:---|:---|
| [test-design-standard](../skills/test-design-standard/SKILL.md) | The shape of a test |
| [page-objects](../skills/page-objects/SKILL.md) | How to use pages, fixtures and data. `{{library_index}}` is replaced by the live index |
| [triage-failure](../skills/triage-failure/SKILL.md) | How to classify a failure, and what a fix may change |

**For one agent's behaviour, edit its `instructions`.** For example, in [planner.ts](planner.ts):

```ts
instructions: [
  'You are the Planner agent in a test automation framework. …',
  'Plan at most 3 cases per test.',   // your new line
```

### Add an enforced rule

An instruction is a request. A check is a guarantee. For a rule that must always hold, do both:

1. Describe it in `skills/test-design-standard/SKILL.md`.
2. Add it to `checkConventions` in [checks.ts](../tools/checks.ts):

   ```ts
   if (ts.isIfStatement(node) || ts.isSwitchStatement(node)) {
     problems.push(`${at(node)}: no if/switch in a test; …`);
   }
   ```

3. Add a case to `framework_tests/checks.test.ts` that breaks the rule.

Write the message as an instruction, because the agent reads it to fix its next attempt.

### Add a new agent

Example: a **reviewer** that lists what a passing test doesn't check.

**1. Register it** in [config.ts](../config.ts). It gets a default model and its own
`AGENT_REVIEWER_MODEL` setting:

```ts
export type Role = 'planner' | 'executor' | 'debugger' | 'verifier' | 'reviewer';
export const ROLES: Role[] = ['planner', 'executor', 'debugger', 'verifier', 'reviewer'];
```

**2. Create `agents/reviewer.ts`:**

```ts
import { generateText, type LanguageModel } from 'ai';
import { LIMITS } from '../config';
import { preloadSkills } from '../tools/skills';
import type { TestFiles } from '../tools/test_files';

export interface ReviewerInput {
  root: string;
  model: LanguageModel;
  goal: string;
  files: TestFiles;
}

/** Reviewer: lists what a passing test does not check. */
export async function runReviewer({ root, model, goal, files }: ReviewerInput) {
  const { text, usage } = await generateText({
    model,
    maxOutputTokens: LIMITS.maxOutputTokens,
    instructions: [
      'You are the Reviewer agent. List what this test does not check, as short bullet points.',
      preloadSkills(root, 'test-design-standard'),
    ].join('\n\n'),
    prompt: `Goal: ${goal}\n\nThe test:\n${files.code}\n\nIts values:\n${files.params}`,
  });
  return { review: text, usage };
}
```

**3. Call it** in [write_flow.ts](orchestrator/write_flow.ts), right after `keep = true;`, and import it at
the top:

```ts
log.step('reviewer', 'reviewing the passing test');
const { review, usage } = await runReviewer({ root, model: models.reviewer, goal, files });
count(usage);
log.save('review.md', review);
```

**4. Give it a scripted answer** in `framework_tests/orchestrator.test.ts` and
`framework_tests/debug_flow.test.ts`, next to the others:

```ts
reviewer: scripted('Looks complete.'),
```

It adds one Claude call to every passing run.

---

## 10. Problems and fixes

| Message | Fix |
|:---|:---|
| `Claude Code is not installed` | Install it, then check that `claude --version` works in the same terminal |
| `Claude Code: …` | The rest is Claude Code's own message, e.g. not signed in or limit reached. Run `claude` to sign in |
| `Claude Code was stopped … minutes per call` | Try again, or raise `claudeCodeTimeoutMs` |
| `needs ANTHROPIC_API_KEY` | A setting selects `anthropic:`. Remove it to use your subscription |
| `Unknown model` | Write it as `<provider>:<model>`, e.g. `claude-code:sonnet` |
| Status `blocked` | Add the method it names to `src/pages/`, then run again |
| `This command writes tests…` | You asked `npm run agent` to debug a test. Use the `npm run debug` command it prints |
| `There is no test called …` | Check the name with `SANDBOX=off npx playwright test --list`, which runs no test |
| The test is too big | Say what you want: `"add one positive test that…"` |
