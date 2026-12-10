# SWAO - Quick Start

**Read time:** 5 minutes. **Install to first assessment:** about 15 minutes.

SWAO is a sovereign workload assessment platform. Given a cloud application, it
produces: an audit-grade assessment report, a PowerBI dashboard, an HTML publication,
and a 7R migration verdict - with full traceability on every signal and compliance verdict.

<iframe
  width="100%"
  style="aspect-ratio: 16/9; border: none; border-radius: 8px;"
  src="https://www.youtube.com/embed/WFH7jiuhMj4"
  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
  allowfullscreen>
</iframe>

---

## Prerequisites

- Windows / macOS / Linux (no runtime required - pre-built binary)
- A workload to assess (your own repo, or the example workspace bundled with SWAO)
- Optional: **Anthropic API key** for real-LLM analysis. Without it, use `--skip-llm`
  for deterministic offline output.
- Optional: **PowerBI Desktop** (Windows only) to open the resulting dashboard.

---

## Install

Download the binary for your platform from the [SWAO Releases page](https://github.com/Accenture/SWAO/releases/latest):

| Platform | File |
|---|---|
| Windows x64 | `swao-community-win-x64.exe` |
| macOS Apple Silicon | `swao-community-macos-arm64` |
| macOS Intel | `swao-community-macos-x64` |
| Linux x64 | `swao-community-linux-x64` |

```bash
# macOS / Linux -- make executable and put on PATH
chmod +x swao-community-linux-x64
mv swao-community-linux-x64 /usr/local/bin/swao
```

Verify:

```bash
swao --version
# SWAO, Sovereign Workload Assessment and Onboarding v1.8.0 (Community)
```

---

## First assessment - via the guided interface

Run `swao menu` to open the terminal user interface (`swao` without a command prints the help):

```bash
swao menu
```

The main menu appears:

```
  1  Workspace Setup       init + LLM + credentials wizard
  2  Health Check          licence, LLM, tools and inputs ready
  3  Run Assessment        Application / Service Portfolio / Landing Zone Catalog / LLM
  4  Generate Report       text and PDF report of a run
  5  Publish HTML          HTML publications of assessment runs (Consultant)
  6  Export BI             PowerBI (Application Assessment only)
  7  Portfolio Operations  multi-app aggregate (Enterprise)
  8  Generate TF Modules   Terraform modules for the landing zone (Enterprise, coming soon)
  9  Tools                 lenses / licence / credentials / help
  0  Exit
```

Use the arrow keys or type the number to navigate.

> See also: [Sample Gallery - TUI Main Menu](/samples/#sample-10)

### Step 1: Workspace Setup

Select **1. Workspace Setup**. The wizard has a generic part and one short setup per assessment type:

1. **Workspace** - engagement name, client code, owner, and workspace directory (e.g. `my-engagement`).
2. **LLM provider** - Anthropic Claude, OpenAI, Amazon Bedrock Gateway, a local Ollama model, or a stub for
   offline testing.
3. **Credentials** - the API key for the chosen provider.
4. The optional **MCP Client** step and a **health check** of the generic configuration.
5. **Which assessments will you run?** - tick the assessment types you need, for this guide
   **Application Assessment**. Each chosen type gets its own short setup (for the Application Assessment: the
   first app, source access, Playwright, test code and tools), a health check that covers only that type,
   and a **Ready** summary.

You can set up another assessment type later from the same menu entry. See [Workspace Setup](/workspace-setup)
for the steps of every type.

New workspaces contain four demo frameworks. Copy more into `wsp/inputs/catalogs/community/` at any time from
[GitHub](https://github.com/Accenture/SWAO/tree/main/community-frameworks) (`swao framework list` lists the workspace frameworks); you choose the frameworks
for each app when you run the assessment.

The wizard creates the workspace folder and configuration on disk. No further setup needed.

### Step 2: Health Check

Select **2. Health Check** from the main menu. The pre-flight probes
run (26 in the current release; with `swao health-check --type <type>` only the probes of one assessment type) and each reports `ok` or a specific action to take. Among them:

| Probe | What it checks |
|---|---|
| Licence | Edition detected and valid |
| Playwright | Dynamic analysis readiness |
| MCP | Model Context Protocol configuration |
| Compliance catalogues | Framework files present and consistent |
| Import templates | Ingestion folder structure |
| Traceability | Audit-grade signal fields enabled |
| BI export bundle | Previous export integrity |

All probes green means you are ready to assess.

### Step 3: Run Assessment

<iframe
  width="100%"
  style="aspect-ratio: 16/9; border: none; border-radius: 8px;"
  src="https://www.youtube.com/embed/_7fUUIq7XH4"
  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
  allowfullscreen>
</iframe>

Select **3. Run Assessment** from the main menu. Choose **Application Assessment** (the
full source-code pipeline), then the app, the frameworks, the passes and optionally the target
landing zones. The last step, **Review**, shows your choices and the estimated LLM cost; only its
Enter (`Enter start the run`) starts the run. SWAO then runs automatically - a live progress bar
shows each pass. See [Application Assessment](/assessment/application#step-by-step-tui).

Typical duration and cost:

| Workload size | Duration (real Anthropic) | Cost (real Anthropic) |
|---|---|---|
| Small (<100 files) | ~30 sec | ~$0.02 |
| Medium (~1,000 files) | 3-5 min | ~$0.10 |
| Large (~10,000 files) | 10-15 min | ~$0.50 |

Anthropic prompt-caching makes re-runs effectively free: a 3-month engagement running
SWAO weekly costs single-digit dollars in tokens.

### Step 4: View your results

When the assessment finishes, open the HTML publication:

```
wsp/publications/latest/index.html
```

The publication includes an executive summary, full signal trace, compliance table,
and auditor view - all in a single self-contained file you can email or use offline.

---

## See the PowerBI dashboard

If you have PowerBI Desktop, the `.pbit` template is in your workspace:

```
wsp/templates/powerbi/swao-report.pbit
```

Open it in PowerBI Desktop. When prompted for `SWAOExportPath`, paste the path to
the `star/` folder inside your latest export:

```
C:\my-engagement\apps\my-app\wsp\exports\2026-05-11T12-00-00\star
```

Click **Load**. Six pages render: Overview, Compliance, Signals, Risks, Auditor, Run Stats.

For portfolio assessments (multiple apps), use `swao-portfolio.pbit` with parameter
`SWAOPortfolioExportPath`. See the [Export BI runbook](/export-bi) for
multi-bundle workflows.

No PowerBI? Open `wsp/exports/<ts>/xlsx/swao-export.xlsx` in Excel for the same data
in an 18-sheet workbook.

---

## What you have produced

After the steps above, your workspace holds:

```
wsp/
+-- runs/<timestamp>/
|   +-- passes/01-inv.yaml ... 14-evidence.yaml
|   +-- run-manifest.json    LLM provider, cost, schema version
+-- exports/<timestamp>/
|   +-- star/                17 CSVs (star schema, UTF-8 BOM)
|   +-- ndjson/              17 mirror files for ETL pipelines
|   +-- xlsx/swao-export.xlsx
|   +-- manifest.yaml        SHA-256 + row counts per file
+-- publications/latest/
|   +-- index.html           self-contained HTML report
+-- reports/auditor.md       Markdown audit report
```

Every signal carries: **outcome**, **derivation**, **false_positive_considered**,
**assessor** (rule_engine or llm), and **assessed_at** (ISO timestamp).

---

## Alternatively: via the command line

The same steps can be run directly from the terminal:

```bash
# 1. Create workspace
swao init --name my-app

# 2. Set LLM key
swao credential set anthropic-api-key <your-api-key>

# 3. Copy a compliance framework into the workspace and select it
#    (copy the gdpr folder from github.com/Accenture/SWAO/tree/main/community-frameworks
#    into wsp/inputs/catalogs/community/gdpr/)
swao regime-select --app my-app --regimes GDPR

# 4. Pre-flight check
swao health-check

# 5. Assess + export
swao assess --app my-app
swao export --app my-app --formats csv,ndjson,xlsx
```

---

## Next steps

| You want to | Read |
|---|---|
| Re-run with a new export in PowerBI | [Export BI runbook](/export-bi) |
| Add a community framework | Copy a framework folder from [GitHub](https://github.com/Accenture/SWAO/tree/main/community-frameworks) into `wsp/inputs/catalogs/community/<folder>/` |
| Run a portfolio assessment | `swao export --portfolio` (Consultant/Enterprise tier) |
| Connect Claude AI via MCP | [How it works - MCP](/how-it-works) |
| Share findings with a client | Open `wsp/publications/latest/index.html` |

---

## Help

```bash
swao --help
swao <command> --help
swao health-check
```

SWAO is **file-only on disk** - no telemetry, no hosted endpoint, no call-home.
Your source code never leaves your machine.
