# The shop, next to the tests

**Your own [Mosaic Market](https://github.com/mosaic-market/mosaic-market.github.io), started with one command.** Each test worker gets its own copy.

```mermaid
flowchart LR
    G["📌 version.json<br/><i>one fixed version</i>"] -->|"npm run shop:install<br/>once"| D["📦 .shop/<br/><i>downloaded and checked</i>"]
    D -->|"npm run shop"| Y(["👤 You try it<br/>127.0.0.1:8765"])
    D -->|"startShop()"| L["🧪 npm test on<br/>your computer"]
    D -->|"sandbox/compose.yaml"| S["🔒 Tests in<br/>the sandbox"]

    classDef you fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    class G,Y you
    class D good
    class L,S test
```

## Try it yourself

The tests start their own shops, so this is only for looking around.

You need **Python 3.12** or later as `python3`, and **git**.

```bash
npm run shop:install   # once, about 1.5 MB; npm run setup does it too
npm run shop           # then open http://127.0.0.1:8765, and stop with Ctrl+C
```

Sign in as `anna` / `anna-pass`. The orders are gone when the shop stops.

## One shop for each test worker

```mermaid
flowchart LR
    W0["🧪 Worker 0"] -->|"browser and API"| S0["🏪 Shop 0<br/><i>its own orders</i>"]
    W1["🧪 Worker 1"] -->|"browser and API"| S1["🏪 Shop 1<br/><i>its own orders</i>"]

    classDef you fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    class W0,W1 test
    class S0,S1 good
```

Emptying a shop removes everybody's orders. With one shop each, tests can run at the same time and
start from an empty shop.

| | On your computer | In the sandbox |
|:---|:---|:---|
| Who starts it | Each worker, on a free port | `sandbox/compose.yaml`, two shops for the two workers |
| Python | Yours | Its own small container, without a network |
| When it stops | With the worker, also when that is killed | With the run |

The online shop, `mosaic-market.github.io`, isn't used: its backend runs inside the browser, so it has
no API to test.

## What a failed test reports

```mermaid
flowchart LR
    F["🧪 A test fails"] --> B["🌐 Browser<br/>failed requests, errors"] --> A["🤖 Agents"]
    F --> S["🏪 Shop<br/>warnings, errors"] --> A

    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    class F,B,S test
```

`serve.py` keeps the shop's last warnings and errors since it was emptied, and gives them at `/api/test/log`.
Of a traceback it keeps the shop's own lines. A test that passes reports nothing.

## Take a newer version of the shop

```mermaid
flowchart LR
    A["1️⃣ Change commit<br/>in version.json"] --> B["2️⃣ npm run<br/>shop:install"] --> C["3️⃣ Run the tests"] --> D(["✅ Commit"])

    classDef you fill:#fef3c7,stroke:#d97706,stroke-width:2px,color:#78350f
    classDef test fill:#dbeafe,stroke:#2563eb,stroke-width:2px,color:#1e3a8a
    classDef good fill:#d1fae5,stroke:#059669,stroke-width:2px,color:#064e3b
    class A you
    class B,C test
    class D good
```

`commit` is a full commit id of the shop. The shop's Python packages are listed there too, each with its
SHA-256, and a file that differs is refused. Every version gets its own folder in `.shop/`, which is not
in git and can be deleted at any time.

Nothing is installed: Python imports the packages from their files. So a compiled part cannot load, and
a package like `markupsafe`, whose file is built for Linux, runs on its own Python code instead.
