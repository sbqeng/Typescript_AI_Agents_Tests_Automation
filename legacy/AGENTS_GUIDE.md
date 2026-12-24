# Using the Local Agent Framework

This is a reference for the multi-agent test-automation framework in `agent.py`, `agents/`,
`tools/`, and `config.py` — separate from the SauceDemo test suite in `src/`/`tests/`
(documented in `CLAUDE.md`). It explains what exists, how to run it, and — most
importantly — the sandbox-scope decision that was blocking it (now resolved, see §4).

## 1. What this is

Four [pydantic_ai](https://ai.pydantic.dev/) `Agent` instances, each backed by a local Ollama
model (`qwen3.5:2b`, see §6 for why that model specifically), wired in an **agent-as-tool**
pattern:

```
             ┌─────────────────┐
  CLI goal → │  Orchestrator    │
             │  (agent.py)      │
             └──────┬───────────┘
                     │ calls, as tools:
        ┌────────────┼────────────┐
        ▼             ▼             ▼
   run_planner    run_executor   run_debugger
   (Planner)      (Executor)     (Debugger)
```

- **Planner** (`agents/planner.py`) — turns a plain-English testing goal into a structured
  test plan (test cases, steps, assertions, target file path). Tools: `read_file`, `list_dir`,
  `fetch_url` (read-only).
- **Executor** (`agents/executor.py`) — writes the pytest file(s) the plan describes and runs
  them. Tools: `read_file`, `write_file`, `list_dir`, `run_shell`, `fetch_url`.
- **Debugger** (`agents/debugger.py`) — given failure output, reads the failing test, rewrites
  it, and re-runs it to confirm the fix. Same tool set as the Executor.
- **Orchestrator** (`agents/orchestrator.py`) — the only agent the CLI talks to. Its "tools"
  are `run_planner`/`run_executor`/`run_debugger`, each an `async def` wrapping
  `await sub_agent.run(...)`. It sequences plan → execute → (debug → re-execute, up to
  `MAX_DEBUG_RETRIES` times) → summary.

All four share one `Agent` construction helper, `config.make_model()`, so swapping the model
or provider is a one-line change (§6).

## 2. Prerequisites

- **Ollama running locally** with the model pulled:
  ```
  ollama serve            # if not already running as a service
  ollama pull qwen3.5:2b
  ```
  Verify: `curl http://localhost:11434/api/tags` should list `qwen3.5:2b`.
- **Python deps installed** (`pydantic-ai`, `requests`, etc. — already in `requirements.txt`):
  ```
  source venv/bin/activate
  pip install -r requirements.txt
  ```
- No API keys needed — everything runs against `http://localhost:11434`.

## 3. Running it

```
source venv/bin/activate
python agent.py "your testing goal in plain English"
# or, interactively:
python agent.py
```

`agent.py` calls `orchestrator_agent.run_sync(goal)` and prints the final summary. Expect it
to be **slow** — this is CPU inference on a 2B model; even a simple goal involves several
sequential model round-trips (orchestrator → planner → orchestrator → executor → …), each
taking tens of seconds. A goal with a debug retry can take several minutes end to end.

## 4. Sandbox scope: `WORKSPACE_DIR` points at `tests/`

`config.py`:
```python
WORKSPACE_DIR = "tests"
```
`tools/filesystem.py` and `tools/shell.py` sandbox every `read_file`/`write_file`/`list_dir`/
`run_shell` call to this directory (`cwd=WORKSPACE_DIR`, paths resolved under it, escapes
rejected — verified with `list_dir('../src')` → `Error: path '../src' must stay inside the
workspace directory`). This was a real blocker earlier in the project: `WORKSPACE_DIR` used to
say `"workspace"`, a directory that no longer exists after `src/`/`tests/` were split apart —
running the framework would've silently created a fresh empty `workspace/` folder and the
agents would've operated there, never touching the real suite.

Three other options were considered and rejected for now:

| Option | Agents can... | Why not |
|---|---|---|
| Point at repo root (`"."`) | Read/write anywhere, including `agents/`, `tools/`, `config.py` itself | No real boundary — agents could modify their own framework |
| Two roots (read `src/`+`tests/`, write `tests/`) | Read page-object conventions, write only tests | More code: `_safe_path` needs an allow-list, not one string |
| Reintroduce a `workspace/` wrapper (symlinks) | Same as today | Drifts the moment `src/`/`tests/` is edited outside the symlink |

**Current tradeoff:** the Planner/Executor can see and run everything under `tests/` (verified:
`run_shell('pytest -m unit -q')` from this sandbox found `pytest.ini` at the repo root and
passed 50 tests), but **cannot read `src/pages/*.py` or `src/locators/*.json`** — so a goal
asking it to write a new page-object-based test has no visibility into the existing
`LoginPage`/`BasePage.locator()` conventions documented in `CLAUDE.md`, and will likely
write something disconnected from them (plain Playwright calls, not page objects).

**Mitigated by skills (§7a):** the `page-objects` skill gives the Planner/Executor/Debugger a
live index of every page-object method, fixture and test account, generated from `src/` at
startup. The sandbox itself is unchanged — agents still can't `read_file` under `src/` — they
just no longer need to. If they need more than the signatures (e.g. method bodies), revisit
the two-roots option.

## 5. What this means for the goals you give it

A goal like `"write and run a test that GETs https://httpbin.org/get and asserts status 200"`
works well — self-contained, no dependency on `src/`.

A goal like `"add a test for the SauceDemo cart badge using the existing page objects"` now
has what it needs: the `page-objects` skill lists `InventoryPage.add_to_cart()`,
`cart_item_count()`, the `logged_in_inventory_page` fixture, etc. Whether a 2B model actually
follows it is a separate question — check the generated file against `CLAUDE.md`.

## 6. Why `qwen3.5:2b`, not `qwen2.5-coder:7b`

Verified empirically earlier in this project: `qwen2.5-coder:7b` does **not** perform real
tool-calling through Ollama's OpenAI-compatible API — it prints a fake `<tools>{...}</tools>`
text block instead of invoking a function, which `pydantic_ai` can't parse into a real tool
call. `qwen3.5:2b` does real tool-calling (confirmed via `ToolCallPart`/`finish_reason:
tool_calls` in the raw message trace) despite being the smaller model. Since every agent here
depends on tool-calling actually working, model choice isn't just a speed/quality trade-off —
`qwen2.5-coder:7b` would silently break the whole framework. If you want to try a different or
larger model, re-verify tool-calling works before assuming it's a drop-in upgrade.

## 7. Extending the framework

**Add a tool:** write a plain Python function with type hints and a docstring in `tools/`
(pydantic_ai derives the tool schema from both) that returns a string (never raises — catch
and return an `"Error: ..."` string, matching the existing tools, so a failure becomes
something the model can read and react to instead of crashing the run). Add it to the
relevant agent's `tools=[...]` list in `agents/*.py`.

**Add a sub-agent:** create `agents/<name>.py` following the `planner.py`/`executor.py`
pattern — `Agent(make_model(), tools=[...], instructions="...")`. Wire it into the
Orchestrator by adding an `async def run_<name>(...)` tool function in
`agents/orchestrator.py` (must be `async def` + `await agent.run(...)` — a sync
`agent.run_sync()` call from inside a tool that's itself called from an async agent run
deadlocks; this bit the project once already) and mention it in the orchestrator's
`instructions`.

**Swap the model:** change `MODEL_NAME` in `config.py`. For a different provider entirely
(not Ollama), replace `make_model()`'s body — every agent calls that one function, so nothing
else needs to change. Re-verify tool-calling works first (§6).

**Raise `MAX_DEBUG_RETRIES`:** it's a constant in `config.py`, and it is **enforced in code**,
not just prompted: `agents/orchestrator.py` keeps a per-run `RunBudget` (passed as `deps` by
`agent.py`). After `MAX_DEBUG_RETRIES` debugger calls, or `MAX_DEBUG_RETRIES + 1` executor
calls, the tool refuses to run the sub-agent and returns `LIMIT REACHED: ...`, telling the
model to write its summary. On top of that, `REQUEST_LIMIT` in `config.py` caps total model
requests across the orchestrator *and* all sub-agents (they share the orchestrator's usage);
hitting it raises `UsageLimitExceeded`, which `agent.py` catches and reports. `agent.py` prints
the budget used at the end of every run.

## 7a. Skills

Skills are reusable instructions in `skills/<name>/SKILL.md` (frontmatter `name` +
`description`, then a markdown body), loaded by `tools/skills.py`. They live at the repo root,
outside `WORKSPACE_DIR`, so agents can read them but can't rewrite them with `write_file`.

| Skill | Content | Preloaded into |
|---|---|---|
| `test-design-standard` | Class + one marker, parametrize, positive/negative/edge, docstrings, numbered Allure steps, `src.` imports, web-first assertions | Planner, Executor, Debugger |
| `page-objects` | POM rules + a **live index** of page-object methods, fixtures and test data, generated from `src/` with `ast` at load time (never stale) | Planner, Executor, Debugger |
| `triage-failure` | Classify TEST_DEFECT / APP_BUG / ENVIRONMENT, what a fix may not do, fixed report block | Debugger |

**Preloading vs on demand.** Each agent calls `preload_skills(...)` in its `instructions`, so
the skill is always in context. That's deliberate for a 2B model, which won't reliably decide
on its own to fetch instructions. `tools/skills.py` also provides a `load_skill(name)` tool and
`skills_catalog()` for on-demand loading — useful once there are too many skills to preload
or with a larger model. To use it: add `load_skill` to the agent's `tools=[...]` and
`skills_catalog()` to its instructions.

**Add a skill:** create `skills/<name>/SKILL.md` (lowercase-hyphenated name), then add the
name to the relevant agent's `preload_skills(...)`. An unknown name raises at import, so a typo
fails fast instead of silently giving the agent nothing.

**Generated content:** write `{{provider_name}}` in a skill body and register a function in
`_PROVIDERS` in `tools/skills.py`; it runs each time the skill is loaded. Providers parse source
with `ast` rather than importing it, so loading a skill never runs project code.

**Context cost:** all three skills together are ~10k characters (~2.5k tokens) for the
Debugger. Keep skills short — every line is paid for on every model request.

## 8. Other limitations worth knowing before relying on this

- **No streaming / progress output.** `agent.py` prints nothing between "Orchestrator working
  on: ..." and the final summary — for a multi-minute run with retries, you won't see which
  sub-agent is active or how many retries have happened until it's done.
- **No test coverage of the framework itself.** `agents/`, `tools/`, `config.py`, `agent.py`
  have zero tests (everything tested so far is the SauceDemo suite the agents are meant to
  operate on, not the agents' own code). The tool functions in particular (`tools/*.py`) are
  plain functions with no browser/network dependency for `filesystem.py`/`shell.py` — genuinely
  unit-testable the same way `src/utils/price_utils.py` is, if you want that coverage.
- **Shell access is broad.** `run_shell` executes any string via `subprocess.run(..., shell=True)`
  inside `WORKSPACE_DIR`. Combined with §4's sandbox-scope question, resolving where
  `WORKSPACE_DIR` points also determines the blast radius of a bad or adversarial command the
  model decides to run.
