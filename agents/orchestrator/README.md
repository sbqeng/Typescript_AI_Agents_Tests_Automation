# The orchestrator: a practical guide

How to use the agents day to day, how the orchestrator decides, what each run costs, how to
extend it, and what it can't do yet.

For each agent's prompt, skills and answer format, see [the agents README](../README.md).

**On this page**

1. [The whole picture](#1-the-whole-picture)
2. [Cheat sheet](#2-cheat-sheet)
3. [Write a test, step by step](#3-write-a-test-step-by-step)
4. [Debug a test, step by step](#4-debug-a-test-step-by-step)
5. [How the orchestrator decides](#5-how-the-orchestrator-decides)
6. [Calls and cost](#6-calls-and-cost)
7. [Steer it without editing the flows](#7-steer-it-without-editing-the-flows)
8. [Add or change an agent, step by step](#8-add-or-change-an-agent-step-by-step)
9. [**Gaps**](#9-gaps)
10. [Words used here](#10-words-used-here)

---

## 1. The whole picture

```mermaid
mindmap
  root((Orchestrator))
    Commands
      npm run agent: write a test
      npm run debug: fix a test
    Agents answer
      Planner: the plan
      Executor: steps and YAML values
      Debugger: the cause and a fix
      Verifier: is a claim true
    Code acts
      Saves files
      Runs Playwright
      Checks every file
      Checks every claim
      Stops at the limits
    You steer
      The goal
      Models in .env
      Limits in config.ts
      Skills
      Page objects
    You review
      The status
      Warnings
      The run folder
```

**The rule behind everything: agents only answer, code acts.** No agent can save a file, run a
command or report a result. The orchestrator is plain TypeScript, so it decides the same way every
time, and every decision is tested in `framework_tests/` without using Claude.

```mermaid
flowchart LR
    YOU(["🧑 You<br/>goal or test name"]) --> O["⚙️ Orchestrator<br/>code"]
    O -->|asks| A["🤖 An agent<br/>answers only"]
    A -->|answer| O
    O -->|checks the answer| CH{"🔍 Code checks<br/>⚖️ Verifier"}
    CH -->|refused, with the reason| A
    CH -->|accepted| ACT["💾 Saves · ▶️ runs · ⏭️ next step"]
    ACT --> O
    O --> R(["📋 Status + run folder"])

    classDef agent fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef code fill:#fef3c7,stroke:#d97706,color:#78350f
    class A agent
    class O,CH,ACT code
```

**Where the code is**

| File | What it holds |
|:---|:---|
| [decide.ts](decide.ts) | The orchestrator's role and rules, and how it checks a claim |
| [write_flow.ts](write_flow.ts) | `npm run agent`: order, retries, decisions |
| [debug_flow.ts](debug_flow.ts) | `npm run debug`: order, retries, decisions |
| [../../config.ts](../../config.ts) | Models and limits |
| [../../tools/checks.ts](../../tools/checks.ts) | Checks of every test, its steps and its values |
| [../../tools/claims.ts](../../tools/claims.ts) | Code checks of what the debugger claims |
| [../../agent.ts](../../agent.ts) | The command line: reads options, prints the result |

---

## 2. Cheat sheet

```bash
# Write a new test
npm run agent -- "add one negative test: checkout without a postal code shows 'Error: Postal Code is required'"

# Is this test broken or flaky? Show a fix, but don't save it
npm run debug -- "invalid login" --runs 5

# The same, and save a fix that passes every run
npm run debug -- "invalid login" --runs 5 --fix

# One case only
npm run debug -- "invalid login: empty password"

# The latest run folder
ls -t runs/ | head -1

# After changing agents/, tools/ or skills/
npm run typecheck && npm run test:framework
```

**What makes a good goal**

| ✅ Good | ❌ Vague |
|:---|:---|
| "add one negative test: login with a locked-out user shows 'Epic sadface: Sorry, this user has been locked out.'" | "test login" |
| "add positive cases for sorting by price, low to high and high to low" | "test sorting" |
| Names the screen, the behaviour, the kind of case, and the exact expected text | Leaves the planner to guess, which makes larger plans and uses more calls |

---

## 3. Write a test, step by step

```mermaid
flowchart TD
    S1["1️⃣ Write a specific goal"] --> S2["2️⃣ npm run agent -- '…'"]
    S2 --> S3["3️⃣ Watch the progress lines"]
    S3 --> S4{"4️⃣ Status?"}
    S4 -->|passed| S5["5️⃣ Review the test<br/>and any ⚠ warning"]
    S4 -->|blocked| B["Add the method to src/pages/<br/>then go to 2️⃣"]
    S4 -->|app_bug| AB["Check the site yourself<br/>read the verifier's reason"]
    S4 -->|"rejected · failed · invalid_plan"| RF["6️⃣ Read the run folder<br/>reword the goal, go to 1️⃣"]
    S4 -->|environment| EN["Fix the network or browser<br/>then go to 2️⃣"]
    S5 --> S7["7️⃣ Commit the test"]

    classDef you fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef good fill:#d1fae5,stroke:#059669,color:#064e3b
    class S1,S5,B,AB,RF,EN you
    class S7 good
```

**1. Write the goal.** See [what makes a good goal](#2-cheat-sheet).

**2. Run it.**

```bash
npm run agent -- "your goal"
```

**3. Watch the progress lines.** The label in brackets says who is acting:

```text
   0s  [orchestrator]  planner=claude-code:sonnet  executor=…  debugger=…  verifier=…
   0s  [planner]       writing the test plan (attempt 1/2)
  13s  [planner]       tests/e2e/test_login.ts: 1 test(s), 1 case(s)
  13s  [executor]      writing tests/e2e/test_login.ts (attempt 1/3)
  29s  [checks]        conventions, plan and types OK
  29s  [playwright]    running tests/e2e/test_login.ts
  65s  [playwright]    11 passed, 0 failed
  65s  [orchestrator]  passed: tests/e2e/test_login.ts passes and is ready for your review
```

| Label | Who | Uses Claude |
|:---|:---|:---|
| `[planner]`, `[executor]`, `[debugger]`, `[verifier]` | An agent answering | Yes, one call per line that starts work |
| `[checks]`, `[playwright]`, `[orchestrator]` | Code | No |

Ctrl+C stops the run at any moment, and both files are put back as they were.

**4. Read the status.**

| Status | Meaning | What to do |
|:---|:---|:---|
| ✅ `passed` | The test passes and is in `tests/` | Review it (step 5) |
| ⛔ `blocked` | A page object lacks something, and it really doesn't exist | Add it to `src/pages/`, run again |
| 🚫 `not_allowed` | No test may do this, e.g. open another site. The reason is shown | Change the goal |
| 🐞 `app_bug` | The debugger blamed the site, and the verifier confirmed it | Check the site yourself |
| 🌐 `environment` | A network or browser problem. The error is shown | Check the address in it first, then the network |
| ✅ `already_covered` | An existing test covers the goal, confirmed by the verifier. Nothing was written. Exit code 0 | Read the test it names |
| ❓ `needs_input` | The goal leaves open which result is right. The question is shown, and the run wrote nothing. Exit code 0 | Answer the question, then run again |
| 🛠 `diagnosed` | The cause is in `src/`, confirmed by the verifier. The change is shown, not made | Make the change in `src/` |
| 🤔 `undecided` | The same cause was not confirmed twice. Nothing was changed | Read both opinions in the message |
| 🐞 `app_bug` also | A failing test that the verifier confirms as a site bug stays in `tests/` if it fails again on a rerun; otherwise it is removed | Read the message for which one happened |
| 📝 `invalid_plan` | No usable plan in 2 attempts | Reword the goal |
| 📝 `rejected` | No file passed the checks in 3 attempts | Read `executor-N-problems.txt` |
| ❌ `failed` | Still failing after 3 debug rounds | Read `debugger-N.md` and `verifier-N.json` |

**5. Review the test.** The checks prove the test follows the rules and passes. They don't prove
it checks the right thing. Read its `# Rule:` line and its assertions. If you see this, decide
yourself whether the new value is right:

```text
⚠ Expected values or other data changed. Confirm that the new ones are right, not just what the site does:
```

**6. Read the run folder** when something went wrong. See [the run folder](#the-run-folder) below.

**7. Commit the test.**

### The run folder

Every run leaves `runs/<time>-<goal>-<id>/`. It's the full record of what each agent said and
what the orchestrator did with it.

```mermaid
flowchart LR
    P["plan-1.json<br/>🧠 the plan"] --> E["executor-1.md<br/>✍️ the answer"]
    E --> EP["executor-1-problems.txt<br/>🔍 why it was refused"]
    E --> V["version-1.ts + .yaml<br/>▶️ what was run"]
    V --> R["report-1.json<br/>Playwright's report"]
    R --> D["debugger-1.md<br/>🔧 the diagnosis"]
    D --> VF["verifier-1.json<br/>⚖️ the claim and the verdict"]
    VF --> S["summary.json<br/>📋 status, tokens"]
    PL["progress.log<br/>what you saw"]
```

To find out why a run ended as it did, read the files backwards: `summary.json` first, then the
last `verifier-N.json` or `debugger-N.md`.

---

## 4. Debug a test, step by step

```mermaid
flowchart TD
    T(["test name"]) --> R1{"▶️ Run it N times, unchanged"}
    R1 -->|all pass| H(["✅ healthy · 0 calls"])
    R1 -->|"some fail = flaky<br/>all fail = broken"| D["🔧 Debugger"]
    D -->|"site, src/ or network"| V{"🔍 code check<br/>⚖️ verifier"}
    V -->|confirmed| STOP(["🐞 app_bug · 🔎 diagnosed · 🌐 environment"])
    V -->|not confirmed| D
    D -->|a fix| P["🧠 Planner reviews the fix"]
    P -->|rejected| D
    P -->|approved as it is| C
    P -->|approved with other steps| E["✍️ Executor writes it"]
    E --> C{"🔍 Checks: only this test changed?"}
    C -->|problems| E
    C -->|OK| R2{"▶️ Run the fix N times"}
    R2 -->|any fails| D
    R2 -->|all pass| F{"--fix?"}
    F -->|no| SHOW(["💡 proposed"])
    F -->|yes| SAVE(["💾 fixed"])

    classDef agent fill:#ede9fe,stroke:#7c3aed,color:#4c1d95
    classDef code fill:#fef3c7,stroke:#d97706,color:#78350f
    class D,P,E agent
    class R1,V,C,R2,F code
```

**1. Run it without `--fix` first.**

```bash
npm run debug -- "test name" --runs 5
```

**2. Choose `--runs`.** The default of 5 catches a test that fails often. For a rare failure, use
20 or more (50 at most). More runs take longer, but use no more Claude calls.

**3. Read the status.**

| Status | What to do |
|:---|:---|
| ✅ `healthy` | Nothing. For a rare failure, try more `--runs` |
| 💡 `proposed` | Review the diff, then run the `cp` command it prints |
| 💾 `fixed` | Review the change in your file |
| 🔎 `diagnosed` | The verifier agreed the cause is in `src/`. Fix it there |
| 🐞 `app_bug` | The verifier agreed the site is wrong. Check it yourself |
| ❌ `not_fixed` | Read the run folder |

**4. Save the fix**, with `cp` or by running again with `--fix`. Your file is never touched
during the run, and isn't saved if you edited it in the meantime.

---

## 5. How the orchestrator decides

### A run, as states

```mermaid
stateDiagram-v2
    [*] --> Planning
    Planning --> Planning: plan invalid, or "missing" member exists (2 tries)
    Planning --> blocked: a member is really missing
    Planning --> not_allowed: no test may do this
    Planning --> invalid_plan: no valid plan
    Planning --> Writing
    Writing --> Writing: checks fail (3 tries)
    Writing --> rejected: no file passed
    Writing --> Running
    Running --> passed: all tests pass
    Running --> environment: every error is a network error
    Running --> Debugging: a test fails
    Debugging --> Verifying: site bug, or a fix changes expected values
    Verifying --> Debugging: not confirmed
    Verifying --> app_bug: site bug confirmed
    Verifying --> Running: fix confirmed
    Debugging --> Running: fix passes the checks
    Debugging --> Debugging: fix or verdict refused
    Debugging --> failed: 3 rounds used
    passed --> [*]
```

### The rules

These are written at the top of [decide.ts](decide.ts):

1. Agents only answer. None can save a file, run a command or report a result.
2. A test passes only when Playwright says so.
3. Every file is checked before it is saved or run, and the exact problems go back to the agent.
4. **Every claim that would end a run or change what a test expects is checked before the
   orchestrator acts on it.** A claim that isn't confirmed goes back to the agent that made it,
   and uses up one of its attempts.
5. It stops at the limits in `config.ts`. `tests/` is left as it was unless a test passes, or a
   debug fix passes every run and `--fix` was given.

### Which claims are checked, and how

| Claim | By | Code check (free) | Then | Refused when |
|:---|:---|:---|:---|:---|
| "The page objects lack X" | Planner | Does X exist in `src/`? | – | X exists |
| "No test may do this" | Planner | Does the goal name another site, a command or a file? | – | It names none |
| "The network or browser failed" | Debugger | Does an error show it? | – | No error shows it |
| "The site is wrong" | Debugger | Is every error a code error in the test? | Verifier | It's a code error, or the verifier disagrees |
| "The cause is in `src/`" | Debugger | – | Verifier | The verifier finds nothing wrong in `src/` |
| A fix changes expected values | Debugger | Did any value change? | Verifier (`agent`), planner (`debug`) | The new values match what the site did, not the test's rule |

```mermaid
sequenceDiagram
    autonumber
    participant D as 🔧 Debugger
    participant O as ⚙️ Orchestrator
    participant C as 🔍 claims.ts
    participant V as ⚖️ Verifier

    D->>O: APP_BUG: "the cart badge should be empty"
    O->>C: check the claim against the errors
    alt every error is a code error, e.g. TypeError
        C-->>O: refused, with the reason
        O->>D: "your APP_BUG verdict was not accepted: …"
    else the code check passes
        O->>V: the claim, the test, the errors
        V-->>O: { confirmed, reason }
        alt confirmed
            O->>O: stop: app_bug, with the reason
        else not confirmed
            O->>D: the reason, and try again
        end
    end
```

---

## 6. Calls and cost

A **call** is one agent answering once: one `claude -p` process. Past runs used about 11k to 70k
input tokens and 1k to 7k output tokens per call. Reading files over many turns is what makes a call
expensive, so `agentSteps` limits the turns. On a subscription, calls cost
usage limits, not money. Playwright runs cost no calls.

### Most calls per command

| | Planner | Executor | Debugger | Verifier | **Most** | Before the verifier |
|:---|---:|---:|---:|---:|---:|---:|
| `npm run agent` | 2 | 3 | 3 | 3 | **11** | 8 |
| `npm run debug` | 3 | 6 | 3 | 3 | **12** | 12 |

`npm run debug` doesn't go above 12 because a round goes one of two ways. A fix round costs up
to 4 calls (debugger, planner, executor twice), and usually 2: the executor is asked only when the
debugger's file can't be used as it is. A verdict round costs 2 (debugger, verifier). The
worst case is still 3 fix rounds.

### Typical runs

| What happens | `agent` calls | `debug` calls |
|:---|---:|---:|
| Passes first time, or healthy | 2 | 0 |
| A fix that keeps expected values | 3 | 2 |
| A fix that changes an expected value | 4 | 2 |
| A site bug, confirmed | 4 | 2 |
| A "site bug" the verifier refuses, then a working fix | 5 to 6 | 4 |

The verifier adds a call only where the old flow stopped with a verdict or kept a changed
expected value. Those are the results you would otherwise check by hand, or rerun at full cost
when wrong. Whether it catches enough mistakes to pay for itself isn't measured yet:
see [G5](#9-gaps).

---

## 7. Steer it without editing the flows

```mermaid
flowchart LR
    subgraph RUN ["Every run"]
        ENV[".env<br/>which model"]
        CFG["config.ts<br/>LIMITS"]
    end
    subgraph ALL ["Every agent"]
        SK["skills/*/SKILL.md<br/>how tests look"]
        SRC["src/pages/<br/>what tests can use"]
    end
    subgraph ONE ["One agent"]
        INS["instructions<br/>in agents/*.ts"]
    end
    subgraph ENF ["Enforced"]
        CH["tools/checks.ts<br/>tools/claims.ts"]
    end
```

| To change | Edit | Example |
|:---|:---|:---|
| The model for every agent | `.env`: `AGENT_MODEL=claude-code:sonnet` | |
| The model for one agent | `.env`: `AGENT_VERIFIER_MODEL=claude-code:haiku` | A cheaper verifier |
| Retries and rounds | `LIMITS` in [config.ts](../../config.ts) | `debugAttempts: 5` |
| How tests must look | [test-design-standard](../../skills/test-design-standard/SKILL.md) | A naming rule |
| One agent's behaviour | `instructions` in `agents/<agent>.ts` | "Plan at most 3 cases" |
| A rule that must always hold | [checks.ts](../../tools/checks.ts) and its test | Reject a pattern |
| What tests can do | A method in `src/pages/` | The agents see it on the next run |

An instruction is a request. A check is a guarantee. For a rule that must hold, write both.

---

## 8. Add or change an agent, step by step

Example: a **reviewer** that lists what a passing test doesn't check.

```mermaid
flowchart LR
    S1["1️⃣ Register the role<br/>config.ts"] --> S2["2️⃣ Write the agent<br/>with a schema"]
    S2 --> S3["3️⃣ Call it in a flow<br/>decide in code"]
    S3 --> S4["4️⃣ Check its claims"]
    S4 --> S5["5️⃣ Scripted tests<br/>0 calls"]
    S5 --> S6["6️⃣ Update the docs"]
    S6 --> S7["7️⃣ One real run"]
```

**1. Register the role** in [config.ts](../../config.ts):

```ts
export type Role = 'planner' | 'executor' | 'debugger' | 'verifier' | 'reviewer';
export const ROLES: Role[] = ['planner', 'executor', 'debugger', 'verifier', 'reviewer'];
```

It now has its own `AGENT_REVIEWER_MODEL` setting.

**2. Write the agent** in `agents/reviewer.ts`, using [verifier.ts](../verifier.ts) as a template.
Make it answer in a schema, never free text, so code can decide on the answer:

```ts
export const ReviewSchema = z.object({
  complete: z.boolean().describe('True when the test checks everything its rule says'),
  gaps: z.array(z.string()).describe('What the test does not check'),
});
```

**3. Call it in a flow, and decide on its answer in code.** In [write_flow.ts](write_flow.ts),
after the test passes:

```ts
const review = await runReviewer({ root, model: models.reviewer, goal, files });
count(review.usage);
log.save('review.json', review.result ?? { unreadable: review.answer });
```

Decide what each answer leads to, and write it as code:

| Possible decision | When |
|:---|:---|
| Stop with a status | The answer means nothing more can be done |
| Send it back with the reason | The answer can be improved |
| Call another agent | It takes a second opinion |
| Only report it | It's advice for you, like the reviewer's gaps |

**4. Check its claims.** If an answer could end a run or change a test, check it: in code first
([claims.ts](../../tools/claims.ts)), and with the verifier only when it takes judgement. Add the
claim to the table in [decide.ts](decide.ts).

**5. Test every decision without Claude.** In
[orchestrator.test.ts](../../framework_tests/orchestrator.test.ts), give it scripted answers:

```ts
reviewer: scripted(JSON.stringify({ complete: false, gaps: ['the error text is not checked'] })),
```

```bash
npm run typecheck && npm run test:framework
```

**6. Update the docs:** this page, [the agents README](../README.md), and how many calls it adds
in [Calls and cost](#6-calls-and-cost).

**7. Make one real run**, and read its file in the run folder.

---

## 9. Gaps

What the orchestrator can't do yet, or does poorly. Each gap has an id to refer to when we close
it. "Calls" is how many Claude calls a fix would add to a run.

```mermaid
quadrantChart
    title Gaps by value and effort
    x-axis Less effort --> More effort
    y-axis Less value --> More value
    quadrant-1 Plan these
    quadrant-2 Do first
    quadrant-3 When convenient
    quadrant-4 Later, if ever
    G1: [0.15, 0.85]
    G2: [0.75, 0.9]
    G3: [0.25, 0.6]
    G4: [0.3, 0.35]
    G5: [0.25, 0.72]
    G6: [0.3, 0.42]
    G7: [0.35, 0.28]
    G8: [0.38, 0.48]
    G9: [0.6, 0.4]
    G10: [0.5, 0.25]
    G11: [0.85, 0.32]
    G12: [0.42, 0.45]
    G13: [0.18, 0.12]
    G14: [0.08, 0.95]
    G16: [0.2, 0.55]
```

### Trust in the result

| Id | Gap | Why it matters | Where | Suggested fix | Calls |
|:---|:---|:---|:---|:---|---:|
| **G1** | A new test runs only **once** before it is kept | A flaky test can pass once and be kept. `npm run debug` runs N times, `npm run agent` doesn't | `run()` in [write_flow.ts](write_flow.ts) calls Playwright without `repeat` | Run the passing test 3 times before keeping it | 0 |
| **G2** | Nothing proves a passing test **can fail** | A test that checks the wrong thing passes and is kept. The README warns about this, but nothing checks it | – | A reviewer agent that lists gaps, and a code check that runs the test against a broken state, e.g. as the `problem` account | 0 to 1 |
| **G3** | A fix can raise a **timeout** unnoticed | One flaky fix added a 15 s wait. Slow tests hide slow pages | [checks.ts](../../tools/checks.ts) has no rule on `timeout:` options | Show new or larger timeouts as a ⚠ warning, or refuse ones above a limit | 0 |
| **G4** | The ⚠ "expected values changed" warning is **too broad** | It also fires when only the waiting changes, so real changes get lost in noise | `expectationChanges` in [checks.ts](../../tools/checks.ts) | Compare expected values, not the whole assertion | 0 |

### Cost and measurement

| Id | Gap | Why it matters | Where | Suggested fix | Calls |
|:---|:---|:---|:---|:---|---:|
| **G5** | `summary.json` has only **total** tokens | You can't see what each agent, or the verifier, costs, or how often it refuses a claim | `finish()` in both flows | Calls, tokens and verdicts per role; an `npm run stats` over `runs/` | 0 |
| **G6** | The verifier is asked even when a fix **restores the plan's own value** | That is the commonest fix, and code can decide it | The `judge.fix` call in [write_flow.ts](write_flow.ts) | Accept without a call when the new value equals the plan's `expected` | −1 |
| **G7** | A refused verdict, or an **unreadable verifier answer**, uses a debug round | The debugger loses a chance to fix the test because the verifier failed | `makeJudge` in [decide.ts](decide.ts) | A separate `verifyAttempts` limit; retry an unreadable answer once | 0 |
| **G12** | Limits count **attempts**, not tokens or time | One long run can use a large share of your usage | `LIMITS` in [config.ts](../../config.ts) | A per-run token budget that stops the run cleanly | 0 |
| **G16** | A crashed or stopped run leaves **no `summary.json`** | Statistics miss failed runs, and those are what you most need to see | The first saved run has only `plan-1.json` and `progress.log` | Write a summary with status `crashed` in the exit handler | 0 |

### Flow and scope

| Id | Gap | Why it matters | Where | Suggested fix | Calls |
|:---|:---|:---|:---|:---|---:|
| **G8** | `npm run agent` finds a cause in `src/` only when it has no fix to give | Done in this PR: a cause in `src/`, confirmed by the verifier, ends as `diagnosed` | [write_flow.ts](write_flow.ts) | Check it on a real run | 0 |
| **G9** | **No resume** after a usage limit or a crash | The plan and the written test are redone from the start | Both flows | `--resume <run folder>` that reuses the last valid plan and version | −1 to −2 |
| **G10** | The code checks of claims are **patterns** | An error text they don't know can let a wrong verdict through, or refuse a right one | [claims.ts](../../tools/claims.ts); the "missing" check only reads `Class.member` | Grow the patterns from real runs; ask the planner for `Class.member` only | 0 |
| **G11** | One goal makes **one file** | A goal across screens, or several goals at once, needs several runs | The plan has one `file` | A list of goals in one run, each with its own plan | 0 |

### Not yet proven

| Id | Gap | Why it matters | Suggested fix |
|:---|:---|:---|:---|
| **G14** | Retries, and the verifier **refusing** a false claim, have never happened in a real run | Nine real cases ran on 2026-12-27 and all ended as expected, in one round each. The rest is tested only with scripted answers | Real runs with a harder failure, and one with a misleading cause |
| **G13** | `npm run debug -- --local` has never run | The local 2B model already failed at planning | Run it once: make it work, or document that it doesn't |

### Suggested order

```mermaid
flowchart LR
    A["G14<br/>real runs"] --> B["G1<br/>run 3 times"]
    B --> C["G5 + G16<br/>measure every run"]
    C --> E["G3 + G4<br/>warnings"]
    E --> F["G2<br/>prove it can fail"]
```

G15 is closed. For each failed test, and only for it, the debugger and the verifier now get the text that was on
the page (when something was not found on it), failed requests, console errors, and the shop's warnings and errors.

Real runs come first, because they show which gaps actually happen. Measuring comes before the
larger changes, so you can see whether each one helps.

---

## 10. Words used here

| Word | Meaning |
|:---|:---|
| **Agent** | A Claude call with a role, skills and a fixed answer format. It only answers |
| **Orchestrator** | The code that calls agents, acts and decides |
| **Call** | One agent answering once: one `claude -p` process |
| **Claim** | An answer that would end a run or change what a test expects |
| **Verdict** | The debugger's category: `TEST_DEFECT`, `APP_BUG` or `ENVIRONMENT` |
| **Check** | Code that accepts or refuses a file or a claim, at no cost |
| **Round** | One debugger attempt, with everything that follows it |
| **Run folder** | `runs/<time>-<goal>-<id>/`: the full record of one run |
| **Flaky** | Passes in some runs and fails in others, unchanged |
