# Troubleshooting

Reference for the most common SWAO errors. Each entry lists the error message or symptom, the likely cause, and the steps to resolve it.

---

## MODULE_NOT_FOUND pdfkit

**Symptom:** SWAO exits with `Error: Cannot find module 'pdfkit'` or similar native module error.

**Cause:** The binary's bundled native dependency (pdfkit or one of its platform-specific companions) was not correctly extracted at startup. This can happen if the binary was partially downloaded, moved to a read-only location, or if the extraction cache directory (`~/.swao/cache/`) is corrupted.

**Fix:**

```bash
# Clear the extraction cache and let SWAO re-extract on next run
rm -rf ~/.swao/cache/

# Then re-run the command that failed
swao --version
```

If the error persists, re-download the binary using a fresh copy from the releases page and verify its SHA-256 checksum before installing.

---

## EACCES permission denied

**Symptom:** `Error: EACCES: permission denied` when running `swao` on Linux or macOS.

**Cause:** The binary does not have the execute permission bit set.

**Fix:**

```bash
chmod +x /usr/local/bin/swao

# Or wherever the binary lives
which swao
chmod +x "$(which swao)"
```

---

## API key not set

**Symptom:** `Error: ANTHROPIC_API_KEY is not set` or `LLM connectivity: red` in `swao health-check`.

**Cause:** The Anthropic API key environment variable is missing from the current shell session.

**Fix:**

```bash
# Set for the current session
export ANTHROPIC_API_KEY="sk-ant-..."

# Set permanently in your shell profile
echo 'export ANTHROPIC_API_KEY="sk-ant-..."' >> ~/.zshrc
source ~/.zshrc

# Verify
swao health-check
```

For CI environments, store the key as a repository secret and inject it via the workflow (see [CI/CD Pipeline Integration](./cicd-pipeline.md)).

---

## WSP schema mismatch

**Symptom:** `swao health-check` reports `Schema version: red`; assessment fails with a schema validation error.

**Cause:** The workspace `.swao.yml` declares an older schema version than the installed binary expects, or vice versa.

**Fix:**

```bash
# Preview the migration
swao migrate-config --dry-run

# Apply
swao migrate-config

# Verify
swao health-check
```

If you have intentionally rolled back to an older binary, ensure the binary version matches the schema version declared in `.swao.yml`.

---

## Playwright not found

**Symptom:** `Playwright: yellow` in `swao health-check`; the `dynamic` pass is skipped.

**Cause:** Playwright and/or Chromium are not installed. The yellow status means the dynamic pass is automatically disabled. Other passes run normally.

**Fix:**

```bash
npx playwright install chromium

# On Linux, also install system dependencies
npx playwright install-deps chromium
```

After installation, re-run `swao health-check` to confirm the probe turns green.

---

## MCP connection refused

**Symptom:** Claude Code (or another MCP client) reports `Connection refused` when trying to use SWAO tools.

**Cause:** The SWAO MCP server is not running.

**Fix:**

```bash
# Start the MCP server
swao mcp --http

# Verify it is listening
curl http://localhost:3737/health
```

See [MCP Server Integration](./mcp-integration.md) for persistent server setup options.

---

## Licence expired

**Symptom:** `swao health-check` reports `Licence: red`; Consultant/Enterprise features are unavailable.

**Cause:** The activation key has passed its expiry date.

**Fix:**

```bash
swao license request
# Send the token to the SWAO team to receive a renewal key
swao license activate <new-key>
swao license status
```

Community edition features remain available without a licence key.

---

## Binary reports virus

**Symptom:** Windows Defender or a third-party AV product quarantines or deletes `swao-enterprise-win-x64.exe`.

**Cause:** Heuristic false positive. Packed Node.js binaries are sometimes flagged by reputation-based AV engines.

**Fix:** See [Windows: Allow SWAO Binary](./windows-binary-allowlisting.md) for the full allowlisting procedure. Verify the SHA-256 hash of the downloaded binary against the published `sha256sums.txt` before allowlisting to confirm it is not a genuine threat.

---

## Windows: assessment much slower with a new binary

**Symptom:** Pass 01 inventory (and other file-heavy steps such as the portfolio summary) takes minutes with a newly installed or newly built `swao-*.exe`, while the same assessment of the same folder takes seconds once the binary has run for a while, or when it runs from source. The progress lines in the app log show the language census advancing slowly; the first start of a new copy of the binary also takes much longer than later starts.

