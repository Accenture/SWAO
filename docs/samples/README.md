<!--
// =======================================================================
//
//                          S  W  A  O
//
//     Sovereign Workload Assessment and Onboarding
//     Sample Workspaces
//
//     Community Edition  -  Apache 2.0
//
//     Website       :  https://steady-echo-yp4z.here.now/
//     Technical Docs:  https://accenture.github.io/SWAO/en/
//     Source Code   :  https://github.com/Accenture/SWAO
//
// =======================================================================
-->
# SWAO Sample Gallery

Screenshots from real assessment runs, covering the CLI, Power BI reports, the terminal
interface, and the Claude Desktop MCP connector. The screenshots were captured with earlier SWAO
versions (from v1.1.0) against live workspaces, so some screens look different in the current
release. The [HTML publications](#html-publications) at the end of the page are from SWAO 1.7.0.

Live published HTML reports from SWAO runs are available at the
[SWAO here.now demo site](https://steady-echo-yp4z.here.now/).

---

## CLI

### `swao init`: workspace scaffolding {#sample-01}

![swao init output alongside the created workspace folder](./01-cli-init.png)

A `swao init --name <app-id>` run with the Windows Explorer split view alongside. The command
installs the GDPR community framework into `wsp/inputs/catalogs/community`, scaffolds the
Power BI `.pbit` templates into `wsp/templates/powerbi`, and creates the app ingestion folder
under `apps/<app-id>/ingestion`. The right pane shows the resulting workspace: three items
ready: `ingestion/`, `wsp/`, and `.swao.yml`.

**One command, portfolio-ready.** No manual folder creation or template hunting.

---

### `swao health-check`: all seven probes {#sample-02}

![swao health-check with all seven probes passing](./02-cli-doctor.png)

Output of `swao health-check` against a fully-configured Enterprise workspace. All seven probes
report their status:

| Probe | Result |
|---|---|
| License | ok: Enterprise, 56/2000 used |
| Playwright / Chromium | ok: Chromium build-1223 |
| SWAO-MCP | ok: server configured |
| Compliance catalogues | ok: GDPR community framework, 53 controls, no integrity issues |
| Import templates | ok: 3 templates registered |
| Traceability | ok: 1 app meets targets |
| BI export | ok: 21 files, all rows and hashes match |
| Scope | INFO: awaiting Pass 13 run |
| Prerequisites | INFO: ssh not on PATH (HTTPS clone still works) |
| VCS auth | ok: 1 of 3 apps authenticated |
| Audit ingestion | INFO: no audit workspace configured |

Machine fingerprint shown at the bottom, used when requesting a licence key.

---

### `swao assess`: multi-pass pipeline streaming {#sample-03}

![swao assess streaming passes for sovereign-health](./03-cli-assess-anthropic.png)

`swao assess --app sovereign-health` streaming in real time. Passes 01 (inventory), 02
(state analysis), 03 (data classification) and 04 (context ingestion) are visible, each
emitting a signal count and wall-clock time on completion. The CTX warnings show the
assessment engine probing for optional context files (architecture review, compliance
policy, workshop notes) that are not present in this workspace. The pass continues
and the signals that can be derived from source code alone are still emitted.

**The multi-pass pipeline is the heart of SWAO.** Three passes invoke the LLM; everything
else is deterministic static analysis.

---

## Power BI reports

### Application Dashboard: overview page {#sample-04}

![Power BI Application Report dashboard page](./04-powerbi-dashboard-overview.png)

The single-app Power BI report opened against a real assessment bundle. The header row shows
engagement metadata, the SWAO branding block, and the assessment timestamp. Below: a
**Total Signals by outcome** donut chart, a **Controls With Gap by Regime ID** bar chart
showing which compliance regimes have the most open gaps, and summary cards for Rationale
Coverage and FP Consideration Rate. The lower table exposes the per-signal rationale text
that drives every verdict: this is what makes findings auditor-defensible.

**First page a consultant opens with a customer.** Signals, gaps, and rationale in one view.

---

### Compliance matrix: control-by-control status {#sample-05}

![Power BI Compliance page with GDPR control matrix](./05-powerbi-compliance-matrix.png)

The Compliance page with the full GDPR control matrix. Top cards show: **5 controls
Satisfied**, **15 controls With Gap**, **1 Informational**. The main table lists every
GDPR control by ID with its severity and verdict (SATISFIED / PARTIAL / UNKNOWN). The
Supporting Evidence panel on the right links each verdict to the source signals and
evidence URLs that produced it.

**Auditor-grade traceability.** Every cell drills down to the evidence that justified it.

---

### Risks page: risk register with scoring {#sample-06}

![Power BI Risks page with risk register and charts](./06-powerbi-risks.png)

The Risks page with three panels. The **risk register table** at the top shows each risk
entry with likelihood, impact, a full trigger description, and a mitigation action. The
top entry (RR-001, score 6) identifies PII fields stored without encryption at the database
layer. The **Risk Score by risk\_id** horizontal bar chart ranks all risks by score, colour-coded
red/orange/green. The **Count of risk\_id by category** donut breaks the register by domain:
application (60%), business\_processes (20%), infrastructure\_platform (13%), enablement (7%).

**Risk register that auditors recognise.** Score, trigger, mitigation, and owner in one view.

---

### Auditor page: signal-level rationale {#sample-07}

![Power BI Auditor page with block-level and signal-level assessments](./07-powerbi-auditor.png)

The Auditor page with four summary cards: **Rationale Coverage 1.00**, **FP Consideration
Rate 0.21**, **10 Negative Signals**, **1 Control With Gap**. The **Block-Level Assessments**
bar chart groups signals by code block and score. Below, the **Signal-Level False-Positive
table** shows each signal with its `false_positive_considered` flag and the LLM-generated
`overall_rationale` text. This is the page an external auditor opens to verify that every
finding has a documented derivation.

**Every verdict carries a traceable rationale**: `rule_engine` or `llm`, with reasoning shown.

---

### Portfolio Overview: multi-app dashboard {#sample-08}

![Power BI Portfolio Report overview page with four apps](./08-powerbi-portfolio-overview.png)

The portfolio Power BI report with four assessed applications. Top cards: **4 Total Apps**,
**4 Apps With Critical Risk**, **Average Coverage 24.75%**. The **Total Apps by 7R** donut
shows the migration strategy distribution across the portfolio. The portfolio table below
ranks applications by portability, coverage, negative signals, and weighted risk, making
it straightforward to prioritise which app needs attention first.

**When the portfolio scales to 20 or 50 apps, this page becomes the primary dashboard.**

---

### Portfolio Auditor Roll-up: cross-app compliance view {#sample-09}

![Power BI Portfolio Auditor Roll-up page](./09-auditor-md-excerpt.png)

The Portfolio Auditor Roll-up page aggregates compliance status across all apps in the
portfolio. Top cards show portfolio-level metrics: **Average Coverage 1.00**, **FP
Consideration Rate 0.50**, **31 Negative Signals**, **61 Total Signals**. The **Auditor
Roll-Up** table lists each app with its individual coverage and FP rate. The **Compliance
Status** matrix shows every GDPR control (d-10 view) with its per-app verdict side by
side. The **Supporting Evidence** table at the bottom links every verdict to source signals
and evidence paths.

**Portfolio governance in one page.** Compliance officers can spot cross-app pattern gaps instantly.

---

## Terminal interface (TUI)

### Main Menu {#sample-10}

![SWAO TUI main menu v0.4.8](./10-tui-main-menu.png)

The SWAO terminal interface (`swao menu` from any directory). The
Enterprise licence status bar shows `57/2000 used, expires 2027-06-30`. All nine numbered
options are visible alongside their descriptions:

| Key | Option | What it does |
|---|---|---|
| 1 | Workspace Setup | init + LLM + credentials wizard |
| 2 | Health Check | swao health-check |
| 3 | Run Assessment | Application / Service Portfolio / Landing Zone Catalog / LLM |
| 4 | Generate Report | swao report (text / PDF) |
| 5 | Publish HTML | swao publish: self-contained HTML file |
| 6 | Export BI | star schema / PowerBI / Tableau |
| 7 | Portfolio Operations | multi-app aggregate (Enterprise) |
| 8 | Generate TF Modules | swao generate-tf |
| 9 | Tools | lenses / licence / credentials / help |
| s | Open Shell Here | open command prompt in workspace |
| 0 | Exit | |

The guidance box at the bottom updates with a description of the highlighted item.
Press `Ctrl+G` to collapse it.

---

### Workspace Setup wizard {#sample-11}

![SWAO TUI Workspace Setup wizard step 1 of 7](./11-tui-workspace-setup.png)

The Workspace Setup wizard (menu item 1) at **Step 1 of 7**. The progress dots at the top
show the journey of that version: Init, LLM, Credentials, Health Check, MCP Client, Playwright, Ready.
The current wizard has a generic part (Init, LLM, Credentials, MCP Client, Health Check) and then one
short setup per assessment type you choose, each with its own health check and Ready summary
([Workspace Setup](/workspace-setup)).
Step 1 asks for the workspace directory: pressing Enter accepts the current directory;
existing workspaces are detected and reused automatically. The guidance box (Ctrl+G to
collapse) explains each field. Escape returns to the main menu at any point.

**The wizard is the recommended first-time experience.** It configures the workspace, LLM
provider, credentials, and MCP connector in a single guided flow.

---

### Health Check: TUI view {#sample-12}

![SWAO TUI Health Check screen with seven probes](./12-tui-health-check.png)

The Health Check screen (menu item 2) with all seven probes listed. Seven probes show
**OK** in green; Scope and Audit ingestion show **INFO** in cyan; Prerequisites shows
**INFO**. The guidance box at the bottom describes the selected probe in detail.
Press `Ctrl+G` to collapse it. "All probes passed." confirms the workspace is
ready for assessment. Press Enter or Escape to return to the main menu.

---

### Run Assessment: type selection {#sample-13}

![SWAO TUI assessment type selection screen](./13-tui-run-assessment.png)

The **Run Assessment** screen (menu item 3) as captured with an earlier version. The current
release offers five assessment types:

| Type | Command |
|---|---|
| Application Assessment | `swao assess --app <id>`, static and LLM pass suite |
| Service Portfolio Assessment | `swao service ...` and `swao assess --app <id>` per service app |
| Landing Zone Catalog Assessment | `swao assess --type landing-zone-catalog`, CSP fit/gap report |
| Landing Zone Live Assessment | `swao assess --type landing-zone-live --lz <lz-id>` (Consultant), read-only view of a deployed landing zone |
| LLM Assessment | `swao assess --type llm`, provider sovereignty benchmarking |

The guidance box describes the highlighted type in full. Application Assessment is the
primary entry point: it runs up to 14 analysis passes across inventory, SBOM, cryptography,
compliance, 7R synthesis, landing-zone readiness, and produces signals, reports, a BI
bundle, and an HTML publication.

---

### Publish HTML screen {#sample-14}

![SWAO TUI Publish HTML screen](./14-tui-publish-html.png)

The Publish screen (menu item 5) with two active publication options and three coming-soon
entries:

- **[1] Single HTML page** (`swao publish --app`): generates a single self-contained HTML
  file from the latest assessment run, output to `apps/<id>/wsp/publications/<ts>-<id>.html`
  (under 2 MB, email-ready).
- **[2] HTML Editor** (`swao publish --edit`): opens the interactive in-browser editor
  to customise the publication before saving.

The guidance box describes the output path and format for the selected option.

---

## MCP connector

### SWAO connected in Claude Desktop {#sample-15}

![SWAO MCP connector active in Claude Desktop connectors menu](./15-mcp-connector-claude-desktop.png)

Claude Desktop with the Connectors panel open, showing the **SWAO connector enabled**
(blue toggle). The menu shows "Add from SWAO" and "Tool access" entries alongside the
standard connector management options. The SWAO connector is part of the example enterprise deployment: no manual configuration required for operators on that tenant.

Once connected, Claude can call SWAO MCP tools directly from any conversation: read
workspace signals, query compliance gaps, and return structured assessment findings
grounded in the actual workspace data.

---

### MCP: natural-language compliance challenge {#sample-16}

![Claude answering a GDPR risk question using live SWAO signals](./16-mcp-deep-dive-question.png)

A Claude Desktop conversation in the **Starting SWAO** project. The operator asks:
_"what are the key GDPR risks and how to overcome them?"_ Claude invokes the **Swao signals**
MCP tool and returns a structured, signal-grounded answer:

- **High, DATA-01:** PII stored without database-level encryption. Patient fields (email,
  phone, notes, transcripts) rely on app-layer encryption only; a DB dump or backup exposes
  them in plaintext. Fix: enable TDE or column-level encryption on the sovereign target.
- **High, DATA-07:** External identifiers (`stripe_customer_id`, `affiliate_code`) lack a
  deletion policy and are not covered by the existing `purge_user()` routine. Fix: extend
  `purge_user()` or document the legal retention basis in the ROPA.
- **High, DATA-10:** Art. 17 purge routine incomplete: the `cron_hard_purge()` function
  is truncated in the scanned source.

Every finding is sourced directly from the workspace signal store: no hallucination,
no generic advice. The response uses the same signal IDs and rationale text that appear
in the Power BI Auditor page and the HTML publication.

**This is the "wow" moment.** A natural-language question; a structured, auditor-grade answer
grounded in the actual codebase.

---

## HTML Publications {#html-publications}

Self-contained assessment reports you can open directly in your browser. All of them were
produced with SWAO 1.7.0 on 2026-11-27: the application, LZ Catalog and LLM publications
against the Sovereign Health demo workspace, the LZ Live publications against read-only test
landing zones. The files are in
[`examples/publications/`](https://github.com/Accenture/SWAO/tree/main/examples/publications)
of the public repository.

### Application Assessment: Sovereign Health {#pub-01}

[Open live report](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-05-11-sovereign-health.html)

A full Application Assessment of Sovereign Health, a fictitious patient-management
application, against GDPR, DORA, KRITIS-DE and BSI Grundschutz++. It shows the signal
findings with rationale, the compliance matrix, the risk register, the landing zone readiness
of four target regions, code health, the coverage, cloud-native and portability scores and
the 7R migration strategy (Replatform). The data quality banner at the top is part of the
sample: some BSI Grundschutz++ controls have no verdict because the LLM evaluation failed in
that run, and the publication says so instead of guessing. The file is about 18 MB, so it
takes a moment to open.

---

### Landing Zone Catalog Assessment: Sovereign Health {#pub-02}

[Open live report](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-27-53-sovereign-health-lz.html)

The fit/gap report of the Sovereign Health service footprint against the landing zone
catalogues of four regions (AWS eu-central-1, Azure germanywestcentral, T Cloud Public eu-de
and STACKIT eu01). It shows a verdict per region, the services each provider does not offer,
the provider certifications and the landing-zone readiness blockers.

---

### Landing Zone Live Assessment {#pub-04}

The Landing Zone Live Assessment reads a deployed landing zone through the provider's
read-only APIs. Native ids and names are not part of these publications: tenant hierarchy
nodes are pseudonymised, resources are counted by type and region, and every finding carries
an evidence reference that is resolved only in the local workspace.

- [Open live report: AWS](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T09-00-38-aws-test-lz-live.html):
  regions, service matrix, estate, guardrails, quotas, tenant hierarchy and findings of an
  AWS test organisation.
- [Open live report: T Cloud Public](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-30-44-otc-test-lz-live.html):
  the same view for a T Cloud Public (formerly Open Telekom Cloud) test tenant.
- [Open live report: STACKIT](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-31-56-stackit-test-lz-live.html):
  the same view for a STACKIT test project, including the sources the scope could not read.
- [Open live report: multi-cloud portfolio](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T10-30-17-lz-live-portfolio.html):
  the three landing zones merged into one governance view (Enterprise), with the tenant
  hierarchy of each and the drift since the previous run.

---

### LLM Assessment {#pub-03}

[Open live report](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-32-05-llm-assessment.html)

An LLM Assessment of three models on the Sovereign Health assessment. Each model runs the
LLM-dependent passes and the stakeholder challenge; the report ranks the models on quality,
reliability, performance, cost and security, with the run cost and the number of calls.

---

### Service Portfolio Assessment {#pub-05}

Sample follows. A Service Portfolio Assessment publication will be added once it can be
produced from a neutral demo intake; the publications of client intakes are never published.
