# The sandbox

A closed container for the tests that the agents run. The checks in
[tools/checks.ts](../tools/checks.ts) refuse the dangerous code we know about. The sandbox limits
the damage from code that gets past them.

It is **off by default**. To switch it on for everything, put `SANDBOX=docker` in `.env`. Then the agents
and `npm test` use the sandbox, and Playwright refuses to run a test directly on your machine, also from
an editor. To watch a browser or use another Playwright option, put `SANDBOX=off` in front of that one
command, after reading the test.

For one command only:

```bash
SANDBOX=docker npm run debug -- test_logout_returns_to_login_page
```

The setting goes **before** the command:

```bash
SANDBOX=off npm test     # right
npm test SANDBOX=off     # wrong: Playwright would look for a test file with that name
```

The wrong form breaks nothing. It stops and prints the right one.

## Set it up once

The steps and commands are in the [main README](../README.md#switch-on-the-sandbox).

You need Docker with Compose, usable without `sudo`. The image is a 1 GB download and takes 3.7 GB on
disk. If it's missing, the command stops and prints the exact `docker pull` to run.

## How it works

```mermaid
flowchart LR
    subgraph HOST ["Your laptop"]
        O["Orchestrator + agents"]
        subgraph BOX ["runner container: no network"]
            R["Playwright + the test"]
        end
        subgraph EDGE ["proxy container"]
            P["Only the sites in<br/>allowed_sites.txt"]
        end
    end
    O -->|"docker compose run"| R
    R -->|"a private socket"| P
    P --> NET(("The shop"))
    R -.->|"the report, as text"| O
```

| A test in the sandbox… | |
|:---|:---|
| can read | `tests/`, `src/`, `node_modules/`, `package.json`, `tsconfig.json`, `playwright.config.ts` |
| can write | Only to memory, which is gone afterwards |
| can reach | Only the sites in [allowed_sites.txt](allowed_sites.txt) |
| can't see | Your other files, `.env`, `.git`, your environment variables, Docker, your local network |
| is limited to | 3 GB of memory, 4 processor cores, 1,024 processes, and the time limit in `config.ts` |

If Docker isn't available, the command stops before any agent is called. It never runs the tests on
your machine instead.

## Commands

| Command | What it does |
|:---|:---|
| `npm test`, `npm run test:e2e`, ... | With `SANDBOX=docker`, run in the sandbox. They take a file or folder, and `--grep` |
| `npm run sandbox` | Runs the whole suite in the sandbox, whatever the setting. Also takes a folder or file, and a test name: `npm run sandbox -- tests/e2e test_logout` |
| `npm run test:sandbox` | Runs harmless attacks on this machine, where they work, then in the sandbox, which must stop them |

## Test another shop

Change [allowed_sites.txt](allowed_sites.txt), and `BASE_URL` in `src/pages/base_page.ts`. Then run
`npm run sandbox`: it ends with the sites that were asked for, and which were refused. In an agent run,
the same list is `report-N-sites.txt` in the run folder. `failed` means that the site is allowed, but
couldn't be reached. A refused page shows as
`net::ERR_TUNNEL_CONNECTION_FAILED`.

## What it doesn't do

- **A test can lie about its result.** The report is written where the test runs, so harmful code could
  claim that it passed. That can't be prevented from inside the same container. It gains little: with
  the setting on, the saved test runs in the sandbox every time. Still, read a new test before you
  trust its green result.
- **An allowed site stays reachable.** A test can send it anything that it can read, which is the
  project's own tests and page objects. The proxy sees the site's name, not the content.
- **It shares your computer's Linux kernel**, like every container. A flaw in the kernel or in Docker
  could let code out.
- **Traces aren't kept**, because nothing the test writes comes back except the report.
- **It uses Playwright's Chromium**, not your installed Google Chrome.
