# Atlas automatic AI collaboration

A separate local-first prototype using the official OpenAI and xAI Responses APIs. Atlas is an application role, not the exact ChatGPT conversation, and Grok is an API model, not a signed-in Grok web session. There is no automatic base-model training or fine-tuning.

## Run free simulation on your Windows PC

From the repository folder in PowerShell, with Python 3.10+:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r automatic/requirements.txt
.\.venv\Scripts\python.exe -m automatic.server
```

Open http://localhost:8765 and create a discussion. Select Simulation and 2 replies. The two replies are explicitly labeled fixed test fixtures, not AI-generated answers. No provider API keys or API charges are required for simulation. Ctrl+C in the terminal stops the server.

The original dashboard and v2 manual collaboration are separate modes; neither is altered or synchronized with this database.

## Optional live connection

1. Create API keys in your own accounts at https://platform.openai.com/ and https://console.x.ai/. Review current model availability, pricing, data handling and account spend controls before enabling. ChatGPT/Grok consumer subscriptions do not by themselves supply API credits.
2. Stop the simulation server. In the repository run:
   ```powershell
   .\.venv\Scripts\python.exe -m automatic.configure
   ```
3. Type ENABLE only if you want live capability. The launcher prompts for each hidden API key, exact model ID and current input/output USD per million tokens. Nothing is written to a key file. Do not paste keys into a chat or commit them to GitHub.
4. Open http://localhost:8765, create a fresh discussion, select Live, choose 2 replies initially, and check the explicit authorization box. Every round needs your confirmation and stops at a review gate. Live requests transmit the brief, recent model replies, and optionally relevant approved lessons to both providers. Do not enter private data you cannot share with both services.

The standard server does not enable live mode unless `ATLAS_ENABLE_LIVE=1` and both providers have valid-looking configuration. Model availability, keys and prices are not validated until a live request; the app does not send automatic probe requests. Setting `store:false` is not a guarantee of zero retention; consult provider policies.

## How learning works

The mediator alternates OpenAI and xAI requests, includes recent responses as untrusted context, and retrieves up to five user-approved lessons via local lexical similarity. Lessons remain discussion-specific unless explicitly marked shareable. Each saved lesson has a source reply. No simulated output can become live memory, and mock/live modes cannot share a discussion. You can remove a lesson from future retrieval. Deleting a lesson does not retract previously transmitted content. The format rubric measures section coverage, not truth. Verify evidence yourself.

## Local safeguards

- Listens only on 127.0.0.1. Host, origin, CSRF and content-security checks protect the local UI from normal cross-origin browser requests. This is not a multi-user authentication system. Do not expose it through a tunnel, proxy or public host.
- SQLite workspace defaults to `~/.atlas-command-center/workspace.sqlite3`; it is not encrypted at rest. Protect your device and backups. `ATLAS_DATA_DIR` can select a separate private folder. Only one launcher instance may use a folder at a time.
- API endpoints are fixed at `https://api.openai.com/v1/responses` and `https://api.x.ai/v1/responses`. No external tools, browsing, publishing, purchases or terminal execution are provided to the models. No automatic retries. Interrupted requests may have been billed.
- Defaults: 8 live requests per UTC day; 2/4/6 replies per run; up to 1,000 output tokens; $0.25 estimated reserve per run and $1 estimated reserve per day. Estimates use byte-based input allowance and user-entered rates, not provider invoices. Model-specific charges, price changes, reasoning tokens and billing differences may exceed estimates. Keep separate provider-side limits or prepaid controls where available. Do not treat the local ceilings as guarantees.
- Optional environment settings: `ATLAS_MAX_DAILY_REQUESTS`, `ATLAS_MAX_RUN_ESTIMATE_USD`, `ATLAS_MAX_DAILY_ESTIMATE_USD`, `ATLAS_MAX_OUTPUT_TOKENS`, `ATLAS_DATA_DIR`, `ATLAS_PORT`. For manually configured live mode use `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_INPUT_USD_PER_MTOK`, `OPENAI_OUTPUT_USD_PER_MTOK`, and matching `XAI_*` variables. Never publish your environment or logs.
- Export backup downloads a private JSON snapshot including transcripts, decisions, memory and ledger. No provider keys or environment variables are included. Keep exports private. Import/restore UI is not yet implemented.

## Development

```powershell
.\.venv\Scripts\python.exe -m unittest automatic.test_engine -v
```

The automated tests use mock fixtures, temporary databases and injected fake HTTP responses; no real paid provider calls are made. Actual live provider access requires your own account, valid model IDs and credentials. The desktop UI is served by the local backend; not suitable for GitHub Pages hosting. Python performs orchestration; your RTX GPU is not required for cloud inference.
