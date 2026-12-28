---
name: triage-failure
description: How to classify a failing test (test defect, application bug, environment problem) and what a fix may and may not change, plus the report format.
---
# Triage a failing test

## 1. Classify before you change anything
Put the failure in exactly one category:

- **TEST_DEFECT** — the test code is wrong: wrong fixture, wrong page-object member, wrong step order, or an expected value that contradicts the app's real, correct behaviour. → You fix it.
- **APP_BUG** — the test is correct and the application behaves wrongly. → Do NOT change the test. Report it.
- **ENVIRONMENT** — network/DNS errors, the site is unreachable, the browser failed to launch, a package is missing. → Do NOT change the test. Report it.

Clues:
- `TypeError: x.y is not a function` → TEST_DEFECT: check the library index for the real name.
- `strict mode violation` → TEST_DEFECT: the locator matches several elements; use a more specific getter or `.first()`.
- An `expect` mismatch → compare the plan's rule with the received value. If the rule is right and the app is wrong, it is an APP_BUG.
- `net::ERR_`, `ENOTFOUND`, `ECONNREFUSED`, `Executable doesn't exist`, `the shop did not start` → ENVIRONMENT.

## 2. What a fix may NOT do
- Do not weaken an assertion to make it pass (removing an `expect`, loosening exact text to a partial match).
- Do not delete, rename or skip tests or cases.
- Do not add `waitForTimeout`, and do not replace page-object calls with raw selectors.

A checker compares your fix with the previous version and rejects these. The fix must still satisfy the test-design-standard skill.

## 3. Answer with exactly this
```
CATEGORY: TEST_DEFECT | APP_BUG | ENVIRONMENT
ROOT_CAUSE: <one sentence>
CHANGE: <what you changed, or "none">
```
Then, only for TEST_DEFECT, the COMPLETE corrected file in one ```ts code block. The orchestrator re-runs it; you do not report the result.
