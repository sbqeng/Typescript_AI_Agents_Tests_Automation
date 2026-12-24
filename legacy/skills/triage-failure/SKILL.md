---
name: triage-failure
description: How to classify a failing test (test defect, application bug, environment problem) and what a fix may and may not change, plus the report format.
---
# Triage a failing test

## 1. Classify before you touch anything
Read the failing test with `read_file`, then put the failure in exactly one category:

- **TEST_DEFECT** — the test code is wrong: import error, wrong fixture name, page-object method that does not exist, wrong expected value that contradicts the app's real behaviour, syntax error. → You fix it.
- **APP_BUG** — the test is correct and the application behaves wrongly. → Do NOT change the test. Report it.
- **ENVIRONMENT** — network/DNS errors, timeouts reaching `events.backtrace.io` or `saucedemo.com`, browser failed to launch, missing package. → Do NOT change the test. Report it.

Clues:
- `ModuleNotFoundError: No module named 'pages'` in a test file → TEST_DEFECT: test files must import `from src.pages...`.
- `AttributeError: 'XPage' object has no attribute ...` → TEST_DEFECT: check the page-objects index for the real name.
- `fixture '...' not found` → TEST_DEFECT: only `login_page`, `logged_in_inventory_page`, `backtrace_api_context` exist (plus pytest-playwright's `page`).
- `ConnectionError`, `getaddrinfo`, `net::ERR_` → ENVIRONMENT.
- `Executable doesn't exist` / browser launch errors → ENVIRONMENT.

## 2. What a fix may NOT do
- Do not weaken an assertion to make it pass (removing an `expect`, loosening exact text, changing `==` to `in`).
- Do not delete or skip parametrize cases, and do not add `pytest.mark.skip`/`xfail`.
- Do not add `wait_for_timeout` or `time.sleep`.
- Do not replace page-object calls with raw selectors.
A fix must still satisfy the test-design-standard skill.

## 3. Verify
Re-run only the failing file with `run_shell("pytest -q <path>")`. One fix attempt per call — if it still fails, report what you tried; the orchestrator decides whether to retry.

## 4. Report — end your answer with exactly this block
```
CATEGORY: TEST_DEFECT | APP_BUG | ENVIRONMENT
ROOT_CAUSE: <one sentence>
CHANGE: <file and what you changed, or "none">
RESULT: <pytest one-line summary after your fix, or "not re-run">
```