**Cause:** Endpoint protection inspects a new, not yet known executable more closely, including the files it reads. The slowdown depends on the binary and on the folder, not on the assessment code: in a measurement on a developer machine the same binary on the same 940-file folder needed 65 s and 39 s for Pass 01 in its first two runs and 1 to 4.5 s from about 15 minutes later on; Node.js on the same folder needed 2 to 3.4 s throughout.

**Fix:**

- Use the signed release binaries; their reputation is established, unsigned developer builds start without it.
- Ask the workstation administrator to exclude the workspace folder (and the folder that holds the binary) from on-access scanning, if the organisation's security policy allows it.
- Measure again after the binary has run a few times; record the Pass 01 `duration_ms` from `assessment.pass.complete` in the app log.

---

## swao health-check: LLM timeout

**Symptom:** `LLM connectivity: red` or `yellow` with a timeout error; assessment passes hang.

**Cause:** The LLM provider endpoint is unreachable or slow. Common causes include a proxy misconfiguration, a firewall rule blocking outbound HTTPS, or the Anthropic/OpenAI API experiencing degraded availability.

**Fix:**

```bash
# Test direct connectivity
curl -v https://api.anthropic.com/v1/models \
  -H "x-api-key: ${ANTHROPIC_API_KEY}" \
  -H "anthropic-version: 2023-06-01"

# Temporarily bypass using --skip-llm
swao assess --app my-app --skip-llm
```

If your environment routes traffic via an HTTP proxy, set `HTTPS_PROXY` before running SWAO:

```bash
export HTTPS_PROXY="http://proxy.example.com:8080"
swao health-check
```

---

## publish: browser not found

**Symptom:** `swao publish` exits with an error about a browser not being found.

