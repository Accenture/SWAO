# 5. Publish HTML

Select option 5 from the main menu (or run `swao publish`) to generate a **self-contained HTML file** from your assessment results. The file works offline, in air-gapped environments, and as an email attachment: no server required.

## What the publication contains

| View | Audience | Content |
|---|---|---|
| Executive summary | Programme sponsor / CISO | 7R verdict, coverage score, top risks |
| Technical findings | Architect / developer | All signals with rationale and evidence links |
| Compliance view | DPO / compliance officer | Framework-specific control table |
| Auditor view | External / internal auditor | Audit log with timestamps and assessor identity |
| Evidence gallery | Reviewer | Screenshots and artefacts from dynamic analysis |
| Run log | Consultant | Duration, LLM cost, pass breakdown |

The publication includes a full-text search index built at generation time: no external search service.

What the figures rest on:

- **Landing zone headline.** The LZR badge on the cover names the landing zone its verdict belongs to (for example `LZR stackit/eu01: Needs Verification`): the target of the migration synthesis, else the best fitted target; equal verdicts go to the fewest readiness blockers, and targets still equal are all named (#4568). Its tooltip lists the verdict of every fitted target, so a poor fit on one provider no longer hides a good fit on another.
- **Coverage and migration blockers.** The coverage score counts only rated evidence, and the migration blocker count is derived from the findings of the inventory, egress and crypto passes, without selectable providers ([Pass 09](/passes/09-synth)). Mentions, test-only hits and informational listings are not evidence of use.
- **Compliance banner.** When controls are left without a verdict, the banner says why: the provider could not be reached (`llm_unavailable`), or it answered but left controls out (`llm_incomplete_answer`, re-run with `--no-cache`). See [Pass 11](/passes/11-comp).
- **Evidence jumps.** A click on an evidence pill or a cross reference, a typed `#evidence-...` address and a shared link to a gallery row all mark the target row in the Evidence Gallery, also on a later table page, and open its detail. The detail lists the references one by one and highlights those that name a file line or a match note; no source excerpt is embedded. **Enlarge view** shows the detail as a wide panel over the page; Esc closes it.
- **Signal table.** The evidence pills of a signal appear in the row expand, so the Derivation column gets the width. The Evidence column stays in the CSV export and in the column menu. The Tags column appears only when a signal of the table carries a tag.
- **Code health trend.** The Code Health section shows the last runs of the app and whether each measured the same file set ([Pass 26](/passes/26-quality)).
- **Selectable providers.** A US service next to a sovereign alternative of the same category in production code stays visible as a finding, at most medium, with the alternative and the rating it would have had ([Workspace Setup](/workspace-setup#selectable-providers)).

![Publish screen in the terminal interface with the options Single HTML page and HTML Editor](./samples/14-tui-publish-html.png)
*The Publish screen in the terminal interface (menu option 5): a single self-contained HTML page, or the HTML Editor (Enterprise). Captured with an earlier SWAO version.*

## Sample publications

HTML publications made with SWAO 1.7.0, rendered from the public repository. More detail in the [sample gallery](/samples/#html-publications).

| Type | Description | Link |
|---|---|---|
| Application Assessment | Full assessment of Sovereign Health, a fictitious patient-management application, against GDPR, DORA, KRITIS-DE and BSI Grundschutz++: signal findings, compliance matrix, risk register, landing zone readiness, code health and 7R migration strategy. About 18 MB. | [Open live report](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-05-11-sovereign-health.html) |
| Landing Zone Catalog Assessment | Fit/gap report of the Sovereign Health service footprint against the catalogues of four regions (AWS, Azure, T Cloud Public, STACKIT), with a verdict per region. | [Open live report](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-27-53-sovereign-health-lz.html) |
| Landing Zone Live Assessment | Read-only view of an AWS test landing zone: regions, services, estate, guardrails, quotas, pseudonymised tenant hierarchy and findings. T Cloud Public, STACKIT and the multi-cloud portfolio view are in the [sample gallery](/samples/#pub-04). | [Open live report](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T09-00-38-aws-test-lz-live.html) |
| LLM Assessment | Three models compared on the Sovereign Health assessment and ranked on quality, reliability, performance, cost and security. | [Open live report](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-32-05-llm-assessment.html) |
| Service Portfolio Assessment | Sample follows: it will be produced from a neutral demo intake. | - |

::: tip Preview: SWAO Orbit (simulation)
What if the publication drew the architecture? **SWAO Orbit** shows cloud, data and compliance
architecture generated from the same assessment results, from the multi-cloud estate down to a line of
code, as one self-contained HTML file with a guided tour. It is a simulation to collect feedback for
2027, not part of a released edition.
[Open SWAO Orbit](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/swao-orbit.html) | [About Orbit and feedback](/orbit)
:::

## CLI

```bash
swao publish --app my-app
# Output: wsp/publications/latest/index.html

# Landing Zone Live View of a registered landing zone (TUI: Publish HTML, mode 4)
swao publish --lz-live <lz-id>
```

## Engagement Hub

The workspace **Engagement Hub** is a portfolio view across every assessed app,
published to `wsp/publications/engagement-hub.html`. It gives an engagement a
single entry point with:

- **Portfolio KPIs** per assessment type: apps, assessed, portfolio risk, end of
  life, blockers and critical findings.
- **Per-app tiles** showing the 7R migration strategy and its source (assessed,
  derived from TIME, or analyst), the TIME quadrant, risk and health, coverage
  and end-of-life status, each linking to the app's publications.
- **Charts** (CSS only): TIME, 7R, end of life, risk distribution, findings by
  severity and compliance per framework.
- **Landing-zone fit** per target, and estimated monthly cloud cost for services.
- A **sortable, filterable table**: filter by assessment type first, then TIME,
  7R, end of life and wave, plus a free-text search.

The hub is rebuilt automatically after every publication. Rebuild it on demand
with `swao publish --portfolio`, or from the Publish HTML screen entry
"Portfolio Engagement Hub (Enterprise)".

```bash
swao publish --portfolio
# Output: wsp/publications/engagement-hub.html
```

## Edition

<Badge type="tip" text="Consultant"/> <Badge type="warning" text="Enterprise"/>

Available in **Consultant** and **Enterprise** editions. The HTML Editor (`swao publish --edit`) and the Engagement Hub (`swao publish --portfolio`) are Enterprise only.

The HTML Editor serves on `127.0.0.1` only and accepts only requests whose `Host` and `Origin` name that local address and port (403 otherwise); every write must be sent as `application/json` (415 otherwise). A web page open in the same browser therefore cannot read the editor context or write `.swao.yml`, templates or pipeline files through it.

See also: [Generate Report](/generate-report) | [Export BI](/export-bi)
