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

## Trusted local HTTPS on Windows (optional)

Stop any existing Atlas server with Ctrl+C before beginning. Use the latest repository source, and install/update the requirements inside the virtual environment as above. This feature is for your own development PC only. It does not expose Atlas publicly.

### 1. Generate a new local certificate

```powershell
.\.venv\Scripts\python.exe -m pip install -r automatic/requirements.txt
.\.venv\Scripts\python.exe -m automatic.tls
```

The generator creates a unique root and a 365-day server certificate for localhost and 127.0.0.1. It stores the public root certificates and the leaf private key in the workspace's private `tls` subfolder, not the repository. The one-time CA signing key is never written to disk. The command does not alter Windows trust settings or contact a provider. An existing complete valid setup is reused; incomplete or expired setups fail rather than overwrite files.

### 2. Review and trust the generated public root

The next command changes the **current Windows user's trusted root certificate store**. Import only the certificate created by your own local generator; compare its thumbprint with the generator output, and approve Windows' certificate prompt if it matches. This is not a general-purpose public CA. Do not import unknown certificates or share the server private key.

```powershell
$root = Join-Path $HOME ".atlas-command-center\tls\atlas-local-root.cer"
([System.Security.Cryptography.X509Certificates.X509Certificate2]::new($root)).Thumbprint
Import-Certificate -FilePath $root -CertStoreLocation "Cert:\CurrentUser\Root" -Confirm
```

If you set a custom `ATLAS_DATA_DIR`, use that folder in place of the default. If Windows asks for administrator or organization approval you do not have, stop. Do not disable browser certificate checking or change machine-wide trust. Restart Brave if it cached an earlier warning.

### 3. Start in HTTPS simulation mode

```powershell
$env:ATLAS_ENABLE_LIVE = "0"
$env:ATLAS_HTTPS = "1"
.\.venv\Scripts\python.exe -m automatic.server
```

Type **https://localhost:8765** into the browser address bar. The application uses the HTTPS origin for request verification and still binds only to 127.0.0.1. It does not accept plaintext requests on the secure listener, follow forwarded-protocol headers, or fall back to HTTP if cert/key files are absent or invalid. A browser warning after setup means trust or certificate validation failed; stop and inspect the certificate rather than bypassing the warning.

The database stays in the same default workspace folder. HTTPS encrypts the browser-to-server connection; it does not encrypt the SQLite file at rest, authenticate other local processes, protect against malware on your PC, or make the service appropriate for public exposure.

### Removing or renewing HTTPS

Stop Atlas. Identify the exact old certificate by its thumbprint, then remove only that certificate from the current user's root store if you no longer want to trust it:

```powershell
$root = Join-Path $HOME ".atlas-command-center\tls\atlas-local-root.cer"
$thumb = ([System.Security.Cryptography.X509Certificates.X509Certificate2]::new($root)).Thumbprint
Get-Item "Cert:\CurrentUser\Root\$thumb"
Remove-Item "Cert:\CurrentUser\Root\$thumb" -Confirm
```

Do not remove unrelated certificates. To renew or repair an incomplete setup, first remove the matching old root if it was imported, then rename the old `tls` subfolder to a private backup name (do not move or delete the SQLite database). Repeat steps 1–3. To intentionally return to loopback HTTP, stop Atlas and set `ATLAS_HTTPS=0` before restarting.

## Optional live connection

1. Create API keys in your own accounts at https://platform.openai.com/ and https://console.x.ai/. Review current model availability, pricing, data handling and account spend controls before enabling. ChatGPT/Grok consumer subscriptions do not by themselves supply API credits.
2. Stop the simulation server. In the repository run:
   ```powershell
   .\.venv\Scripts\python.exe -m automatic.configure
   ```
   For a conservative first test, before launching set the following environment variables:
   ```powershell
   $env:ATLAS_HTTPS = "1" # If you completed the local TLS setup
   $env:ATLAS_MAX_DAILY_REQUESTS = "4"
   $env:ATLAS_MAX_RUN_ESTIMATE_USD = "0.05"
   $env:ATLAS_MAX_DAILY_ESTIMATE_USD = "0.10"
   $env:ATLAS_MAX_OUTPUT_TOKENS = "1000"
   ```
   Then run the interactive launcher above. Confirm your actual portal credits, model prices and provider spend controls before enabling.