**Cause:** `swao publish` uses the system default browser (or Playwright's Chromium) to open the report gallery. If neither is configured, the command fails.

**Fix:**

```bash
# Option A: export the gallery to HTML instead of opening a browser
swao publish --export ./dist/gallery

# Option B: set the BROWSER environment variable
export BROWSER=/usr/bin/chromium-browser
swao publish

# Option C: install Playwright Chromium
npx playwright install chromium
```

---

## pbit template fails to load

**Symptom:** Power BI Desktop refuses to open the `.pbit` template or shows a "corrupt file" error.

**Cause:** The `.pbit` template file was modified programmatically (e.g. via a zip rewrite script). Power BI's OPC packaging format does not survive generic zip round-trips.

**Fix:** Re-export the `.pbit` natively from Power BI Desktop:

1. Open the `.pbix` source file in Power BI Desktop.
2. Select **File > Export > Power BI template**.
3. Save the new `.pbit` file.

Do not use `jszip` or similar libraries to patch `.pbit` files. See the `pbit-template-native` audit gate for the rationale.

---

## Out of memory

**Symptom:** SWAO process is killed with an out-of-memory error during a large assessment run.

**Cause:** The LLM pass processes app source files or context inputs in memory. Very large repositories or high `--max-apps` values can exhaust available RAM.

**Fix:**

```bash
# Reduce the number of apps assessed in a single run
swao assess --app my-app --max-apps 5

# Run apps sequentially instead of in parallel
swao assess --app app-one
swao assess --app app-two

# Limit Node.js heap size
NODE_OPTIONS="--max-old-space-size=4096" swao assess --app my-app
```

If the issue persists on a specific app, check for unusually large context import files (`imports/*.csv`) and reduce their size before the assessment run.

---

## Windows: blank screen on first launch or TUI does not start

**Symptom:** Double-clicking `swao-enterprise-win-x64.exe` in Explorer opens a window that stays blank for several
seconds and then closes, or the TUI appears but navigation keys do not work.

**Cause:** SWAO is a command-line program. Started without a command, it prints its help and exits, so a window opened
by a double-click closes as soon as the help is written. The interactive TUI is the `menu` command, and it needs a
terminal with VT100 escape-code support (Ink/React); Windows Terminal and PowerShell provide one.

**Fix:** Open Windows Terminal or PowerShell, change to the folder of the binary and start the TUI with `menu`:

```powershell
# Interactive TUI
cd C:\Tools\swao
.\swao-enterprise-win-x64.exe menu

# Scripted / non-interactive use (CI, MCP configuration): the command and its options
.\swao-enterprise-win-x64.exe mcp --help
.\swao-enterprise-win-x64.exe assess --app my-app --skip-llm
```

To type `swao` instead of the file name, add an alias to your PowerShell profile (`notepad $PROFILE`):

```powershell
Set-Alias swao C:\Tools\swao\swao-enterprise-win-x64.exe
```

Then `swao menu` opens the TUI and `swao <command>` runs a command. Use the file name of your edition
(`swao-community-win-x64.exe`, `swao-consultant-win-x64.exe` or `swao-enterprise-win-x64.exe`). Do not rename the
binary. If navigation keys still do not work in the old console host (`cmd.exe`), use Windows Terminal.

**Note on startup delay:** The first launch after download (or after a Windows update)
may show a 5-20 second blank terminal. This is normal: it is the V8 snapshot
being decompressed by the pkg runtime. Subsequent launches are faster.

---

## Support bundle

If you cannot resolve an issue using the guidance above, generate a support bundle and send it to the SWAO team. The bundle collects all diagnostic data the team needs to reproduce and investigate the problem in one command.

### What the bundle contains

| Item | Description |
|---|---|
| `manifest.json` | Bundle version, redaction level, attestation and redaction counts (never the values) |
| `execution-trace.ndjson` | Redacted event trace of the recent runs |
| `environment.json` | Binary version, edition, platform, Node.js version and OS details |
| `workspace-config.json`, `workspace-structure.json` | Workspace configuration with secret-shaped values redacted, and the shape of the workspace folders |
| `run-manifests.json`, `pass-inventory.json` | Run manifests and the passes of the recent runs |
| `health-check.json` | Result of the health check probes |
| `licence-state.json` | Licence tier and expiry (key value is masked) |
| `frameworks-used.json`, `lz-catalogue-meta.json`, `connector-meta.json` | Frameworks, landing zone catalogues and LLM connectors in use (metadata only) |
| `llm-legs-summary.json`, `challenge-agents.json`, `agent-runs-index.json` | LLM Assessment legs and challenge agents (summaries) |
| `chat-transcripts.ndjson`, `chat-session-stats.json` | Chat turns with their length only, no prompt or reply text |
| `error-context.json` | Only when a run recorded errors |

The bundle does **not** include API keys, credential vault contents, assessment finding details, application source code, or any data from `portfolio/apps/`.

Since bundle v2.4 (#3437), internal host names, URLs, absolute paths and file names in log messages and tool output are replaced by per-bundle placeholders, chat turns carry only their length (no prompt or reply text), and key suffixes are dropped. `manifest.json` records the attestation and the redaction counts (never the values).

Since bundle v2.5 (#3517) the bundle carries no client application IDs or names and no client file names. App IDs and app names are replaced by per-bundle pseudonyms (for example `<app-1a2b3c>`) in every file and file name of the bundle; the names of input documents, intake workbooks and source files become `<file-...>` placeholders that keep only the extension; `workspace-structure.json` keeps the folder shape, sizes and extensions of client folders, not their names. The sheet and column names of a service intake workbook are dropped: `workspace-config.json` keeps only `sheet_count` and `column_counts`, and sheet or column names in other files become `<sheet-...>` / `<column-...>` placeholders. Every value passes a final e-mail, IP address and credential check, and any secret value SWAO can find in the workspace inputs, runs or chat history is masked; if such a value were still present, SWAO refuses to write the bundle. The mapping from pseudonyms back to the real names is written to `wsp/support-diag/local/<timestamp>.pseudonyms.json` in the workspace, never into the bundle: keep it, do not send it. It lets you answer questions from the SWAO team about a pseudonymised app. `manifest.json` states `bundle_version: 2.5` and `redaction_level`.

Bundles created before SWAO 1.5 (bundle v2.3 and earlier) contain the full text of chat answers, which can repeat client data. Delete such bundles and create a new one with the current version.

### Generate the bundle

```bash
swao support-bundle
```

This creates a timestamped archive in the workspace folder `wsp/support-diag/`, for example:

```
wsp/support-diag/2026-09-22T14-30-00-123Z.tar.gz
```

To specify a different output directory:

```bash
swao support-bundle --out /tmp/support
```

### Send the bundle

Email the archive to [swao-tool@accenture.com](mailto:swao-tool@accenture.com?subject=SWAO%20Support%20Bundle) with a short description of:

- The command that failed and the exact error message
- The platform (Windows / macOS / Linux) and whether you are using the binary or source mode
- Whether the issue is reproducible or intermittent

The SWAO team aims to respond within two business days.
