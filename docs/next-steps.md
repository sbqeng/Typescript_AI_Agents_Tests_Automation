# Next steps

> [!NOTE]
> History: this plan is from before the move to [Mosaic Market](../shop/README.md).

Plan written 2026-12-24. A to C were done the same day; D is next. `venv/` was not recreated.

## A. Rename to `Typescript_AI_Agents_Tests_Automation`

1. Close other terminals and runs that use the project.
2. Rename the folder.
3. Set the name in `package.json` and `package-lock.json` to
   `typescript-ai-agents-tests-automation` (npm names are lowercase), and update the `README.md` title.
4. Copy Claude's memory from `~/.claude/projects/-home-sb-Documents-Projects-local-agents/memory/`
   to the folder Claude Code creates for the new path. Old chats stay with the old path.
5. Reopen VS Code on the new folder.
6. `venv/` (416 MB, only for `legacy/`) stops working after a rename. Recreate it only if the Python
   version is still needed.

Done when: `npm run typecheck` and `npm run test:framework` pass in the new folder.

## B. Full test run

`npm test`. Done when every test passes, or each failure is explained.

## C. Git

1. Add to `.gitignore`: `.claude/settings.local.json` and `*.log`.
2. `git init`, then review `git status`: no `.env`, `venv/`, `runs/`, reports or logs.
3. Set `git config user.name` and `user.email`, then make the first commit.
4. Push over SSH to an empty **private** repository created on github.com.

Done when: `git status` is clean and the commit shows on GitHub.

## D. Fixes, one at a time, one commit each

After each: `npm run typecheck` and `npm run test:framework`.

| # | Step | Done when | Claude calls |
|--:|:---|:---|:---|
| 1 | Run `npm run agent` for real, not done since the orchestrator moved | A new test passes and has been reviewed | 2 to 8 |
| 2 | Check the debugger on a real site bug (`problem_user` has some) | It reports `app_bug` and leaves the test alone | 1 to 12 |
| 3 | Narrow the ⚠ warning: it also fires when only the waiting changes, not the expected value | A test covers both cases | 0 |
| 4 | Show or limit long timeouts added by a fix (the flaky fix added 15 s) | A fix cannot add one unnoticed | 0 |
| 5 | Try `npm run debug -- --local`, never run | It works, or the docs say it does not | 0 |

## Optional

- A reviewer agent that lists what a passing test does not check.
- Remove the two ternaries inside tests in `test_inventory_sorting.ts`.
