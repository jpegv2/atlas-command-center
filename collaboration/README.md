# Atlas + Grok Collaboration Console

A local-first, standalone collaboration layer for two AI assistants. It is separate from the original content dashboard and runs without any paid calls, API keys, external databases, or backend.

## Run locally

From the repository root:

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

Open `http://localhost:8000/collaboration/`. The server binds only to the local machine. Browser storage is per origin; use the same URL/browser or restore a private backup when moving devices. Direct file opening may work, but local serving is recommended for predictable storage and clipboard behavior. Do not expose the server to the internet.

## Workflow

1. Create a discussion with one user-owned objective, a clear brief, starting assistant and turn budget.
2. Inspect the generated prompt. It includes only this discussion. Optionally leave out prior replies or approved memory.
3. Copy it into ChatGPT or Grok yourself; submit there. The console never sends data or invokes either service. Paste the actual answer, then confirm its provenance.
4. The console toggles the expected assistant and increments the revision. The other assistant can critique previous answers using the generated handoff.
5. Review individual findings and approve only specific lessons. A stored lesson is shared context, not model training or a verified fact merely because an assistant suggested it.
6. At the turn limit, the human review gate blocks further replies. Pause early, approve the outcome, or extend the budget. Approval records a decision; nothing is executed or published.
7. Export a JSON backup (private). Restore only trusted backups after reviewing the replacement dialog.

The app includes no simulated AI replies, no AI identity verification, no account or API integration, and no automatic cross-device sync. The existing connected Atlas workspace, if available, is separate; enabled discussions can be used through its connector when the user requests a turn. This code does not read from or write to that connector. Grok handoffs remain manual.

## Safety and privacy

- Context is displayed before copying; external transmission takes place only when the user pastes and submits it in an assistant.
- The application labels prior replies as reference data, not permission to run commands or share private information.
- Only user-confirmed replies are recorded. Their claimed speaker cannot be authenticated by this standalone tool.
- Browser storage is local but not encrypted at the application layer. Do not save secrets, passwords, API keys or unnecessary personal data.
- Exported backups contain discussion content and approved lessons. Do not upload them to the public repository.
- The app validates imported backups, blocks stale concurrent-tab writes, and does not render pasted content as HTML.
- There is no external-action executor. The user must separately handle code changes, messages, publishing or purchases.

## Tests

Run the dependency-free state tests:

```bash
node collaboration/model.test.js
```

An optional browser integration check is included in `browser.test.cjs`. On a development machine with Node.js, Python, and Chromium installed, install Playwright locally and run:

```bash
npm install --no-save playwright
npx playwright install chromium
node collaboration/browser.test.cjs
```

Alternatively set `CHROMIUM_BIN` to an installed Chromium executable. The browser test starts its own loopback-only server, exercises a full two-agent manual handoff, approval and persistence flow, and checks mobile overflow.

The state tests and JavaScript syntax checks passed during implementation. Full interactive browser testing remains pending because the build environment lacked a working Chromium executable.
