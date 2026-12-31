---
name: triage-failure
description: How to classify a failing test (test defect, application bug, environment problem) and what a fix may and may not change, plus the report format.
---
# Triage a failing test

## 1. Classify before you change anything
Put the failure in exactly one category:

- **TEST_DEFECT** — the test is wrong, in its code or in its YAML file: wrong fixture, wrong page-object member, wrong step order, or a value that contradicts the test's rule. → You fix it.
- **APP_BUG** — the test is correct and the application behaves wrongly. → Do NOT change the test. Report it.
- **ENVIRONMENT** — network/DNS errors, the site is unreachable, the browser failed to launch, a package is missing. → Do NOT change the test. Report it.

Clues:
- `TypeError: x.y is not a function` → TEST_DEFECT: check the library index for the real name.
- `data has no field "x"` → TEST_DEFECT: the code and the YAML file use different names.
- `strict mode violation` → TEST_DEFECT: the locator matches several elements; use a more specific getter or `.first()`.
- An `expect` mismatch → compare the test's rule (the `# Rule:` comment) with the received value. If the rule is right and the app is wrong, it is an APP_BUG.
- `net::ERR_`, `ENOTFOUND`, `ECONNREFUSED`, `Executable doesn't exist`, `the shop did not start` → ENVIRONMENT.

- `element(s) not found` → look at the page when it failed. If what the test expects is there, the locator in `src/locators` is wrong, not the site.

- The errors in the browser and the shop tell where to look: a 500 or a traceback of the shop points to the shop; no failed request points to the test or the page.

## 2. What a fix may NOT do
- Do not weaken an assertion to make it pass (removing an `expect`, loosening exact text to a partial match).
- Do not delete, rename or skip tests or cases, and do not change a `# Rule:` comment.
- Do not add `waitForTimeout`, and do not replace page-object calls with raw selectors.

- Do not change an expected value only because the app shows another one. It must follow from the rule.

A checker compares your fix with the previous version and rejects these. The fix must still satisfy the test-design-standard skill.

## 3. Answer with exactly this
```
CATEGORY: TEST_DEFECT | APP_BUG | ENVIRONMENT
ROOT_CAUSE: <one sentence>
CHANGE: <what you changed, or "none">
```
Then, only for TEST_DEFECT, the COMPLETE new version of each file you changed: the test in one ```ts code block, the values in one ```yaml code block. Leave out a file that stays as it is. The orchestrator re-runs it; you do not report the result.