3. Type ENABLE only if you want live capability. The launcher prompts for each hidden API key, exact model ID and current input/output USD per million tokens. Nothing is written to a key file. Do not paste keys into a chat or commit them to GitHub.
4. Open the dashboard (https://localhost:8765 if HTTPS is configured, otherwise http://localhost:8765), create a fresh discussion, select Live, choose 2 replies initially, and check the explicit authorization box. Every round needs your confirmation and stops at a review gate. Live requests transmit the brief, recent model replies, and optionally relevant approved lessons to both providers. Do not enter private data you cannot share with both services.

The standard server does not enable live mode unless `ATLAS_ENABLE_LIVE=1` and both providers have valid-looking configuration. The currently documented starter models gpt-6.1-terra and grok-4.3 use low reasoning effort to preserve reply space; other IDs use provider defaults. Model availability, keys and prices are not validated until a live request; the app does not send automatic probe requests. Setting `store:false` is not a guarantee of zero retention; consult provider policies.

## How learning works

The mediator alternates OpenAI and xAI requests, includes recent responses as untrusted context, and retrieves up to five user-approved lessons via local lexical similarity. Lessons remain discussion-specific unless explicitly marked shareable. Each saved lesson has a source reply. No simulated output can become live memory, and mock/live modes cannot share a discussion. You can remove a lesson from future retrieval. Deleting a lesson does not retract previously transmitted content. The format rubric measures section coverage, not truth. Verify evidence yourself.

## Local safeguards

- Listens only on 127.0.0.1. Host, origin, CSRF and content-security checks protect the local UI from normal cross-origin browser requests. This is not a multi-user authentication system. Do not expose it through a tunnel, proxy or public host.
- SQLite workspace defaults to `~/.atlas-command-center/workspace.sqlite3`; it is not encrypted at rest. Protect your device and backups. `ATLAS_DATA_DIR` can select a separate private folder. Only one launcher instance may use a folder at a time.
- API endpoints are fixed at `https://api.openai.com/v1/responses` and `https://api.grok.com/v1/responses`. No external tools, browsing, publishing, purchases or terminal execution are provided to the models. No automatic retries. Interrupted requests may have been billed.
- Defaults: 8 live requests per UTC day; 2/4/6 replies per run; up to 1,000 output tokens; $0.25 estimated reserve per run and $1 estimated reserve per day. Estimates use byte-based input allowance and user-entered rates, not provider invoices. Model-specific charges, price changes, reasoning tokens and billing differences may exceed estimates. Keep separate provider-side limits or prepaid controls where available. Do not treat the local ceilings as guarantees.
- Optional environment settings: `ATLAS_HTTPS`, `ATLAS_MAX_DAILY_REQUESTS`, `ATLAS_MAX_RUN_ESTIMATE_USD`, `ATLAS_MAX_DAILY_ESTIMATE_USD`, `ATLAS_MAX_OUTPUT_TOKENS`, `ATLAS_DATA_DIR`, `ATLAS_PORT`. For manually configured live mode use `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_INPUT_USD_PER_MTOK`, `OPENAI_OUTPUT_USD_PER_MTOK`, and matching `XAI_*` variables. Never publish your environment or logs.
- Export backup downloads a private JSON snapshot including transcripts, decisions, memory and ledger. No provider keys or environment variables are included. Keep exports private. Import/restore UI is not yet implemented.

## Development

```powershell
.\.venv\Scripts\python.exe -m unittest automatic.test_engine automatic.test_tls -v
```

The automated tests use mock fixtures, temporary databases and injected fake HTTP responses; no real paid provider calls are made. Actual live provider access requires your own account, valid model IDs and credentials. The desktop UI is served by the local backend; not suitable for GitHub Pages hosting. Python performs orchestration; your RTX GPU is not required for cloud inference.
