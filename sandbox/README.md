# The sandbox

**A locked room for tests that AI agents wrote.** The test gets the shop, and nothing else of yours.

```mermaid
flowchart LR
    subgraph HOST ["💻 Your computer"]
        F["🗂️ Your files<br/>and passwords"]
        O["🤖 Orchestrator<br/>+ agents"]
        subgraph BOX ["🔒 Runner container, no network"]
            R["🧪 The test"]
        end
        P["🚪 Proxy container<br/>allowed_sites.txt"]
        M["🏪 Shop container, no network<br/>Mosaic Market"]
    end
    O -->|"starts"| R
    R -.->|"report, as text"| O
    R -->|"asks for a site"| P
    R -->|"uses"| M
    P --x|"refused"| WEB["🌐 Every site<br/>on the internet"]
    R ~~~ F

    classDef agent fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    classDef bad fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    class O agent
    class R test
    class P,M good
    class F,WEB bad
```

### Why it exists: three layers

```mermaid
flowchart LR
    A["🤖 New test"] --> C["1️⃣ Checks<br/><i>refuse known tricks</i>"] --> S["2️⃣ Sandbox<br/><i>limits unknown tricks</i>"] --> Y["3️⃣ You<br/><i>review the test</i>"] --> OK(["✅ Keep it"])

    classDef you fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef agent fill:#ede9fe,stroke:#7c3aed,stroke-width:2px,color:#4c1d95
    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    class A agent
    class C,S test
    class Y you
    class OK good
```

The checks are in [tools/checks.ts](../tools/checks.ts).

## On or off?

```mermaid
flowchart TB
    Q{"SANDBOX=docker<br/>in .env?"}
    Q -->|"no, the default"| OFF["💻 Everything runs<br/>on your computer"]
    Q -->|"yes"| ON["🔒 npm test and the agents<br/>run in the sandbox"]
    ON --> D{"Docker running?"}
    D -->|"yes"| RUN(["✅ Tests run inside"])
    D -->|"no"| STOP(["🛑 Stops with a message,<br/>never runs outside"])
    ON --> X["SANDBOX=off before<br/>one command"] --> OFF

    classDef you fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    classDef bad fill:#fee2e2,stroke:#dc2626,stroke-width:2px,color:#7f1d1d
    class Q,D,X you
    class ON test
    class RUN good
    class OFF,STOP bad
```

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

You need Docker with Compose, usable without `sudo`. The images take 3.8 GB on disk. If an image or the
shop is missing, the command stops and prints the exact command to run.

## What a test can and can't do

```mermaid
%%{init: {"theme": "base", "themeVariables": {"git0": "#2563eb", "gitBranchLabel0": "#ffffff", "cScale1": "#a7f3d0", "cScaleLabel1": "#064e3b", "cScale2": "#fecaca", "cScaleLabel2": "#7f1d1d", "cScale3": "#fde68a", "cScaleLabel3": "#78350f"}}}%%
mindmap
  root((A test in<br/>the sandbox))
    ✅ Can
      Read tests, src, node_modules
      Use its own shop
      Write to memory
    ⛔ Can not
      See your files or .env
      Reach the internet
      Change the project
      Use Docker
    ⏱️ Limits
      3 GB memory
      4 processor cores
      1024 processes
      A time limit
```

| A test in the sandbox… | |
|:---|:---|
| can read | `tests/`, `src/`, `node_modules/`, `shop/`, `package.json`, `tsconfig.json`, `playwright.config.ts` |
| can write | Only to memory, which is gone afterwards |
| can reach | Only [its shop](../shop/README.md), in the container next to it. The list of allowed sites, [allowed_sites.txt](allowed_sites.txt), is empty |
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

## Test a site that is online

```mermaid
flowchart LR
    A["1️⃣ allowed_sites.txt<br/><i>add the address</i>"] --> B["2️⃣ tests/fixtures.ts<br/><i>change baseURL</i>"] --> C["3️⃣ npm run sandbox"] --> D{"Anything refused<br/>that you need?"}
    D -->|"yes"| A
    D -->|"no"| E(["✅ Done"])

    classDef you fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    class A,B,C test
    class D you
    class E good
```

Not needed for Mosaic Market. For another site, add it to [allowed_sites.txt](allowed_sites.txt) and use its
address as `baseURL` in `tests/fixtures.ts`. Then run
`npm run sandbox`: it ends with the sites that were asked for, and which were refused. In an agent run,
the same list is `report-N-sites.txt` in the run folder. `failed` means that the site is allowed, but
couldn't be reached. A refused page shows as
`net::ERR_TUNNEL_CONNECTION_FAILED`.

## What it doesn't do

```mermaid
%%{init: {"theme": "base", "themeVariables": {"git0": "#2563eb", "gitBranchLabel0": "#ffffff", "cScale1": "#fde68a", "cScaleLabel1": "#78350f", "cScale2": "#ddd6fe", "cScaleLabel2": "#4c1d95", "cScale3": "#bfdbfe", "cScaleLabel3": "#1e3a8a"}}}%%
mindmap
  root((Still possible))
    🎭 A fake pass
      Read a new test before you trust it
    📤 Data sent to a site you allow
      None is allowed now
    🐧 A flaw in Linux or Docker
      Keep both updated
```

- **A test can lie about its result.** The report is written where the test runs, so harmful code could
  claim that it passed. That can't be prevented from inside the same container. It gains little: with
  the setting on, the saved test runs in the sandbox every time. Still, read a new test before you
  trust its green result.
- **An allowed site stays reachable.** None is allowed now. If you add one, a test can send it anything that it can read, which is the
  project's own tests and page objects. The proxy sees the site's name, not the content.
- **It shares your computer's Linux kernel**, like every container. A flaw in the kernel or in Docker
  could let code out.
- **Traces aren't kept**, because nothing the test writes comes back except the report.
- **It uses Playwright's Chromium**, not your installed Google Chrome.
