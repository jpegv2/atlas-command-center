# Atlas Command Center

A local-first, lightweight content production dashboard for planning short-form videos from research through editing, review, publication and performance tracking.

## Atlas + Grok automatic collaboration (v3 prototype)

[Automatic collaboration setup](automatic/README.md) — a local Python backend and dashboard with bounded alternating API turns, an explicit live-call confirmation, a human review gate, source-linked approved memory, and estimated usage limits. A simulation mode tests the workflow without provider calls. Run it on your PC; GitHub hosts the source, not the live backend. This is shared contextual memory, not model-weight training. Real provider calls require your own separately billed API access. Optional [trusted local HTTPS on Windows](automatic/README.md#trusted-local-https-on-windows-optional) is available without exposing the server to the internet.

## Atlas + Grok manual collaboration (v2 prototype)

Open [the collaboration console](collaboration/index.html) to create a shared brief, take turns between Atlas (ChatGPT) and Grok, review real pasted responses, approve lessons, and keep an auditable local transcript. No API keys, automatic messages, or paid requests are needed. The standalone console does not directly connect or sync the assistants; you manually relay the prompts and actual replies. See [collaboration setup](collaboration/README.md).

## Features

- Research and production queue with editable creative briefs and scripts
- Review and approval workflow
- Manual post analytics and engagement tracking
- Copyable prompts for AI-assisted research, production and analysis
- Batch prompt generation with review before importing results
- Local browser storage and JSON backup/restore

## Quick start

Clone this repository or download `index.html`, then open it in a modern browser. No package installation, account, backend, or API credentials are required. For local development, from the repository root run `python -m http.server 8000 --bind 127.0.0.1` and open `http://localhost:8000`. The original dashboard remains available at the root; collaboration is at `/collaboration/`.

## Privacy and limitations

The original dashboard and manual console store data in the current browser, not synchronized to a server. The separate automatic console stores data in local SQLite. Keep regular backups. The original dashboard does not automatically publish content or connect to social media or AI services. The automatic console only connects to model APIs after explicit live configuration and per-run approval. AI handoff prompts are copied and pasted manually; review them before sharing. The bundled projects are fictional editing examples, and analytics are entered manually.

## Project status

Early public prototype. Feedback and improvements are welcome.
