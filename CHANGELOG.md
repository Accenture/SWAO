# Changelog

All notable changes to SWAO are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and SWAO adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

## [1.7.2] - 2026-12-01

Security hotfix of v1.7.1: a critical advisory in a dependency of the MCP server and two high advisories found
during release preparation are closed. No other change.

### Security

- Dependencies: `cross-spawn` 7.1.2 or later (override in `pnpm-workspace.yaml` and
  `packages/swao/package.json`), closing GHSA-ghv9-86vm-4v8m (critical: command injection on Windows when spawning
  batch files). It reached the MCP server through `@modelcontextprotocol/sdk` and the lint toolchain.
- Dependencies (found during release preparation): `minimatch` 11.0.7 or later on the 11.x line, closing
  GHSA-cf2h-pxjq-68xw (high: quadratic compile time for long wildcard patterns; reached the runtime through
  `@fastify/static`), and `ws` 8.23.0 or later, closing GHSA-37g9-w4hg-h9qr (high: memory exhaustion through
  unbounded automatic pong responses; reached the terminal UI through `ink`).

## [1.7.1] - 2026-11-30

SWAO assessed its own published source code with the full community frameworks. Several findings
were real; several were SWAO reading a mention, a comment, a rule table or test code as evidence of
use. This release makes the analysis tell a call from a mention, rates a selectable provider from the
source itself instead of from a configuration key, and makes the publication and the BI export
show what was actually measured. The final assessment of SWAO's own source with this release had
no critical or high negative signal, no compliance control without a verdict and no migration
blocker (settings: only `source.exclude` for SWAO's crypto rule table, no setting that changes a
result; the optional LLM providers and the Bedrock SDK are rated from source evidence; the v1.7.0
publication of the same source, made with test-code exclusions, had 2 critical and 10 high negative
signals).

### Added

- Source exclusions (Design 070 section 2.5): `source.exclude` in the app `.swao.yml` lists
  root-relative globs (rule tables, vendored scanners, fixture apps) that every pass leaves out. The
  secret scan still reads them, so an exclusion never hides a leaked credential. The run manifest
  records the rules and the number of excluded files (`source_scope.exclude_rules`,
  `files_excluded`).
- Selectable provider from source evidence (Design 070 section 2.10): no `.swao.yml` key
  lowers, raises or replaces an assessment result. A US service of the sovereign service catalogue with
  an unavailable or partial verdict (Pass 07), or a vendor SDK whose packages are all clients of one
  service category (Pass 01 INV-09, for example the Bedrock runtime client), is rated at most medium and
  is not a migration blocker when production code also contains an alternative of the same category
  with an available, verified verdict (a package outside dev and test scope or an http(s) endpoint URL;
  a mention or a test-only hit does not count). The finding names the alternative with its `file:line`
  and the rating it would have had. New catalogue entries: STACKIT AI Model Serving (available), Ollama
  (self-hosted, available) and Amazon Bedrock (partial).
- Twelve-factor coverage (Design 079 section 4.9): Pass 06 reads Dockerfile base images,
  `Chart.yaml` at any depth, Kubernetes workload kinds and replica counts and CI pipeline files, with
  `file:line` evidence, and evaluates three more factors: TF-06 (VII Port binding), TF-07 (XII Admin
  processes) and TF-08 (V Build, release, run). It now reports 8 of the 12 factors; no evidence gives
  `unknown`, never `fail`. The new factors weigh 0.5 in the cloud-native score.
- Code health trend (Design 117 section 8, Design 019 section 2.7a): the Code Health block of
  the publication shows the KPIs of the last up to 8 runs of the app and says whether each run measured
  the same file set ("same as this run", "differs: not comparable", "not recorded"). The BI export
  gains `fact_code_health_run` (one row per run, bundle schema 1.6.0). The bundled Power BI templates
  load the table.
- Landing zones:
  - `swao lz list` shows the stored session expiry and the time left per scope; `--check-expiry`
    (default window 15 minutes) and `--min-valid <duration>` exit 3 when a session is expired,
    unreadable or ends within the window, so an unattended run stops before it needs the session
    (Design 120 section 13.2).
  - VM prices for T Cloud Public (`otc`, eu-de) and STACKIT (eu01), in EUR, from their public price
    APIs. The service cost estimate gains the optional keys `otc` and `stackit`, each priced only
    from its own rows, and `no_price_source` for a sovereign target without a price source; the Azure
    and AWS figures are unchanged. New options `--otc-price-api` and `--stackit-price-api` of
    `swao lz catalogue update` (Design 119 section 10.1).
- LLM-Gateway connector `stackit-ai-model-serving` for STACKIT AI Model Serving (region eu01,
  OpenAI-compatible, two shared models, model discovery), every fact cited from STACKIT's documentation
  (Design 090). Data residency DE; `zero_retention` stays `unknown` until a contract confirms
  it, and no prices are bundled.
- Containers (Design 013): `SWAO_CONFIG_DIR` puts the licence state, the licence file and
  the credential vault into one directory, and `SWAO_VAULT_ID` replaces user and host name in the vault
  key, so both survive a container restart. Every image sets `SWAO_CONFIG_DIR=/swao-home` and declares
  that volume; the Helm chart mounts a claim (`home.pvcName`), sets `home.vaultId` and injects
  `SWAO_CREDENTIAL_*` variables from an existing Secret (`credentialsSecretName`).
- `swao health-check` reports the pass-catalogue override folders (workspace root and app), with a
  warning for each unchanged seeded copy and each entry that replaces a bundled entry.

### Changed

- Egress evidence (Design 070 section 2.10): Pass 07 rates a call only when an http(s)
  URL of the domain appears in production code. A host that appears only as a name (a list, a table, a
  string) is reported as `mentioned`, a domain seen only in test code as `test_code`; both are
  informational, never a migration blocker, and no longer match a sovereign service. Every domain hit
  keeps file, line and test or production class.
- Test code: evidence found only in test code is informational and never blocks
  migration in Pass 07 (egress) and Pass 08 (crypto), in every `assessment.test_code` mode including
  the default `include`. Production hits keep their rating. `__fixtures__`, `testfixtures`, `stubs`,
  `fakes` and `stub` / `fake` files count as test code.
- Comments are no evidence: Pass 07 and Pass 08 ignore comments (a primitive or a domain named
  in a comment); line numbers and string literals are kept. New crypto catalogue exception
  `certificate-thumbprint` (a SHA-1 thumbprint of a certificate, JWS `x5t`, is informational), and
  `totp-rfc6238` also covers HMAC-SHA1 in TOTP code.
- Synthesis and publication accuracy (Design 070 section 2.10):
  - Pass 09 weighs only rated evidence; informational listings, mentions and test-only egress are
    listed separately as "not evidence of use".
  - The assessment coverage is the share of weighed signals that are not low confidence.
  - The migration blocker count is derived from the findings of passes 01, 07 and 08 (selectable
    providers excluded); a differing LLM count is kept as `migration_blockers_llm`.
  - The LZR headline badge names the landing zone its verdict belongs to: the primary landing zone the
    user selected, else the synthesis target, else the best fitted target, with a visible "(primary)" or
    "(recommended, no primary selected)"; it no longer shows the worst verdict of all targets. The LZR
    section lists that target first, and per-target gaps are labelled landing-zone readiness blockers
    (they do not count as migration blockers).
- Ties of landing zones (owner decision 2026-11-28): without a primary, targets that share the
  best verdict are decided by evidence only, the fewest landing-zone readiness blockers; targets still
  equal are all named, with no arbitrary pick and nothing configurable, for example
  "Landing zone fit: READY (otc/eu-de, stackit/eu01; no primary selected)" on the LZ Catalog cover and
  "LZR otc/eu-de, stackit/eu01: Ready (no primary selected)" in the application publication.
- User-selected primary landing zone (Design 093 point 5, Design 056): the user selects one of the
  app's landing-zone targets as primary with `assessment.landing_zone.primary: <provider>:<region>` in
  the app `.swao.yml` or in the new TUI step after the region selection. SWAO never writes the primary
  itself any more: a landing-zone catalogue run records the pointer only for the user's primary
  (`selected_by: user`), `wsp.yaml landing_zone.primary` carries the choice, and a primary that is no
  longer among the targets is dropped. The CLI multi-target summary names the primary, or says that
  no primary is selected.
- Primary landing zone in the LZ Catalog Assessment (follow-up): the LZ Catalog publication names
  the user's primary landing zone in its cover headline and verdict sections, or, without one, the best
  fitted target marked "recommended, no primary selected"; that target is listed first, and per-target
  gaps are labelled landing-zone readiness blockers. The worst verdict of all targets is no longer shown
  as the verdict narrative. The TUI offers the primary landing zone step on the LZ Catalog Assessment and
  after a manually entered region (no region catalogue loaded) as well.
- No 7R from catalogue data in the LZ Catalog publication: the cover no longer shows "Rehost"
  or "Assess" derived from the worst verdict of all targets; a 7R is decided only by the Application
  Assessment. The cover shows "Landing zone fit: <verdict> (<target>)" for the primary landing zone,
  else the best fitted target, "N landing-zone readiness blocker(s) (<target>)" for that target only,
  and, when the app has an Application Assessment, its 7R with source and date, e.g.
  "7R: Replatform (from the application assessment, 2026-11-27)". The application publication is
  unchanged.
- Pass-catalogue overrides (ADR-0063): app assessments now read the overrides in the workspace
  root folder `wsp/inputs/pass-catalogs/` as well as the app folder (app wins on the same id). An
  edited full copy at the workspace root therefore applies to every app. Unchanged copies seeded by
  older `swao init` runs are recognised by their content hash and ignored with a warning, so they no
  longer hide product fixes. `swao init` seeds only `README.md` and `_template.yaml` into the folder.
- Pass-catalogue overrides, entry level: in an edited copy of a bundled catalogue, entries
  that are unchanged copies of a released version of the same id are ignored with a warning, so product
  fixes to them apply; only edited entries and new ids win. `swao health-check` shows per file the
  number of operator edits and of ignored unchanged entries.
- `swao init --reconfigure`: the help text and the output say what it does. It seeds missing
  demo frameworks and never overwrites an existing or modified framework folder.
- `swao health-check` research cache probe: service apps that were not researched yet give one
  warning with a count instead of a failure; an incomplete research stub pair stays an error.
- LLM usage: answers served from the LLM cache count as cache hits, not as provider
  calls (`llm_cache_hits` per pass in the run manifest), and `llm-traces/` records every LLM call of a
  pass, cache hits and Pass 11 retries included (Design 032 section 11.6).

### Fixed

- Public release workflow: the step that creates the public draft release is valid YAML again
  (a colon in the notes text had made the whole workflow file invalid, so no release run started);
  the release gate now parses the file.
- BI export: CSV cells carry no line breaks; a line break inside a cell becomes one space
  (NDJSON and XLSX keep them). The Power BI templates read the CSV files without honouring a quoted
  line break, so multi-line BSI control descriptions split into rows with an empty `control_id` and
  the template load failed.
- `swao export --output <dir>`: the bundle (star CSV, NDJSON, XLSX, manifest) is written to
  `<dir>` instead of `wsp/exports/<timestamp>/`; the option was accepted before but ignored. The
  `wsp/exports/latest/star/` folder the templates read is still refreshed.
- Compliance roll-up: the regime signal (COMP-0N) takes the severity of its worst GAP control
  (for example BSI MUSS high, SOLLTE medium, KANN low) instead of always high; one GAP on an optional
  control no longer turns the regime summary into a high finding.
- Compliance (Design 104): a model that left controls out of a valid batch answer (4 of 20
  controls plus a placeholder key) was accepted as complete and replayed from the cache. Pass 11 now
  requests the missing controls once more in batches of at most 5, also after a cache hit. Controls
  still missing get the new reason `llm_incomplete_answer`, and the publication banner says that the
  provider answered and advises a re-run with `--no-cache`; `llm_unavailable` stays for failed calls.
- Code health (Design 117 section 3.3): citation and documentation links in configuration
  (`references`, `sources`, `homepage`, `$schema`, author blocks) are references, not hard-coded
  endpoints. On the SWAO source the counted URLs fell from 1,304 to 235 and the configuration hygiene
  KPI is no longer 0 under default settings.
- TF-01 no longer reports an empty map or list under a credential key (`credentials: {}`) as a
  literal credential.
- AWS SSO sign-in opens the browser again: the device-flow page moved to `<region>.signin.aws`, which
  the allow list now accepts; an unknown host is named instead of "no browser could be started"
.
- An unreadable credential vault no longer blocks credentials from `SWAO_CREDENTIAL_*` environment
  variables; writing to it is still refused and the message names the causes and the way out.

### Security

- Container images: the Community, Consultant and Enterprise images upgrade the Debian base
  packages before installing their own, so an image no longer ships the patch level of the base tag
  (the first v1.7.1 build had HIGH CVE-2025-6020 in Linux-PAM and CVE-2026-124851 in zstd).
- MCP HTTP server (Design 116): `SWAO_MCP_TOKEN` enables bearer-token authentication on every
  request (401 otherwise). `--allow-remote` refuses to start without a token (exit 2). Local use without
  a token is unchanged.
- Publication editor: `swao publish --edit` rejects requests with a foreign `Host` or `Origin`
  (403) and every write that is not `application/json` (415), so a web page in the operator's browser can
  no longer write workspace files through the editor.
- Gitleaks: the 10 hits in the source are test fixtures and three further hits are field names; each
  line carries `gitleaks:allow` with its reason.
- The code-health duplicate detection hashes with SHA-256 instead of SHA-1.

## [1.7.0] - 2026-11-20

Minor release. It adds the Landing Zone Live Assessment with read-only drivers for T Cloud
Public, AWS, Microsoft Azure and STACKIT, the Client LZ Policy Baseline community framework,
one standard for every terminal screen (Design 126) and for every HTML publication
(Design 127), watchdogs and live model lists for the LLM Assessment, and refreshes the
landing-zone catalogues.

### Added

- Landing Zone Live Assessment (to Design 120): SWAO reads a deployed landing
  zone through the provider's read-only APIs, with drivers for Open Telekom Cloud / T Cloud
  Public (`otc`), AWS (`aws`), Microsoft Azure (`azure`) and STACKIT (`stackit`).
  - `swao lz connect`, `probe`, `list` and `remove` register a landing zone and its
    platform and application scopes in the workspace `.swao.yml` (`landing_zones:`, never a
    credential). They store the credentials in the vault as `lz:<lz-id>:<scope-id>:<field>`
    (from a file or standard input, never on the command line) and probe that every
    credential is read-only. Available in every edition.
  - A probe result of `unverifiable` or `refused` stops the scope unless
    `--accept-unverified-read-only` or `--accept-write-capable-credentials` is passed for
    that run. The flag is stamped into the scan and the manifest. Whatever the flags, only
    read requests are ever sent.
  - `swao assess --type landing-zone-live --lz <lz-id>` and `swao lz scan --mode live`
    (Consultant) collect regions, services, guardrails, resources, quotas and activity per
    scope. Sources a provider does not offer yet are listed as `not_collected`. The run
    folder `landing-zones/<lz-id>/wsp/runs/<run-id>/` holds one scan per scope, the merged
    view, the observed live catalogue, the run manifest and the run status, with the
    differences to the previous run.
  - `swao publish --lz-live <lz-id>` (Consultant) publishes the run. In the terminal
    interface: Tools > Landing Zone Connections (also a workspace setup step), Run
    Assessment > Landing Zone Live Assessment, and Publish HTML > Landing Zone Live View.
  - `swao lz catalogue update --source live --lz <lz-id> [--run <ts>] [--new <slug>]`
    (Consultant) adds the observed offering to a landing zone catalogue, or builds a new
    catalogue. It is also available in Tools > Update LZ Catalogue. Additions only: no
    service is retired and the confidence is never raised.
  - `swao assess --portfolio --type landing-zone-live [--include-simulated]` and
    `swao publish --portfolio --block-profile lz-live-portfolio` (Enterprise) merge every
    landing zone into a multi-cloud governance view, which also appears in the portfolio
    summary and the portfolio terminal screen.
  - Health check probe 26 "LZ connections" reports the read-only state of every registered
    scope. It never fails the check.
  - Runs against a simulated provider are marked as simulated in the scan, the manifest,
    the CLI output and the publication banner. They are refused as a catalogue source and
    left out of the portfolio merge unless `--include-simulated` is passed.
  - Drivers not yet verified on a live tenant are offered only when named in
    `SWAO_LZ_UNVERIFIED_DRIVERS`. User guide: `docs/assessment/landing-zone-live.md`
    (English and German).
  - Open Telekom Cloud access keys: the `otc` driver also accepts `--auth aksk`
    (vault fields `access-key-id`, `secret-access-key`, optional `session-token` for a
    temporary key; requests signed with `SDK-HMAC-SHA256`). A temporary key probes as
    `unverifiable`, so a run needs `--accept-unverified-read-only`.
  - A token rejected with HTTP 401 during a run stops that scope at once instead of
    recording the remaining sources as not collected; throttling (HTTP 429, and 503 with
    `Retry-After`) is retried up to 3 times within 60 seconds per request, honouring
    `Retry-After`.
  - Driver registration: `otc`, `aws` and `stackit` are verified on a live tenant
    and offered in every build; `azure` still needs `SWAO_LZ_UNVERIFIED_DRIVERS=azure`. The
    minimal role sets in the drivers' `ROLES.md` remain unverified.
  - Publication content: regions per country with a service matrix per category;
    services with category, IaC level and lowest observed price columns and filters; the
    estate with workloads, quotas, tag coverage and the changes since the previous run.
  - Observed landing zone fit: an application scope linked to an app gives that
    app an observed fit in the portfolio merge (`app_fits`, `lz_fit` with
    `confidence: observed`, its own row in the hub publication).
  - `swao lz diff <lz-id> [--from <ts>] [--to <ts>] [--scope <id>]` (Consultant)
    compares two live runs per scope; also "Diff vs previous run" in the terminal
    interface.
  - A tier refusal of a live command prints the `[LICENSE]` block naming the required
    licence and exits 2.
- Client LZ Policy Baseline (to Design 123): a community framework
  (`client-lz-policy-baseline`, id `CLIENT_LZ_POLICY_BASELINE`) that writes a client's own
  landing zone rules down once as normalised policies, so SWAO measures the landing zones of
  several providers against the same rules. SWAO only reads; it never enforces a policy.
  - The shipped default is a fully populated ruleset for a German public agency: 20
    policies in 11 categories (residency in Germany, service deny and allow lists, encryption
    at rest and in transit, network exposure, identity, logging, tagging, availability
    zones, backup, budget alerts, documented exit). Each default cites its source control or
    is marked as an assumption; the framework README lists every assumed value. The service
    deny and allow example sets, including "managed PostgreSQL forbidden", ship disabled.
  - `swao framework install client-lz-policy-baseline` copies it into the workspace, where
    the client edits `policy-baseline.yaml`. `swao framework baseline show`, `diff`,
    `upgrade` and `copy` review, compare, upgrade (new shipped policies arrive as `not_set`,
    the client's settings are kept, backups are written) and duplicate a baseline; also
    Tools > Frameworks in the terminal interface. The health check validates every
    baseline copy and warns on `not_set` policies and a stale copy. Community.
  - Landing Zone Live Assessment with `--frameworks client-lz-policy-baseline`
    (Consultant): per scope an offering verdict and an estate status per policy, read-only
    posture collectors for T Cloud Public, AWS and STACKIT (Azure verified against mocks
    only), the tenant hierarchy (`swao lz hierarchy`) and a baseline light column per
    service.
  - Application Assessment against the baseline (`swao regime-select --app <id>`) with the
    static LZ catalogue (live landing zone data is read only by the Landing Zone Live
    Assessment, see Fixed).
    The controls are decided by rule, never by an LLM, worst-of over the targets or scopes,
    with the ranked contributions kept so the second and third worst stay reportable
    (`baseline-decisions.json`, the publication row detail, the terminal interface).
    `--lz-cat-targets` accepts `provider:region` and `provider/region`.
  - Evidence references (`ev:` refs) on every finding of a live run; the native id and the
    console link stay in the run's local `evidence-refs.json` and are resolved with
    `swao lz evidence <ref> [--open]`.
  - Publications: baseline blocks in `swao publish --lz-live <lz-id>` and the cross-provider
    comparison `swao publish --portfolio --block-profile lz-live-baseline-comparison`
    (Enterprise), with a fit score per landing zone, the same-baseline rule and the
    provenance of every merged requirement. The WSP schema generation is 0.11
    (`landing_zones[].baseline`, `hierarchy`, `lz_source`). User guide: section "Client LZ
    Policy Baseline" of `docs/assessment/landing-zone-live.md` and the framework page
    `docs/frameworks/client-lz-policy-baseline.md` (English and German).
- Service Portfolio Assessment: "Top N by risk" in the terminal interface asks for N
  (default 20, or `service_portfolio.assess_top_n` in the workspace `.swao.yml`; at most the
  number of service apps), and the new `swao service assess --top <n> [--dry-run]` assesses
  the first n apps of `swao service rank` in one command.
- One standard for every terminal screen (Design 126): a fixed screen anatomy
  (title, step bar, a guidance box that explains the highlighted option, key hints from one
  verb list), central status words and colour tokens, run screens that Esc cancels, finish
  screens with a "What next" menu and error screens with recovery options. Esc steps back and
  asks before it aborts a flow; Ctrl+C asks before SWAO quits. No screen shows CLI syntax, a
  flag, an em dash, an en dash or a double hyphen. Every filterable list shows its filter
, app pickers are bounded and grouped and draw before the workspace scan, and
  the landing zone region pickers group the regions by country.
- One standard for every HTML publication (Design 127, ADR-0073 to ): one page
  shell for all publication types, a central status map, shared tables with a sticky header
  and export, shared KPI tiles, charts and legends, footers with provenance, a theme that
  follows the operating system and prints light, AA contrast, cross references between
  findings, checks, controls and views, and a size budget. Every evidence reference of an
  application publication links, or is shown as a note, an absence or a file that is not in
  the inputs.
- LLM Assessment:
  - Model pickers and `swao llm models` list the models the platform serves, read live
; a model that is not served is never offered.
  - Each leg is checked with `assess --preflight` before its workspace is copied, so a leg
    that cannot start fails at once with its real error.
  - A stalled leg or leg challenge is stopped by a watchdog and a total time limit, and its
    whole process tree is ended. The limits can be set with
    `SWAO_LEG_STALL_TIMEOUT_MS`, `SWAO_LEG_MAX_MS`, `SWAO_CHALLENGE_STALL_TIMEOUT_MS` and
    `SWAO_CHALLENGE_MAX_MS`. A leg that did not finish is listed without score and rank
, and the run totals include the challenge calls and their cost.
  - Estimates per model price, from measured runs where they exist.
- Landing Zone Live: `swao lz credentials refresh` signs in to AWS SSO and stores new session
  keys, with an optional `aws_profile` on an AWS scope and a terminal action "Refresh the AWS
  SSO session"; `swao lz connect --credentials-from` reuses the stored credentials of
  another scope of the same provider.
- Service Portfolio Assessment: `swao service assess --app` and `--regimes`, and every service
  run evaluates SWAO_APM; the run confirmation shows the expected cost in USD and asks
  twice above 25 USD.
- MCP server (Enterprise): the terminal interface starts the HTTP MCP server pinned to
  the open workspace and stops it on exit; the health check probes the HTTP MCP endpoint and
  names the binary and workspace that own it; `swao init --no-save-default` keeps the saved
  default workspace.

### Changed

- Smaller MCP tool list (Design 116): the `full` profile lists 63 tools in about 9,800
  tokens (was 64 tools, about 12,100). `swao_publish_site` is no longer listed; use
  `swao_publish` with `mode: site` (a direct call still works and starts with a
  `[Deprecated]` notice). `workspace_path` no longer carries a description on every tool;
  the server instructions explain it once, and a server started with `--workspace` hides it
  as before. `app_id` no longer advertises its pattern; invalid ids are still refused with
  the same message. SWAO Chat starts its MCP server pinned to its workspace (`--workspace`).
  Budgets: starter 630, assess 2,720, full 10,820 tokens.

- DORA community framework, catalogue 2.0.0: 55 controls across the five DORA
  pillars (was 31), each citing the article, paragraph and point of Regulation (EU)
  2022/2554 and the article of the Level 2 act where one applies; all eight Level 2 acts
  are covered (Delegated Regulations 2024/1774, 2024/1772, 2024/1773, 2025/301, 2025/532,
  2025/1190; Implementing Regulations 2024/2956, 2025/302). Incident reporting time limits
  follow 2025/301 Art. 5; values DORA leaves to the entity are asked for, not invented.
  Seven ids that named the wrong article are corrected; the old ids stay resolvable
  through the new control-level `replaces:`. Organisational controls (`layer: governance`)
  take their evidence from the documents in the app's `ingestion/` folder and are never
  passed without one of their expected documents (file named after the expected input). Cross-maps to NIS2, BSI C5, EUCS and GDPR; DORA is
  offered for landing zone assessments and has a standalone copy in `community-frameworks/`.
  Every citation is verified against the EUR-Lex text of the regulation and of the eight
  Level 2 acts; the demo subset DORA_DEMO (0.2.0) uses the 2.0.0 ids, and its old ids
  DORA_Art_15 and DORA_Art_17 stay resolvable through `replaces:`.

- T Cloud Public naming: Deutsche Telekom renamed Open Telekom Cloud to T Cloud
  Public in early 2026. SWAO now uses the new name in user-facing text: the `otc` Landing
  Zone catalogue name and picker label (`otc - T Cloud Public`), publication provider
  badges and matrix headers, CLI log output, the reference catalogues under `controls/`,
  the landing page and the documentation ("T Cloud Public (formerly Open Telekom Cloud)"
  at first mention). The provider id stays `otc`: `.swao.yml` files, vault keys,
  `--lz-provider otc` and catalogue file names do not change.
- Inline LZ fit of the Application Assessment: Pass 09 uses only the landing zone
  targets selected for the run; a market scan over the bundled catalogues is an opt-in entry
  of the Target LZ step and is marked with a lower confidence.
- `.swao.yml` writes: the Setup steps, the lens
  confirmation, the service intake, the landing zone registration and the app rename write
  through one minimal-patch writer that keeps comments and fills the commented init templates
  in place instead of appending a second block. Framework, pass and LLM choices of a single
  app run no longer rewrite the app `.swao.yml`; saving them as the default asks first.
- Version output: release and edition builds print the plain version; the build
  commit and date show only in the developer binary.
- Bundled LLM connector catalogues list the currently served models with a 90-day review
  gate; an outdated, unedited workspace connector seed is offered for update.
- Faster start and runs: command modules load per invocation, the health check reads
  the app inputs concurrently, and the portfolio summary is rebuilt incrementally
.

### Fixed

- Application Assessment of an app linked to a landing zone (owner decisions
  2026-11-06 and 2026-11-09): every assessment type except `landing-zone-live` uses the
  static LZ catalogue, in every edition. A live landing zone scope linked to the app in
  `landing_zones[].scopes[].app` no longer switches the app to live data and no longer stops
  `swao assess --app` before the first pass when no live run exists; the run shows a warning
  that names the link and `swao assess --type landing-zone-live --lz <lz-id>`, and
  `run-context.yaml` records `lz_source: catalogue` and the reason (`lz_source_reason`).
  `--lz-source live`, `--lz` and `--scope` in an app run are refused with exit 1 before any
  pass. Without configured catalogue targets the targets are seeded from the linked landing
  zone (its scope regions in `.swao.yml`, else the regions in use of its latest live run) and
  recorded in `lz_source_reason` (`seeded_targets`, `seed_source`); configured targets win.
  The terminal interface shows the same warning and pre-fills the seeded targets in the
  Target LZ step. When nothing can be seeded, or with `--no-lz-fit` (Esc in the terminal
  interface), the notice says that nothing was assessed against the catalogue.
- Licence gates (owner decision 2026-11-05, ADR-0055): a command refused by its
  licence tier now exits 2 everywhere. `swao report`, `swao chat`, `swao mcp`,
  `swao assess --portfolio`, `swao service export`, `swao unipipe`, `swao init --powerbi`
  and `swao export --portfolio` exited 1 before; `swao publish`, `swao lz catalogue update`
  and the Community and Consultant command stubs already exited 2. An invalid licence
  file still exits 3.
- Credential vault and licence state writes: on Windows a write that
  meets a short file lock (for example from a virus scanner) is retried a few times before
  it fails. It no longer fails at the first lock. The write stays atomic.
- Packaged binary: module screens, the LZ Live probe and the MCP version probe
  start their sub-process through one self-spawn helper, and the health check app-input
  prefetch works in the binary.
- Publications: the Engagement Hub names the engagement or the workspace folder, never the
  absolute workspace path; a service run matches its selected landing zone like an
  application run, and the page never says that none was matched next to a fit; the
  inputs folder and signal references link; the Power BI export normalises
  dashes in every cell; control references link only http(s) URLs.
- Health check: probe levels, warning counts and the summary agree, and a
  version check is never reported as "not found" when the event loop was busy past its
  deadline.

### Security

- Dependencies: `hono` 4.13.18 (GHSA-46wx-v44x-9hh2, GHSA-4m76-xfj5-7975,
  GHSA-h7mg-cq63-vhpq, GHSA-4h7h-rv7c-7m2v, GHSA-3gg2-335m-rxc6) and `@hono/node-server`
  2.1.8 (GHSA-qv5m-9pm6-hqp3, GHSA-jpvv-r467-5p4w), moderate and low.
- Regular expressions with overlapping repetitions in the new evidence, pass progress and
  landing zone helpers were replaced by linear-time string code (CodeQL
  js/polynomial-redos).

### Known issues

- A failed LLM Assessment (no leg completes) still exits with code 0; check the run status
  on screen or in the run folder.
- Context-ingestion prose lines can still count as unresolved evidence references in a
  service publication; they are shown as unlinked text.
- Landing zone catalogues: the AWS VM prices of the service cost model are from 2026-11-01
  (the AWS price download timed out during the refresh); the OCI BSI C5 scope was not
  re-verified (the Oracle compliance portal refused automated access); Delos Cloud services
  stay preview or announced until a certificate is issued; the residency of the Azure region
  `portland` stays UNKNOWN.

## [1.6.1] - 2026-11-03

### Security

- Dependencies: `@hono/node-server` 2.1.3 (GHSA-rmxm-3fg6-px4f) and `qs` 6.16.1
  (GHSA-6pq8-jhm2-2vcw); `glob` 14.0.2 (GHSA-3g3m-2fjr-6pw4) under `@fastify/static`, which also
  lifts `minimatch` to 11 (GHSA-g3hv-75wg-m249) there and under `typescript-eslint` (development
  only). The minimatch 3 and 5 copies that come in through `exceljs` > `archiver`, which
  every edition bundles (Community included), are accepted: no untrusted glob pattern reaches
  them, and the fix needs an eight-major update (owner decision 2026-11-02; corrected here
  after the release).

### Changed

- Community and Consultant editions: the MCP server and SWAO Chat (Enterprise
  features) are no longer contained in these binaries. `swao mcp`, its subcommands and
  `swao chat` keep their command tree and help text and print the Enterprise licence
  message with exit code 1, as before; `swao mcp profiles` now refuses the same way instead
  of listing the tool profiles. The Enterprise edition is unchanged.
- Public source repository: licence issuance, the internal code-signing runbook,
  the SWAO Chat source, the demo frameworks and the ISO 27001 and SOC 2 overlays are no
  longer published in the source repository; the public CHANGELOG carries no sprint or
  issue references.

### Fixed

- LLM connectors: an HTTP 401 now names the connector's own credential (credential key
  and environment variable, for example `openai-api-key` / `SWAO_OPENAI_API_KEY`) instead of
  telling every operator to renew `SWAO_ADFS_TOKEN`; ADFS/SSO is named only for connectors
  whose token comes from a `token_command`.
- Public catalogue metadata: the landing-zone catalogues (Azure Local, Delos Cloud,
  T Cloud Public, OCI) and the GDPR and AI 10 Pillars framework metadata credit the
  SWAO Development Team instead of a personal name.
- Release artefacts: the Community SBOM is derived from the Community
  bundle, and the published checksum files list only the files that are published.
- Public repository: Markdown is linted with the project's markdownlint rules.

## [1.6.0] - 2026-11-01

Minor release. It adds the BSI Grundschutz++ community framework (all 1000 requirements of
the BSI Anwenderkatalog, with crosswalks from IT-Grundschutz 2023 and ISO 27001), carries the
TUI and CLI fixes and a stricter support bundle, and refreshes the landing-zone
catalogues.

### Added

- Community framework `BSI_GRUNDSCHUTZ_PP` (BSI Grundschutz++): all 1000 requirements of the BSI Anwenderkatalog in 20 Praktiken, generated from the official OSCAL catalogue (German text, CC BY-SA 4.0), with crosswalks from IT-Grundschutz 2023 and ISO 27001 Annex A.

### Changed

- Landing-zone catalogues refreshed on 2026-11-01 (AWS, AWS European Sovereign Cloud, AWS
  ISO-E, STACKIT, GCP, Azure, AWS service metadata, VM prices). No existing region changed
  its sovereignty facts; Azure adds two regions. The curated catalogues were re-checked
  against the provider documentation: Azure Kubernetes Service on Azure Local in
  disconnected mode is now generally available; Delos Cloud, T Cloud Public and OCI are
  unchanged.

### Security

- Support bundle v2.5: client application IDs and names, input document, intake
  workbook and source file names are replaced by per-bundle pseudonyms in every file and file
  name; `workspace-structure.json` keeps only the shape, sizes and extensions of client
  folders; intake workbook sheet and column names are dropped (counts only); a final e-mail, IP address and credential pass runs over every value, known secret
  values are masked, and the bundle is refused if one survives. The pseudonym mapping stays
  in the workspace (`wsp/support-diag/local/`). Bundles created before SWAO 1.5 (v2.3 and
  earlier) contain the full text of chat answers: delete them and create a new bundle.

### Fixed

- TUI pickers: the mouse wheel and touchpad no longer move the highlighted option, so
  Enter confirms the option the operator chose. Terminal mouse reporting stays off by
  default and the wheel scrolls the terminal again; wheel navigation is an opt-in per picker
  (`wheelNavigation`), and stray mouse reports are swallowed.
- Service Portfolio TUI: "assess every app" names the app count and total time; a
  confirmation step shows scope, number of apps, estimated duration and LLM calls (Enter
  starts, Esc returns to the scope question). "All" is always confirmed; Top 20 and "none"
  skip the step only with `service_portfolio.confirm_small_scope: false`. The run stops
  before the assessment if the scaffold yields a different app count, the stage line shows
  the scope, and a fast double Enter starts the pipeline once.
- `swao service init`: every app records its intake workbook (`intake.source`,
  `intake.source_sha256`). A second workbook next to an earlier import is refused and nothing
  is written; choose `--replace` (old apps moved to `parked-apps/<timestamp>/`), `--keep`, or a
  new workspace. `--refresh` with another workbook takes the same path. The TUI asks the same
  question, MCP `swao_service_init` takes `on_other_source`, and `swao health-check` warns about
  mixed intake sources or an `app_count` mismatch.

### Known issues

- Ten Azure regions returned by the Azure Retail Prices API (including the new
  `northeastus5` and `westcentralusfre`) have no documented country; their residency stays
  `UNKNOWN`.
- The public release tag and source commit on GitHub show "Unverified": they are signed with
  a key that is not registered on the publishing account. Verify downloads with the signed
  `SHA256SUMS*.asc` files.
- The real-LLM release smoke ran against Anthropic only; the OpenAI leg was not run for
  this release.

## [1.5.0] - 2026-10-25

Minor release. It improves the quality of existing assessments (Java and Spring Boot
coverage, test-code handling, secret masking, compliance evidence, deterministic
portability and cloud-native scores, landing-zone verdicts) and adds Pass 26 code
health and `swao mcp install` for AI clients. It also carries the work merged after
1.4.2 (LLM gateway single source, Portfolio Engagement Hub, field-test fixes) and a
landing-zone catalogue refresh.

### Added

- Pass 26 code health (key `quality`, prefix QUAL) in the default profile: a local,
  deterministic pass with no LLM and, by default, no external tool. It measures lines of code,
  decision points, nesting, duplication (6-line window) and TODO markers over production
  code, lists hard-coded IPs and URLs, and ranks a top-25 file worklist by a composite
  score with owners from CODEOWNERS (last matching rule wins). Output: four application
  KPIs, QUAL-01 to QUAL-07 signals (at most medium), `passes/26-quality.yaml`, optional
  `code_health` KPIs in `portfolio-summary.json`, a publication code-health block (KPI
  tiles, worklist with CSV export, endpoint table) and a hub table column. The composite
  score weights are provisional and may change. Skipped for service apps
- Shared hard-coded endpoint scanner (IPv4 and URLs) used by passes 06, 07 and 26: each
  hit is classified (public, private, loopback, documentation, templated, ...);
  documentation ranges and names (RFC 5737, RFC 3849, RFC 2606), XML namespaces, licence
  hosts and version numbers are not reported; comment-only lines are skipped and URL
  credentials are masked
- `assessment.code_health` in `.swao.yml`: `top_n` (worklist length, 1 to 500, default
  25), `endpoint_allowlist` (hosts, `.suffix`, IPv4 or IPv6 left out of the Pass 26
  endpoint list), and opt-in `tools: [lizard, jscpd]` with `tool_timeout_seconds`.
  Requested tools run with pinned versions (lizard 1.17.x, jscpd 4.x) and their results
  go to `code_health.tools`; the built-in scores stay byte-identical. QUAL-08
  (informational) names a requested tool that is missing, unsupported or failed, and
  `swao health-check` lists both tools. The blocks pass uses the code health result as
  evidence for architecture and testing maturity
- Supported languages page (EN and DE) with the language by pass coverage table and the
  package ecosystem table, generated from the same code as the coverage matrix and
  checked by a test
- Pass 02 detects databases in Java and Kotlin services from JDBC URLs, Spring datasource
  settings, JPA entities, `persistence.xml` and Spring Data JPA repositories (STATE-01,
  new `database_engines`), and Kotlin `object` state (STATE-05)
- `assessment.test_code` in `.swao.yml` (`mode: include | tag | exclude`, optional
  `extra_patterns` and `keep_patterns`; shorthand `assessment.exclude_test_code: true`;
  a contradicting pair is a schema error). The app file wins over the workspace file;
  the default `include` keeps the previous behaviour. `tag` lowers signals whose
  evidence is test code only by one severity step and keeps the original in
  `severity_original` (MAL-03 is never lowered); `exclude` leaves test files out of
  every pass except the secret scan. Test folders come from built-in rules plus
  `pom.xml`, Gradle source sets and vitest / jest configuration. The Setup Wizard has a
  new Test Code step, `swao init` documents the key, and the publication Assessment
  Scope block shows the mode, its source and the test-file counts
- Assessment Scope block shows "Source files scanned", "Test files" and "Excluded
  folders" with a per-folder count, read from the new optional run-manifest block
  `files_assessed.source_scope`
- Language census and coverage in Pass 01: files and non-blank lines of code per
  language (production and test), build manifests at any depth up to 4 (Maven, Gradle,
  sbt, npm, Python, Go, .NET, Cargo, Gemfile, Composer) and a language x pass coverage
  matrix (deterministic, LLM or none). INV-01 names the language with the most
  production code, INV-90 carries the census and INV-91 (medium) warns when more than
  half of the production code has no deterministic analysis. New publication block
  "Language coverage"
- Java SBOM in Pass 05: Maven (parent POMs, `dependencyManagement`, BOM imports) and
  Gradle (Groovy and Kotlin DSL, `gradle.properties`, `libs.versions.toml`,
  `gradle.lockfile`) with batched OSV queries; an offline OSV database via
  `SWAO_OSV_DB_PATH` or `wsp/inputs/osv/`; supplied CycloneDX or SPDX JSON in
  `wsp/inputs/compliance/` feeds the lookup; the Java runtime end-of-life status is read
  from compiler and toolchain settings (Java 21 and 25 added). OSV lookups honour
  `HTTPS_PROXY` and `NO_PROXY`
- Java twelve-factor evidence: TF-04 recognises structured logging (Logback and Log4j2
  JSON encoders and layouts, Spring Boot `logging.structured.format`, logging
  libraries); TF-05 recognises Actuator health, health exposure, probe groups,
  `server.shutdown` and Kubernetes liveness / readiness / startup probes for any stack.
  TF-05 fails only for Spring Boot without health evidence; Quarkus, Micronaut, Helidon
  and Dropwizard health artefacts count, and other JVM services without one stay
  unknown
- Java crypto, egress and state:
  - Pass 08 catalogue: JCA algorithm strings (DES, RC4, HmacMD5, MD5withRSA,
    SHA1with...), BouncyCastle classes, approved PBKDF2-SHA2, scrypt, SHA-2 / SHA-3 and
    HMAC-SHA2 entries, and the weak Spring legacy password encoders. A JCA inventory
    (`assessment.jca_inventory`, informational, at most 50 calls) lists every
    `getInstance` call and BouncyCastle registration without changing the posture
  - Pass 07 scans JVM sources and Spring configuration for hard-coded endpoints (URLs,
    IPv4, Kafka bootstrap lists, Oracle JDBC URLs) and names the HTTP client; one EGR
    signal per host class (public medium, private low, test-only informational) with
    `assessment.hardcoded_endpoints`
  - Pass 02 recognises the JVM session model, Spring Data Redis, in-process state
    (STATE-05) and session affinity (STATE-06); configuration hits record the key, never
    the value. Node-only sources keep the previous output
- Landing-zone readiness service footprint from Pass 01: dependencies (Maven, Gradle,
  npm, pip), compose images, Kubernetes kinds, Helm charts, PVCs, LoadBalancer
  Services, configuration and document mentions, mapped through
  `controls/service-footprint-catalogue.yaml`. The fit uses it with confidence and
  provenance; the publication shows the footprint, a partial-assessment banner and the
  services missing from each target catalogue. Kafka is mapped on MSK, Event Hubs, GCP
  Managed Kafka, OCI Streaming and OTC DMS; AWS EBS provides block storage
- Infrastructure inputs carry a role, current or target: `context.infra_roles` in
  `.swao.yml`, the folder convention `wsp/inputs/infra/{current,target}/`, then file-name
  defaults. Pass 04 reports a signal that cites only target inputs as a target-platform
  gap (at most medium) instead of a contradiction, and target state files produce no
  service dependencies
- `source.vcs.clone_timeout_minutes` (1 to 240) overrides the 10-minute clone deadline
  per app
- Compliance: a not-applicable RAG status. Pass 11 decides controls whose `applies_when`
  does not match as N/A, and controls outside the assessment-type scope as not
  evaluated, before any LLM call; a framework entirely out of scope renders "Not in
  scope"; the hub compliance chart gains an N/A segment; KRITIS_DE sector controls carry
  `applies_when.kritis_sector`
- Passes not run are reported with a reason (`passes_not_run`: not in profile, skipped
  by flag, LLM unavailable or failed, tool missing, disabled, not applicable) in the run
  status, manifest, logs and a publication block, with a data-quality banner for the
  material cases. Degraded passes are recorded as `passes_degraded` (run
  manifest 1.6) and `degraded_passes` (run-status 1.1) with a publication banner
- Stakeholder challenge: `swao challenge --app <app> --run <run_id>` challenges a given
  run; `swao report` and the publication empty states name the challenge of another run
  with the exact command; `swao publish` warns when only another run's challenge exists;
  assess offers a challenge for the new run; the hub shows a current / stale / none
  challenge badge per app
- Chat: `swao_signals` and `swao_signal_detail` state the evidence kind (test code,
  mixed, production, document) and the detection method; the TUI chat checks every
  answer and appends a restating note when it escalates severity or leaves out test
  code or low confidence; the signal index takes at most 60 % of the context
- Analyst 7R override (`disposition.seven_r`) and its source in every portfolio view:
  MCP portfolio tools gain a 7R source column and filter, the hub 7R chart is split by
  source, and the Power BI star gains `seven_r_source` in `dim_app` and
  `fact_app_summary` (bundle schema 1.5.0, additive; refresh the `.pbit` template to
  show it); the portfolio workbook exports `seven_r_source`
- Risk register and compliance control evidence references link to the Evidence Gallery

- MCP server `--host`: the default `localhost` binds 127.0.0.1 and ::1; another
  loopback address binds only itself; a non-loopback host exits 2 unless
  `--allow-remote` is given, which warns that there is no authentication. The banner
  lists the bound addresses
- MCP server request log: JSON lines (time, session, client, method, tool, duration,
  status, error; never arguments or results) in `<workspace>/wsp/logs/mcp-server.log`,
  or in `wsp/logs` next to the SWAO executable when no workspace resolves; `--log-file`
  and `--log-level`; rotation at 10 MB, five files. SIGINT and SIGTERM drain requests
  for up to 5 seconds, stop CLI children and remove the pid file
- MCP tool calls honour cancellation (the CLI child process tree is stopped) and
  `swao_challenge`, `swao_publish` and `swao_service_research_run` send progress
  notifications
- MCP tool profiles (Design 116): `swao mcp --profile starter|assess|full` (5, 14 or
  53 tools; `full` stays the default) or `--tools <list>`, also via `SWAO_MCP_PROFILE` /
  `SWAO_MCP_TOOLS` or an `mcp:` block in the workspace `.swao.yml`; calls outside the
  profile fail with `isError`, and resources and prompts follow the profile. New
  `swao mcp profiles` lists them. SWAO Chat starts its server with `--profile full`
. Server instructions, the welcome tool list and a new `start` prompt with the
  main menu are generated from the active profile
- MCP tools carry annotations (read-only, destructive, idempotent) in `tools/list`, and the
  server reports the title `SWAO`
- `swao mcp install --client kilo|claude-code|cursor|vscode|claude-desktop` registers the
  SWAO MCP server in an AI client's config with a safe writer: strict JSON or refuse (files
  with comments are never rewritten), only the SWAO entry is changed, a timestamped backup
  is taken first, the write is atomic, `--dry-run` shows the change without writing, and
  `--uninstall` removes only the SWAO entry (with a backup). Claude Code uses HTTP on
  localhost. For VS Code the installer writes the project file `.vscode/mcp.json`. `--agent` writes a lean SWAO agent for Kilo and Claude Code. The Setup Wizard
  offers the same client choice, and a new page "Using SWAO from an AI client" (EN and DE)
  describes the setup
- Portability and cloud-native scores are computed deterministically from pass outputs,
  with weights in `controls/migration-scores-catalogue.yaml`; the LLM no longer sets
  `portability_score` and may only add a short `portability_comment`. Cloud-native is
  the weighted twelve-factor coverage (unknown counts 0.5) with `factors_checked` and a
  confidence. Portability combines service availability at two or more sovereign
  providers in the landing-zone catalogues, vendor SDK lock-in, container, IaC and
  egress; components without data are dropped and the weights renormalised, and a score
  with no data is left blank instead of a default. The coverage tiles show the factor
  count and the portability components, and the Methodology section documents both
  formulas
- Portfolio Engagement Hub: `swao publish --portfolio` builds
  `wsp/publications/engagement-hub.html` over every application and service app, with
  a 7R badge and its source on every tile, a KPI summary, a sortable table with a
  type-first filter, charts and a landing-zone fit section. It is the first entry in
  Portfolio Operations and has its own Publish HTML entry; MCP `swao_publish` builds it
  without an app; a single-app publish rebuilds it best-effort (Enterprise).
  `portfolio-summary.json` gains optional hub fields
- Service apps carry a 7R label derived from TIME (Eliminate to Retire, Tolerate and
  Invest to Retain, Migrate and Migrate-Critical to Rehost) with
  `seven_r_source: derived_from_time`; an analyst override wins
- `swao llm-gateway update [--dry-run]` and Tools > Update LLM Gateway: refreshes
  unchanged seeded connectors to the packaged version, keeps edited ones and adds new
  ones; the health check reports when a newer packaged connector exists
- `swao assess --no-lz-fit` runs no inline landing-zone fit even when
  `assessment.landing_zone.targets` is set
- Run without LLM is offered when the gateway check fails (App Assessment and LZ
  Catalog screens); deterministic-only runs are labelled on the complete screen and in
  the publication, and the stakeholder challenge is not offered for them
- The publication shows a "Sample data" warning when a landing-zone readiness run used a
  fabricated snapshot
- Publish HTML app picker: type to filter, scrolling window, and Tab publishes all apps
  in sequence with a summary
- LZ pickers show full provider names with per-cloud guidance and region labels grouped
  under country headers

### Changed

- MCP server workspace precedence (behaviour change, Design 116 REQ-02, owner decision D-3):
  `swao mcp --workspace <path>` now beats the working directory. The order is
  `--workspace`, then the new env variable `SWAO_WORKSPACE` (same meaning as the flag), then
  the workspace found from the working directory, then the saved default workspace. Before,
  a server started inside one workspace ignored `--workspace` for another. When the
  workspace is pinned by the flag or the env, `tools/list` no longer offers the
  `workspace_path` parameter, and a call that still passes one must name the pinned root
  (otherwise the call fails with `isError`). Prompts, completions and resources use the
  same resolver
- MCP tool failures (validation errors, path guard, unknown tool, missing workspace or
  artefacts, licence blocks, non-zero CLI exit) now set `isError` on the result instead of
  returning plain text
- MCP tool descriptions are shorter (at most two sentences) and neutral, without example
  questions or demo IDs; a size budget per profile is enforced in tests. Deprecated tools are no longer listed in `tools/list`; direct calls still work
  in the `full` profile and start with a deprecation notice
- The MCP request log is hidden from the `swao_list_directory` and `swao_read_file` tools

- **Exit code:** `swao assess` exits 1 when a mandatory pass, `compliance_evaluation`
  (pass 11) or `block_assessments` (pass 12), fails on LLM connectivity. Before, a pass
  11 failure exited 0 because the check looked for the wrong pass name. A degraded pass
  11 (some LLM batches exhausted inside the pass) closes the run `partial` and leaves
  the exit code unchanged. Scripts that treat exit 0 as success now see these runs fail

- **Exit code:** `swao challenge` exits 4 on a gateway 401 or 403 and keeps the agent
  reports already completed, marked degraded, with the credential key and the exact
  re-run command; before, it aborted with exit 1 and lost every report
- **Default profile:** 15 passes. The secret scan (key `secrets`, pass 14, Gitleaks
  only) and Pass 26 code health join the default profile; the full malware scan stays
  opt-in and supersedes `secrets` when both are requested. The health check warns when
  Gitleaks is missing
- **MAL-00** (a Pass 14 tool is missing) is informational instead of high and carries
  an install hint
- **`source_files_total`** in the run manifest (`files_assessed`) is the number of
  in-scope source files the passes scanned, not a raw recursive count. Dot-directories,
  dependency folders, build output and fixtures are no longer counted, and in
  `test_code` mode `exclude` the test files are left out too. Counts, including the
  Power BI "files scanned" tiles, drop against earlier runs
- **Source scope:** every pass lists files through one walker. Passes no longer scan
  `.git/` and other dot-directories, `target/`, `build/`, `dist/`, `coverage/`,
  `fixtures/` or .NET build-output `bin/`, and the INV and TF searches no longer match
  inside `node_modules/`; test files are tagged, not dropped, unless `exclude` is set.
  Signals can differ from earlier runs
- **TF-01 is stack-aware:** it recognises the configuration idiom per stack (Spring
  placeholders, `spring.config.import`, `@Value`, `@ConfigurationProperties`, Helm
  `.Values`, Kubernetes ConfigMap / Secret references, Node `.env.example` and
  `process.env`, Python `os.environ` and `BaseSettings`, .NET environment variables)
  instead of scoring a missing `.env.example` High for every stack. Hard-coded hosts
  or literal credentials in packaged configuration fail with file:line (values are not
  echoed); a literal host in the chart default `values.yaml` or a ConfigMap lowers
  TF-01 to partial and is counted in `deployment_default_literal_count`, while
  per-environment `values-<env>.yaml` overlays stay informational; Kubernetes Secret
  name keys and cluster service names are not findings; nothing recognisable is
  unknown and excluded from the pass rate. Node with `.env.example` keeps the same
  signal
- Compliance evidence quality: a GAP that cites only scope or `*-00` signals, or a
  control that expects a missing context input, becomes UNKNOWN (insufficient evidence)
; a GAP is capped at PARTIAL when no cited signal is verified production
  evidence (test code only, low confidence, or LLM-inferred without a file), and every
  verdict rationale ends with its evidence basis; failed LLM batches leave their
  controls UNKNOWN and mark the pass degraded instead of complete
- Publication `contract_version` 1.2 (adds the not-applicable RAG status; readers
  accept 1.0 to 1.2)
- Crypto and IAM catalogue matching uses word boundaries and case rules, skips
  generated, minified and large files and base64 runs, and counts bare acronyms only in
  call or assignment context. All hits are kept with a production / test split
  (signals cite up to 10 locations); weak crypto found only in test code is Low and no
  longer blocks migration, and an IAM provider referenced only from tests is
  informational. SHA-1 in TOTP (RFC 6238), HMAC-SHA1 and content checksums is
  rated by context exceptions. The "no cryptographic primitives" fallback fires
  only when nothing was found and states the languages and files scanned; approved
  catalogue entries emit positive signals
- Pass 01 coverage matrix claims LLM coverage only where a prompt includes source files

- LLM connectors have one source: the packaged connectors are seeded into the workspace
  `wsp/inputs/llm-gateway/` (setup, `swao init`, TUI start) and are read from there
  only; the runtime fallback to the bundled copies is removed. An empty folder is
  re-seeded, and the health check re-seeds or warns. Every screen reads the same list

- The portfolio hub moved from `apps/engagement-hub.html` to
  `wsp/publications/engagement-hub.html`; the old path keeps a redirect page
- Geography `europe` means the 27 EU member states; `eu` is a deprecated alias that
  prints a note; Switzerland, the United Kingdom, Norway, Iceland and Liechtenstein are
  geographies of their own
- The Setup Wizard no longer has an LZ Targets step; the LZ pickers prefill from the
  last run and no longer write `assessment.landing_zone.targets` to the app `.swao.yml`;
  an App Assessment with no targets selected runs no fit
- Portfolio Operations leads with the Engagement Hub and names Landing Zone Readiness in
  full; its guidance follows the highlighted item
- Azure non-customer regions (canary, staging, internal) are excluded from the LZ
  catalogue and pickers
- The Tools menu is renumbered: LLM Gateway is key 4
- Health check logs every check result to its NDJSON log and writes nothing into a
  directory that is not a workspace
- MCP server: `swao mcp --http` no longer kills whatever process holds the port. A busy
  port exits 1; when a SWAO server already runs there the message names its pid and
  suggests `--replace`, which stops only a verified SWAO server from the pid file
  (servers from 1.4.2 included); SWAO Chat attaches to the running server
- MCP tool calls run asynchronously, so a long assessment no longer blocks other
  requests

### Fixed

- Landing zone fit: when the only missing services are requirements evidenced by
  documentation alone (low confidence, from the service footprint), the overall verdict
  is NEEDS_VERIFICATION instead of BLOCKED; each service keeps its own verdict and the
  confirm note
- `swao mcp install --client`: the atomic config rename is retried briefly on Windows
  while an antivirus scanner or the search indexer holds the file open
- Pass 02 no longer treats Java or Kotlin files of a React Native or Android app as a
  JVM service
- Pass 07 reports every host of multi-host MySQL, MariaDB and PostgreSQL JDBC URLs,
  including replication and load-balance URLs
- Claude Desktop config patching (the `swao mcp install` path without `--client` and the
  Setup Wizard) no longer replaces a config file it cannot parse with a fresh one; it
  reports an error and leaves the file, including other servers and settings, untouched

- `source.vcs.subdir`, `token_scheme`, `git_proxy` and `ssl_verify` were dropped when
  `.swao.yml` was parsed; passes scanned the whole clone
- A `--type` override now reaches the Pass 11 applicability check
- APP-REG-01 counts compliance controls (it read a field the runtime does not write);
  `COMPLIANT` / `NON_COMPLIANT` are recognised outcomes
- APP-TCH-01 reads the Java runtime end-of-life status, so Java services get a runtime
  score
- Signal evidence links resolve to the Evidence Gallery; unresolved references render
  unlinked, and absence statements are plain text and not counted as unresolved

- VAT identifiers use one shape per country, so German words are no longer redacted as
  business identifiers, and evidence ids stay intact in the post-run scrub
- Post-run scrub: a redacted bare IP in a YAML file stays a quoted string instead of
  turning into a list
- Setup Wizard keeps an existing connector with a TLS block when an endpoint is entered
  again
- Windows clones: long paths, no interactive credential dialog, a fast authentication
  failure with token guidance, and a path-too-long diagnosis
- Licence counter: a failed post-run step is logged as `.failed` and warns once that
  the run was not counted; state writes are atomic; a corrupt state file is kept and
  reported instead of reset
- Support bundle pass summary counts LLM-pass signals by outcome instead of "unknown"

- MCP HTTP transport: a failing request no longer affects the server, unhandled
  rejections are logged without exiting, idle sessions close after 30 minutes and an
  unknown session answers 404
- `swao install-playwright` fails fast with an offline route when Node.js or npx is
  missing
- `swao support-bundle` falls back to the saved workspace, else writes a reduced bundle

- LLM assessment: legs without pricing are left out of the cost ranking instead of
  ranking cheapest
- Setup Wizard names LLM connectors it skipped
- Service research feeds use the proxy-aware fetch (`HTTPS_PROXY`, `NO_PROXY`)
- Service assessment complete screen no longer glues lines together or spills past the
  header

### Security

- Detected secret values are masked at the source and in every output channel (WSP
  signals, risk register, publication, chat, MCP output, Power BI exports); the masked
  form keeps at most the first two characters and the length
- Hard-coded credentials are masked before any LLM call and in report output (new
  redaction class `credential`); references such as `${VAR}` are left alone; values in
  JSON-escaped quotes are covered
- LLM traces are masked when written, including traces outside the run directory

- Support bundle 2.4 replaces client hosts, URLs, absolute paths and file names with
  per-bundle placeholders, drops key-suffix and authorisation fields, keeps only the
  length of chat messages, and states what it redacts; LLM attempt events no longer log
  an API key suffix
- MCP HTTP transport validates the Host and Origin headers (403 otherwise) against DNS
  rebinding
- Dependencies: zod 4.6.7 across the tree (CVE-2023-54404; `module-framework` moved from
  zod 3), ip-address 10.7.4, fast-uri 4.2.3, fastify 5.12.7 and vitest 4.1.12 (dev),
  each pinned below the next major; the Black Duck scan exclusions cover the example
  workspace at its current location
- undici 8.12.3 and body-parser 2.4.0 (HIGH GHSA-xjj6-f33q-929c and GHSA-27r3-jxmh-p828);
  the release audit gate runs a real HIGH-level audit again: under pnpm 11 the
  `--ignore` form audited nothing, accepted advisories now live only in
  `auditConfig.ignoreGhsas` and a new audit gate rejects the flag
- The undici range declared by the LLM providers module and the undici override of the
  documentation scripts now start at 8.12.2, so no manifest or lockfile allows a version
  affected by GHSA-xjj6-f33q-929c

### Known issues

- The Power BI templates (`swao-report.pbit`, `swao-portfolio.pbit`) do not yet show the
  data added in this release (code health, compliance N/A, deterministic portability and
  cloud-native scores, test-code tagging, the 7R label source). They still refresh, but
  read a fixed column count and drop the new columns. The portfolio template may fail to
  refresh on a multi-app bundle because dimension rows repeat per app. The refresh is
  specified in Design 118 and tracked as - Landing-zone catalogues (refreshed 2026-10-25): eight Azure regions have no
  documented location on any Microsoft page and keep residency UNKNOWN
  (israelnorthwest, malaysiasouth, portland, southcentralus2, southeastus,
  southeastus3, southeastus5, southwestus); the curated Delos catalogue could not be
  re-verified and reaches the 90-day age threshold on 2026-11-09

---

## [1.4.2] - 2026-10-21

Patch release from a field test of 1.4.1 on a corporate network with a self-hosted,
OpenAI-compatible LLM gateway behind a self-signed certificate chain.

### Fixed

- Assessment start check (application and landing-zone assessments): calls
  `{base_url}/v1/chat/completions` like the provider (a `base_url` ending in `/v1` is
  kept), pings the model configured for the run instead of the connector default, and
  honours `tls.reject_unauthorized: false` of the connector. It no longer reports
  HTTP 404 for OpenAI-compatible connectors whose `base_url` has no `/v1`
- Setup wizard connectivity check: pings the model selected in the LLM step and uses
  the connector's TLS and proxy settings
- LLM requests that fail on an untrusted TLS certificate are no longer retried six
  times; they fail at once and name the fix (`tls.reject_unauthorized: false` or
  `tls.ca_bundle` in the connector file, or `NODE_EXTRA_CA_CERTS`)
- Setup wizard Init step uses the folder SWAO was started in as the portfolio root
  instead of asking for a directory; a workspace created in a sub-folder was not found
  by the health check and the support bundle
- Health check: no configured LLM is reported as WARN ("LLM passes will be skipped")
  instead of OK and does not count as a failed probe; a missing `git` is WARN unless
  an app declares a VCS source
- Setup wizard: MCP Client step hint lines no longer render side by side;
  step headers no longer show a hard-coded step number that disagreed with the
  stepper
- Terminal screens that stream child output (assessments, stakeholder challenge) no
  longer show Node process warnings; the "TLS certificate verification disabled"
  warning is logged once per connector instead of on every LLM call

### Security

- Bedrock provider: the "model does not support tool use" detection no longer uses a
  backtracking regular expression on provider error messages (CodeQL
  js/polynomial-redos)
- Documentation site build dependency `vite` updated to 6.4.5

---

## [1.4.1] - 2026-10-20

First public release of the 1.4 line; v1.4.0 was an internal build and was not published.
Contains everything listed under 1.4.0 below.

### Fixed

- Pass support catalogues are found inside the bundled release binaries; Pass 03,
  05, 08 and 21 no longer fall back to "catalogue not found"

---

## [1.4.0] - 2026-10-19

Minor release: Service Portfolio Assessment, a new assessment type that assesses
third-party, SaaS, and COTS application portfolios from an Excel inventory with no
source code required, plus the hardening round:
licence tiers aligned across the three editions, a Community binary without Consultant
or Enterprise content, one request layer with retries, timeouts, and a concurrency limit
for every LLM provider, one run-status lifecycle for every run type, landing-zone targets
in `.swao.yml`, and validated, workspace-confined MCP tools.

### Added

- Pass support catalogues with a two-tier model: product defaults in
  `pass-catalogs/` (PII patterns for Pass 03, runtime end-of-life data for
  Pass 05, crypto algorithms for Pass 08, IAM providers for Pass 21), merged
  with workspace overrides in `wsp/inputs/pass-catalogs/`; on an id collision
  the workspace entry wins
- Pass 21 IAM detection (opt-in): recognises German public eID and identity
  providers such as BundID and ELSTER from imports, configuration keys and
  environment variables
- Pass 08 detects weak or deprecated algorithms from the catalogue in Java,
  Python, .NET, Go and Kotlin sources as well as JavaScript and TypeScript
- Pass 03 deterministic PII pre-pass for German social-law and health-data
  identifiers when no LLM is configured (`DATA` signals)
- Pass 05 runtime end-of-life detection from build files (Gradle, Maven,
  pyproject, `.nvmrc`, Dockerfile)
- Community frameworks SGBX_DE (social data protection, SGB X sections 67-85)
  and BSI_TR_03107 (eID trust levels and qualified signatures)
- Portfolio hub publication: cross-link grid to every app publication
- `service` assessment type registered in the assessment type router, with a
  Community tier feature gate (`service-assessment`)
- TUI Select Assessment Type lists Service Portfolio Assessment as entry [2]
; selecting it opens the intake screen
- `swao service init --from intake.xlsx [--mapping column-map.yaml]`: scaffolds one
  `apps/<id>/.swao.yml` per intake row with `assessment.type: service`
- Custom intake column mapping with Zod validation
- Combined ID/name cell parsing and operational flags (restricted, decommissioned,
  unused, inactive)
- PII guardrail: contact, phone, and email columns are stored as presence booleans
  only; personal-name vendor values are redacted
- SWAO-INFRA-CAT Tier 1 catalogue under `controls/infra-catalogue/` with
  prefix, vendor, and product-name classification plus workspace Tier 2 overrides
  and site mapping
- Cluster detection consolidates identical rows into one assessment
- SCAFFOLD signal catalogue written to `wsp/signals/scaffold-signals.json`
- Health check probe 17/17: intake column-mapping validation
- `swao service research [--app <id>] [--refresh] [--dry-run]` (Pass 24 RESEARCH): hydrates
  per-app research stubs from NVD, endoflife.date, CISA KEV, BSI WID / CERT-Bund, OSV.dev,
  and VirusTotal (own `VT_API_KEY`), with rate limits, cache periods, and per-topic
  confidence plus `confidence.json`; only vendor, product, version, and OS data are sent

- `swao assess` runs service apps (`assessment.type: service`) through the service pass
  profile: INV, STATE, TF, and EGR are skipped (no source code), DATA, SBOM, CRYPTO,
  DYNAMIC, and MALWARE run only when their inputs exist, with service-mode DATA and CRYPTO
  runners for intake data fields, data-flow documents, and config files; runs record
  `assessment_type: service`, `latest-service.txt`, and `scope-coverage.json`
- SWAO_APM community framework (approved, closes ): 11 domains, 72 controls,
  `domain_weights` and TIME rules in `framework-meta.yaml`; deterministic per-app health and
  risk scores, a TIME recommendation (Tolerate / Invest / Migrate / Migrate-Critical /
  Eliminate), and `wsp/portfolio-summary.json` rebuilt after each service assessment or
  research run
- Health check probe 18/18: SWAO_APM domain_weights integrity
- Pass 25 BINARY: offline static analysis of supplied installers (PE headers,
  architecture, .NET and Visual C++ runtime vintage, Authenticode signer and timestamp,
  MSI Property table) with BINARY.* signals (UNSIGNED, EXPIRED_CERT, LEGACY_RUNTIME,
  LEGACY_ARCH, COMPILATION_DATE_ANOMALY); feeds VirusTotal, service CRYPTO, and SWAO_APM;
  no new dependencies
- Lift-and-shift cloud cost estimate per service app (cheapest fitting Azure / AWS
  general-purpose size from an embedded, dated price table); reported in EUR by default,
  other currencies via `service_portfolio.cost.currency` and `exchange_rates` in the
  workspace `.swao.yml`; unit-suffixed memory and disk values in the intake are
  normalised
- Portfolio analytics in `wsp/portfolio-summary.json`: integration graph with fan-in and
  blast-radius tiers (`wsp/inputs/integration-graph.json`), a 5-wave migration plan
  (`wsp/reports/migration-waves-YYYYMMDD.md` / `.csv`), and vendor consolidation groups
  with opportunity scores; `swao service research` records a delta report against the
  previous snapshot (`wsp/reports/portfolio-delta-YYYYMMDD.md`, 4 snapshots kept)

- `swao service export` (Enterprise, `service-excel` + `bi-export`): 14-sheet portfolio
  workbook `wsp/reports/swao-portfolio-YYYYMMDD.xlsx` and 9 star-schema tables
  `wsp/star-schema/portfolio-*.json` with Zod row schemas; the PowerBI templates stay
  Application Assessment only
- HTML publication for service apps: section guards per assessment type, service blocks,
  Integration Hubs, Migration Roadmap, and Vendor Landscape blocks; engagement hub cards
  show TIME, CVE, and end-of-life status
- Health check probes 19-25 for service workspaces (service workspace, research cache,
  vendor catalogue, cluster detection, PII scrub audit, delta snapshots, SWAO_APM
  controls); 25 probes in total
- Support bundle for service workspaces: service artefacts plus a second PII redaction
  pass documented in `redaction-log.txt`; phone-number redaction in core
- TUI: run the service assessment from the Service Portfolio screen and show the skipped
  pass count
- Documentation (EN + DE, VitePress): Service Portfolio Assessment (8 pages), the four
  assessment types, all analysis passes (overview plus one page per pass), the community
  frameworks (overview plus one page per framework), v1.4.0 release notes; sidebar
  numbered like the TUI
- Service intake location `wsp/inputs/service-intake/`: without `--from`, `swao service
  init` uses the single `.xlsx` there (Excel lock files ignored) and a `*column-map*.yaml`
  next to it as the column map; no workbook or several workbooks stop the command with an
  error that names what was found, never a prompt
- `swao service init` prints the recognised intake columns (field and column letter) and
  warns when the OS, app name, or vendor column is missing
- `swao service rank [--top <n>] [--json]`: service apps in assessment priority order
  (SWAO_APM risk, then integration fan-in, then ID; decommissioned, unused, and inactive
  apps left out) for top-N runs and CI loops over `swao assess --app <id> --type service`

- `wsp/portfolio-summary.json` records per app `assessed`, `evidence` (`sufficient` or
  `insufficient`), and `evidence_missing`, plus `assessed_count` and
  `insufficient_evidence_count`; engagement hub cards show "Not assessed" and "Evidence:
  insufficient" badges
- LLM egress redaction logs a `provider.llm.egress.redacted` event with provider, model,
  and counts only, never text or values
- `swao service init` normalises German and mixed-language intake terms (criticality, TIME,
  classification, department and function names) to English values and keeps the
  client's wording next to them; `service_portfolio.glossary` in the workspace `.swao.yml`
  overrides the built-in glossary
- MCP tools for Service Portfolio Assessment: eight read tools (`swao_service_portfolio`,
  app, research, waves, vendors, delta, scaffold, runs) and three write tools (init,
  research run, and the Enterprise export)
- LLM-augmented service research in every tier for vendor profile, certifications, data
  residency, and breach history: answers are validated, model-cited sources are marked
  unverified, topic confidence is capped at medium, and structured findings raise the
  RES-10 to RES-14 and `VENDOR.BREACH_HISTORY` signals; `swao service research
  --skip-llm` turns it off
- Combined portfolio view: `wsp/portfolio-summary.json` lists application apps next to
  service apps with `assessment_type`; application apps are scored from their latest
  usable run with a TIME label from the 7R recommendation, and waves, integration graph,
  and vendor consolidation cover both types
- Service cost estimate prices from the Azure Retail Prices API and the AWS Price List
  API with Linux and Windows prices (`lz-catalogues/prices/vm-prices.json`), refreshed by
  `swao lz catalogue update` (`--skip-prices` skips it)
- Landing-zone targets in `.swao.yml`: `assessment.landing_zone.targets` in the workspace
  or app file (`<provider>:<region>` or `<provider>:<geography>`, one geography model for
  every catalogue) drives the LZ Catalog run, the inline fit of an Application Assessment,
  and the TUI; the Setup Wizard has an LZ target step
- `run-status.json` in every application, service, and LZ catalogue run folder: `started`,
  then `complete`, `partial` (skipped LZ targets or failed passes), `failed`, or `aborted`
  (also on Ctrl+C, termination, and unexpected exit), with the targets of the run; readers
  skip unusable runs
- `swao report --run <id>` for application and landing-zone-catalog reports; an unknown,
  malformed, or wrong-type run id exits 1 without writing a report
- `providers.llm.max_concurrency` (default 4, 1 to 64) limits LLM requests in flight per
  endpoint; the app `.swao.yml` wins over the workspace file and the connector. Pass 11
  sends its batch prompts concurrently within that limit
- Health check probe 15 validates the bundled and workspace LZ catalogues (metadata,
  structure, age, geography coverage) and the configured targets
- Tool calling for the Ollama and Bedrock providers in SWAO Chat
- The five reference catalogues under `controls/` (vendor SDK, database compatibility,
  legacy indicators, licence risk, sovereign service) are read by the passes; a missing
  or invalid catalogue is recorded as skipped
- COBIT 5 community framework re-authored in original wording and shipped again
- `swao assess` logs every post-pass step with its duration
  (`assess.post_run.<step>.start` / `.complete`) and rebuilds the portfolio summary after
  each complete or partial run

### Changed

- TUI main menu and Help screen describe the four active assessment types:
  Application / Service Portfolio / Landing Zone Catalog / LLM
- Passes run in one canonical order: COMP sees DYNAMIC, SCOPE, MALWARE, and the current
  LZR result; LZR runs before SYNTH; BLOCKS runs last with this run's SYNTH context. The
  LZR advisory verdict can now shift the 7R recommendation
- `--skip-llm` guarantees that no LLM call is made; an unusable LLM answer degrades the
  pass (`invalid_llm_response`, SYNTH-00) instead of aborting the run
- Pass 11 COMP uses the workspace `assessment.regimes_active` list when an app has none;
  the app list always wins
- `swao framework install` copies into `wsp/inputs/catalogs/community/`, the folder
  Pass 11 reads
- Publications without a configured `publication.classification_band` show the product
  name in the classification band instead of an internal company label
- Service Portfolio TUI: the intake path is pre-filled from `wsp/inputs/service-intake/`,
  the column-map question says that Enter detects the columns from the header row, and one
  scope question (top 20 by risk, every app, or scaffold and research only) is followed by
  init, research, assessment, and the Enterprise export without further prompts, with
  shared progress bars, elapsed time, ETA, capped live output, and Esc to cancel (finished
  apps are kept)
- Service apps get one empty `apps/<id>/ingestion/` drop folder instead of hint
  subfolders. Pass 00 reports new, changed, and unchanged documents and, in every
  assessment type, references installers anywhere under `ingestion/` instead of copying
  them; Pass 25 BINARY analyses them in place. Documents enable service DATA; installers
  and SBOMs enable CRYPTO, SBOM, and MALWARE; existing hint folders keep working
- Research topics with nothing to look up (CVE without vendor, product name, and OSV
  package; end of life without OS) are recorded as `skipped` with `skipped_reason:
  no_input` and `missing_inputs` instead of low confidence; the research summary prints
  the composite confidence and one line per topic
- SWAO_APM: a TIME label without end-of-life and CVE evidence, and not decided by the
  operational status, carries the reason prefix "insufficient evidence" and is left out of
  the portfolio risk mean; `bsi_advisories` scores only a completed feed match, and an
  empty integration list counts only when the intake had an integration column
- Licence tiers aligned for every entry point (CLI, TUI, MCP): SWAO Chat, the MCP server,
  and MCP registration (`swao mcp install`, `swao init --mcp`, Setup Wizard step) are
  Enterprise; `swao generate-tf` is Enterprise; `swao publish --portfolio` is Enterprise
  (coming soon). A missing licence prints a `[LICENSE]` message and exits non-zero
  instead of a stack trace or a hang
- HTML publications are Consultant+ for every assessment type (`swao publish --app`,
  `--lz`, `--llm`, `--combined`, `--block-profile`, and `swao report --format html`);
  running assessments of every type stays Community
- Power BI `.pbit` templates are Consultant+: the Community binary does not package them
  and Community `swao init` does not write them; `swao export` still writes the star
  schema in every tier; `swao service export` stays Enterprise; Community `swao lz
  catalogue update` prints a Consultant licence message
- Community binary packages no Consultant or Enterprise content (Power BI templates,
  premium frameworks, PDF renderer data) and no internal text; the Enterprise service
  export is not part of the Community and Consultant builds; licence messages and help
  texts match the runtime gates
- MCP registration copies only SWAO binaries, uses the platform's stable binary name of
  the running tier, and never overwrites a binary of another tier; probe 3 recognises
  node-registered entries
- Every LLM provider (Anthropic, OpenAI, Ollama, open-LLM gateway, Bedrock) uses one
  request layer: 6 attempts with 3 to 48 s back-off on 408, 429, and 5xx, a per-attempt
  idle timeout (`SWAO_LLM_IDLE_TIMEOUT_MS`, default 120 s), a 600 s cap per attempt, and a
  `waiting` event every 60 s; SWAO Chat uses at most 3 attempts; usage and cost are
  returned per call
- Replaced event codes (see `docs/runbooks/log-events.md`): `provider.bedrock.retry` is now
  `provider.llm.bedrock.retry`; `provider.llm.anthropic.tool-call-attempt` is now
  `provider.llm.anthropic.attempt` with `kind: tools`; the app-scope
  `provider.llm.gateway.ok`, `provider.llm.gateway.http-error`, and
  `provider.llm.gateway.empty-response` are now `provider.llm.open-llm-provider.ok`,
  `.http-error`, and `.empty-response`. Every provider writes
  `provider.llm.<provider>.attempt|waiting|timeout|http-error|retry|ok|error|connectivity-failure`
  to the portfolio log and, in an app context, to the app log
- An LZ catalogue run continues past a failing target (for example an unknown region),
  logs it, and closes as `partial`; skipped targets are shown in the LZ report, the HTML
  publication, and the engagement hub. `assessment.lz_cat_targets` is deprecated and
  still read
- The community framework list, the SWAO-INFRA-CAT built-in list, and the LZ catalogue
  list are built from each artefact's own metadata; `_registry.yaml` and
  `lz-catalogues/index.json` are retired
- `swao init` writes the workspace `.swao.yml` when it is missing and never overwrites it;
  `swao init --reconfigure` without `--name` reconfigures the workspace only and creates
  no app
- Health check: a missing credential vault is a WARN; the SWAO MCP probe reports a slow
  binary separately from an unreachable one
- MCP: all 55 tools validate their input with one schema each and advertise the
  `inputSchema` generated from it; `serverInfo` reports the build version
- Service portfolio headline figures (risk score, TIME distribution) cover assessed apps
  only; `swao service rank` and the wave views mark not-assessed apps; the DORA ICT
  register lists apps with a third-party vendor only
- Sourced reference data: sovereign-service verdicts with vendor sources and review dates,
  LZ residency pins from provider documentation, LZ catalogue certification vocabulary

- Support bundle records challenge iteration statistics for application and LZ
  challenges
- `pnpm test` runs the workspace packages one at a time and process-spawning tests in a
  sequential project, with a 20 s default test timeout

### Fixed

- Licence check caches the machine hardware id per process, so test runs no
  longer spawn the hardware lookup once per test
- EC_CSF and SECNUMCLOUD catalogues load again (evidence `signal:` key accepted); every
  bundled catalogue is loaded in a test
- Pass 23 LZR derives the provider from the selected landing zone, reports warning-level
  results, and parses JSON plans; synthetic fixtures replace the deleted examples
- Pass 00 references installers instead of copying them into the intake folder
- Pass 10 DYNAMIC signal IDs are unique; Pass 05 OSV severity, Pass 06 nested Terraform
  roots, Pass 08 AES-GCM signal and no-primitive fallback, Pass 09 current-run LZR
  verdict
- Pass 24 RESEARCH and Pass 25 BINARY signal and parsing gaps
- Landing-zone fit uses workspace catalogue copies; C5 certification naming aligned; `lz
  catalogue list` shows workspace-only providers
- `swao service init` keeps the full identity text as the app ID when the cell has no
  `(`, so distinct rows no longer collide on a duplicate ID
- Test infrastructure: hidden core tests run again, a synthetic demo run replaces the
  deleted example run, provider tests no longer reach the network
- Intake header detection without a column map: exact aliases first, then prefixes at a
  word boundary (long OS or programme headers are recognised, "Migrationsprojekt" is not
  "migration"); phone, e-mail, contact, and "Hersteller Support" headers are always
  presence-only PII columns and never the vendor name; "Active Memory" maps to
  `active_memory_mb`; without a separate name column the identity column is read as the
  combined `ID (Name) notes` form
- Identity cells: the app ID is the code before `(`, cut at the first operational flag
  phrase and at a spaced dash; the name is the bracket text; note text never reaches the
  ID or the name; single "nicht starten" or "nicht löschen" phrases and flags inside the
  brackets are recognised; umlauts are transliterated and dash runs collapsed.
  `swao service init` lists existing service apps that the intake no longer produces and
  leaves them untouched
- The setup wizard, `swao init --mcp`, `swao mcp install`, and health-check probe 3 update
  every Claude Desktop config that already has a SWAO entry, not only one
- Health check: one failure definition drives the NDJSON event, the exit codes, and the
  setup wizard summary; the service probes log `probe.start` before each
  `probe.complete` and time each probe on its own; the IaC toolchain probe prints
  the Terraform version correctly
- `swao assess` without a provider key warns and skips the LLM passes instead of hanging

- The LZ Sovereignty Challenge reads single-target fit results; a run without fit
  results is reported as not applicable without an LLM call
- Reports, publications, MCP `swao_read_challenge`, the support bundle, and the Publish
  screen embed only the challenge of the reported run
- The Enterprise and Consultant text reports no longer claim Community Edition when no
  challenge was run; the note names the required tier
- `swao assess --portfolio` and `swao report --portfolio` run every app in the binary,
  and the binary no longer spawns itself with `node -e`
- `swao export --no-bom` and `--no-templates` take effect
- SWAO Chat shows MCP errors instead of empty results; a failing tool call is returned
  to the model instead of ending the turn
- `health-check --json` runs each probe once
- Reports, publications, and the engagement hub normalise dashes at every text sink and
  show a localised `n/a` placeholder for missing data
- Service runs apply Kubernetes and service-mesh blind spots only with container
  evidence

### Security

- Pre-LLM redaction runs in every LLM driver, including Ollama and the gateway path,
  through one `scrubForEgress` helper; the audit gate checks all five network drivers

- JSON embedded in publication `<script>` tags escapes `<`
- MCP file tools read only inside the workspace root; a caller-supplied
  `workspace_path` must be a SWAO workspace root; `app_id` is validated on every tool;
  one credential exclusion list applies to source paths; service init inputs are
  checked
- MCP `swao_portal_query` runs in-process, accepts loopback hosts only, and follows no
  redirects
- The support bundle replaces the home directory, user name, and host name in every
  file it writes
- Console log lines strip line breaks and control characters (log injection)

### Known issues

- An unexpected internal error in a short-lived Enterprise command writes a crash log
  but can leave the process running; stop it with Ctrl+C

---

## [1.3.1] - 2026-10-09

Patch release: challenge-pass YAML parse fix, Community Docker binary-wrap, GPG release
signatures, fast-jwt CVE fix, license request Ctrl+C fix, BlackDuck stale-scan
documentation.

### Fixed

- LLM-assessment challenge pass: relax YAML block-sequence heuristic so claude-sonnet
  correctly parses C1 application-agent responses; parse_valid_rate was 0 on all 5 C1
  passes
- release-community.yml Docker publish: apply binary-wrap pattern to Dockerfile.community
  so the container uses the pre-built binary instead of running pnpm install in a no-op
  environment
- TUI license request: write output to file on success; previously Ctrl+C closed the app
  instead of copying the request payload

### Security

- GPG detached signatures (.asc) added to all release binary artefacts in
  release-enterprise.yml, release-community.yml, and release-consultant.yml
- fast-jwt upgraded to 6.3.4 via pnpm override to fix CRITICAL CVE-2026-34950
  (RSA to HS256 algorithm confusion via non-whitespace key prefix) and MODERATE
  GHSA-687g-22h4-j4w4 (clockTolerance bypass); transitive via module-html-portal

---

## [1.3.0] - 2026-10-08

Minor release: support bundle v2.3, kilo.ai MCP integration (Phase 1), duration_ms
observability, --fail-on exit-code gate, kilo-context export, LZ verdict fix,
NODE_ENV production flag.

### Added

- Support bundle v2.3: NDJSON activity cache, connector metadata inventory,
  challenge-agent registry, 7-day error-context retention; `swao support-bundle`
  command
- kilo.ai MCP integration Phase 1: `.kilorc` descriptor, install guide, MCP
  streamable-HTTP endpoint at `/mcp`; client workspace scaffold for kilo.ai Phase 2
  assessment
- `swao export --format kilo-context`: emit WSP as kilo.ai context YAML for
  in-IDE sovereignty queries
- `--fail-on` flag: exit non-zero when assessment findings meet severity threshold;
  enables CI/CD gate use of SWAO output
- `duration_ms` field on all assessment events alongside existing `elapsed_ms`;
  aligns with Design 098 event schema
- Startup heartbeat in `open-llm-provider` for cold-start observability

### Fixed

- LZ verdict sections missing from catalog output; `regionSummaries.length > 0`
  guard corrected
- Binary entry point sets `NODE_ENV=production` to suppress dev-mode warnings
  and enable production optimisations

### Changed

- SWAO CI/CD runbook updated with MCP smoke-test checkpoint

---

## [1.2.4] - 2026-10-05

Patch release: security patches (Dependabot, CodeQL), client PoC connector fixes
.

### Fixed

- `buildFetchDispatcher` and inline class dispatcher now honour `NODE_TLS_REJECT_UNAUTHORIZED=0`
  env var; undici `ProxyAgent` does not read that env var via its own TLS stack
- `parseConnectorYaml` accepts YAML with a leading UTF-8 BOM; `js-yaml` strips it per YAML 1.2
  spec; BOM-prefixed connector YAML written by `SWAO-Session-Setup.ps1` pre-v1.10 silently
  failed to resolve the connector -- v1.11 writes BOM-free
- CodeQL `js/double-escaping`: `decodeXmlEntities` (transformer.ts) now uses a single-pass
  regex switch; eliminates double-unescaping of `&amp;lt;` chains
- CodeQL `js/polynomial-redos`: `gateway-probe.ts` token-expiry check replaced `access
  token.*expired` regex with two `lc.includes` calls; linear time, ReDoS-safe
- `undici` override raised to `>=8.10.2` in scripts/; installed 8.11.2 (10 Dependabot alerts)
- `brace-expansion` raised to 5.0.12 in the paid-edition lockfile (3 Dependabot alerts)
- `proxy-addr` raised to `>=2.0.8` (CRITICAL GHSA-jqcg-44mw-7w3h via MCP SDK>express)
- `source-map-js` raised to `>=1.2.2` (HIGH GHSA-68fv-2mgg-jv7q via vitest>postcss)
- `sprintf-js` and `braces` (no patch available) added to `auditConfig.ignoreGhsas`; dev-only
  transitive deps, not shipped in binaries

### Added

- TLS env var test suite for `buildFetchDispatcher` covering no-proxy, proxy, and regression
  cases; added to `open-llm-provider.test.ts`
- BOM connector YAML test confirming `parseConnectorYaml` accepts BOM-prefixed input

### Changed

- `SWAO-Session-Setup.ps1` v1.11: BOM-free connector YAML write; client-neutral naming
- `SWAO-Assess.ps1` v1.7: client-neutral naming throughout

---

## [1.2.3] - 2026-10-04

Patch release: SWAO Chat UX, MCP stability, smoke and test infrastructure, observability gaps
.

### Fixed

- SWAO Chat message history pane overflows terminal when > 5 messages exchanged; sliding-window
  line cap applied in `ChatScreen.tsx` to keep input prompt always visible
- `swao_challenge` MCP tool returned only the challenge directory path, not the file content;
  `handleChallenge` now reads and returns the YAML text
- `binary-e2e.test.ts` referenced stale binary name without `-x64` suffix; all E2E tests
  silently skipped; correct name applied
- Health-check [4/16] `community-frameworks` probe shows "no catalogs at ..." INFO when
  frameworks are bundled in the binary; `bundled_count` field added to probe result; formatter
  now shows "ok -- N bundled frameworks available" when `bundled_count > 0`
- Smoke G2 diff compared cross-run-type pairs (app vs. LZ) and emitted spurious "Provider
  changed" warning; now captures run IDs after C1 and C3 steps and passes `--run1 / --run2`
  explicitly for same-type comparison
- Smoke OpenRouter leg used deprecated model; updated to `meta-llama/llama-3.3-70b-instruct`


### Added

- `build-community.mjs` runs `--version` + JSON-parse smoke check on the finished bundle
  before script exits; silent bundle breakage is now caught at build time
- SWAO Chat `fetchPortfolioContext` pre-loads challenge findings via `swao_read_challenge` as
  the 8th MCP tool; challenge data is available in the chat system prompt from session start

- `SetupWizard` emits `setup.wizard.step.*` events at each observable phase
- `AppAssessmentScreen` emits `assess.app.select.confirmed` event when the user confirms the
  application selection
- `LzAssessmentScreen` emits `assess.lz.frameworks.confirmed` and `assess.lz.region.confirmed`
  events at framework and region selection steps
- App persona reports (technical, exec, compliance, finops, migration-manager) now include a
  per-persona "Challenge Assessment" intro section and a conditional "Stakeholder Challenge
  Findings" section rendered from `combined.yaml` (new) or individual `AA_*.yaml` challenge
  files; section fully omitted when no challenge was run -- no empty pages

### Changed

- TUI header version sourced from `SWAO_VERSION` exported by `branding.ts`; no version
  literals remain in render code

---

## [1.2.2] - 2026-10-03

Patch release: 31 field bug fixes from the client PoC run + smoke script improvements
.

### Fixed

- Connector `open-llm` not registered in v1.2.1 -- use `openai` connector with `base_url`
- `.swao.yml` `base_url` silently ignored when `connector:` key is also set
- `swao chat` reports "No LLM connector configured" even when `.swao.yml` has connector
- TUI Setup Wizard sets connector `vllm-generic` for custom OpenAI-compatible endpoint
- TUI connectivity check shows "endpoint unreachable (timeout)" on TLS certificate error;
  now surfaces TLS cause within 2 s with actionable fix hint
- `tls.reject_unauthorized: false` connector YAML field added to scope TLS bypass per
  connector without process-wide `NODE_TLS_REJECT_UNAUTHORIZED=0`
- `open-llm-provider` `fetch` ignores `HTTPS_PROXY` / `HTTP_PROXY` env vars; now
  passes undici `ProxyAgent` dispatcher when proxy env vars are set
- SWAO Node.js binary does not inherit Windows system proxy on corporate network; three-tier
  proxy detection added to `SWAO-Session-Setup.ps1`
- `open-llm-provider` URL construction produces double `/v1` when `base_url` ends in `/v1`
  and model id has leading slash
- Expired ADFS JWT 401 during assessment recorded as WSP finding instead of connectivity
  error; now throws `ConnectivityFailureError` with `reason: auth`
- `swao health-check` LLM gateway probe reports "authentication failed" when token env var
  is absent; now distinguishes missing token from wrong token
- `swao health-check` MCP config path probe uses stale hardcoded username
- `swao health-check` Node.js prerequisites probe reports garbled module path
- Challenge subprocess DNF when ADFS token expires mid-assess run; gateway probe now
  classifies JWT expiry and surfaces actionable message
- ADFS Bearer token pasted in cleartext in `SWAO-Session-Setup.ps1` terminal output
- Model-not-in-catalogue warning fires once per pass per leg instead of once per run
- OpenRouter `google/gemini-flash-1.5` deprecated (404); removed from smoke and docs
- `swao diff` false "Provider changed: X -> unknown" when comparing cross-run-type runs
- DOCX extraction fails with `DOMParser.parseFromString: mimeType undefined` on
  structurally non-conformant DOCX files; fallback to raw ZIP XML extraction added
- Community binary "Previous licence expired" wording shown when higher-tier licence is
  present; tier precedence check corrected
- LZ HTML publication missing Stakeholder Challenge block -- LZCA findings not rendered
- GRC report control count mismatch; coverage/scope inconsistency in multi-regime runs
- MCP server binary stale after workspace upgrade; Claude Desktop config not refreshed
- Connector dynamic ADFS token refresh for short-lived tokens

### Added

- `tls.ca_bundle` connector YAML field (schema reserved for future use)
- Smoke script: `--ExpectedVersion` parameter + binary version assertion
- Smoke script: G2 diff now compares same-type runs (app-vs-app) rather than cross-type
- Smoke script: Community binary functional assessment phase (Phase H)
- Smoke script: compliance-regime assessment step (BSI C5 / GDPR lens)
- Smoke script: E5 portal step OK assertion after publication
- Smoke script: challenge steps use `-AllowFail` and empty-dir guard
- `SHA256SUMS-security.txt` generation added to release workflow

### Security

- `SWAO-Session-Setup.ps1` ADFS token no longer echoed to terminal
- BlackDuck SCA: `express@5.2.1` (via MCP SDK) flagged CRITICAL (8 BDSA advisories);
  no patch available at time of release -- deferred pending upstream fix

---

## [1.2.1] - 2026-09-24

Patch release: Docker CI binary-wrap approach + 11 bug fixes.

### Fixed

- Docker image publish: pnpm workspace install no-op in Docker resolved by
  binary-wrap approach -- pkg binary copied directly into debian:bookworm-slim
- `swao assess --type landing-zone-catalog` silently ran wrong assessment type
- GCP LZ catalogue Zod crash on regions with `area` field
- OpenRouter `~google/gemini-flash-latest` alias resolves to invalid model
- `swao diff` shows `unknown` provider and false "Provider changed" warning
- MCP welcome string used hardcoded sprint-tagged version
- `CHALLENGE_ALIAS_MAP` not applied in `handleReadChallenge`
- Enterprise tier gate missing before MCP server start
- `SWAO_BIN_RE` regex did not match tier-named Unix release binaries
- LZ catalog HTML publication missing verdict sections -- regression
- `findings.yaml` always written as empty array
- `swao init` did not persist default workspace path for MCP

### Changed

- Docker images now use binary-wrap approach (arm64 images use native linux-arm64 binary)
- GHA actions upgraded to Node.js 24-compatible versions

---

## [1.2.0] - 2026-09-22

Minor release: 22 community frameworks, EU AI Act + SecNumCloud + EC CSF, VitePress
documentation, framework test suite, Dynamic Vision Intelligence, MCP file access
(-139).

### Added

- EU AI Act framework (37 controls, RC/HR/TR/GP parts, conditional applicability)
.
- SecNumCloud v3.2 framework (65 controls, 19 ANSSI chapters, [lz, aud] scope)
.
- EC Cloud Sovereignty Framework v1.2.1 (40 controls, 8 SOV domains, SEAL maturity)
.
- EUCS deepened to 66 controls across 12 domains at Basic/Substantial/High assurance
  levels.
- ISO 27001:2022 deepened to 93 controls (4 themes, 11 new 2022 controls, 14
  csp_inherited physical controls).
- SOC 2 deepened to 64 controls (5 TSC categories).
- DORA deepened to 31 controls (5 pillars).
- KRITIS-DE framework (40 controls, 7 domains, BSIG §8a obligations).
- NIS2 framework (46 controls, Art. 21 measures + Art. 23 incident reporting).
- EU CRA framework (35 controls, Annex I/II, mandatory SBOM, Art. 14 reporting).
- OpenSSF Security Scorecard framework (17 controls, weighted mode).
- Community frameworks test suite: 124 tests (A1-A6 structural + registry + round-trip)
.
- VitePress: 11 community framework reference pages and "Community Frameworks" sidebar
  section.
- YouTube Quick Start embed in quick-start.md.
- Dynamic vision pass: `DYN-VIS-<screen>-<N>` signals from LLM screenshot analysis
.
- MCP tools `swao_read_file` and `swao_list_directory` for LLM workspace file access
.
- `vision_max_screens` config key; SetupWizard Playwright step.
- GCP and OCI Middle East lz-catalog regions.

### Changed

- EUCS `multi_domain_axes: true` in regime_meta; gdpr-demo ART44 tag corrected.
- Community framework count: 14 -> 22.
- SWAO Chat session init primes LLM context via `swao_list_directory` +
  `swao_read_file`.

### Security

- `@nestjs/core`, `@nestjs/common`, `@angular/core` bumped in ghostfolio test fixture
  to clear Dependabot alerts -.
- `fast-uri` 3.x -> 4.1.5 (BDSA-2026-32596).
- `fastify` -> 5.12.5 (CVE-2026-76169/84428/84469/84504).
- `liquidjs` override -> >=10.29.0 (CVE-2026-61556/69222).

---

## [1.1.0] - 2026-09-17

Minor release: SWAO Chat, Enterprise-gated multi-turn portfolio chat.

### Added

- `swao chat` CLI command: interactive multi-turn LLM conversation about portfolio
  assessment results. Enterprise licence required; blocks at runtime for
  Community and Consultant tiers via `LicenseGuard.requireTier('enterprise')`.
- ChatScreen TUI: Ink-based terminal chat interface with spinner animation,
  conversation history display, input field, MCP availability badge, and token counter.
  Accessible from Tools menu (key 9, then key 6).
- `useChatSession` React hook: state machine (init -> mcp-probe ->
  mcp-tools -> ready <-> thinking), MCP auto-start via `swao mcp --http`, graceful
  degradation when MCP server is unavailable (falls back to generic system prompt).
- Chat history persistence: each turn appended as NDJSON to
  `wsp/chat/<sessionTs>.ndjson`; token budget guard warns at 80% of connector
  `defaults.max_tokens` (default 8192).
- MCP HTTP context fetching: probes localhost:3737 and calls five tools
  (`swao_workspace_inventory`, `swao_hub`, `swao_signals`, `swao_risks`,
  `swao_lz_fit`) to build a portfolio context string for the LLM system prompt.
- `[Enterprise]` badge in Tools menu for chat entry when Enterprise licence is absent.
- `swao chat` and `ChatScreen` entries added to CLI/TUI parity gate.

### Changed

- Tools menu key 6 reassigned from Help to Chat; Help moved to key 7.
- Design 011 status updated to Delivered; version references corrected to v1.1.0.
- Design 100 status updated to Delivered (client PoC seed shipped; native implementation
  delivered in this release).

### Security

- `fast-uri` upgraded from 3.1.0 (3.x branch) to 4.1.5: resolves BDSA-2026-32596
  (MEDIUM). Root cause: a conflicting npm-style `overrides` block in
  `packages/swao/package.json` was silently pinning the 3.x branch despite the
  pnpm-workspace.yaml override targeting 4.x. The stale overrides block has been
  removed; `pnpm-workspace.yaml` is now the single source of truth.
- `fastify` upgraded from 5.12.1 to 5.12.5: resolves CVE-2026-76169,
  CVE-2026-84428, CVE-2026-84469, CVE-2026-84504 (HIGH), CVE-2026-16732,
  CVE-2026-18504 (MEDIUM). pnpm-workspace.yaml override raised to `>=5.12.4`
.
- `liquidjs` override raised to `>=10.29.0`: resolves CVE-2026-61556,
  CVE-2026-69222 (HIGH) defensively. LiquidJS is not a direct dependency in the
  current release but is an indirect transitive risk; the guard is retained for
  future package additions.

### Triaged (no action required)

- `qs` already at 6.16.0 (CVE-2026-82417/82562 -- not affected)
- `nanoid` already at 6.0.1 (CVE-2026-73086 -- not affected)
- `@xmldom/xmldom` already at 0.9.12; alert showed net-zero vulnerability delta
- `browserslist`, `postcss-selector-parser` -- not installed in current tree
- `next.js` 16.2.3 -- Black Duck false positive; SWAO does not use Next.js

---

## [1.0.2] - 2026-09-17

Patch release: SC-001 client PoC on-site bug fixes.

### Fixed

- TUI assessment type menu displayed `--type lz-catalog` (invalid alias); corrected to
  `--type landing-zone-catalog`.
- Health-check TUI showed "No probes detected" alongside "All probes passed" for empty
  probe output; contradictory summary suppressed when zero probes parsed.
- LLM gateway live ping misclassified HTTP 503 as "endpoint unreachable" when the
  open-llm-provider retry back-off (3 s + 6 s + 12 s) exceeded the previous 20 s
  ping timeout; timeout raised to 35 s and 503 classifier added.
- `swao health-check` false-warned "no LLM configured" when a gateway connector was
  the active provider (not a direct LLM type).
- Connector schema rejected `meta.source: workspace` preventing workspace-seeded
  connector definitions from loading.
- Setup wizard hid the Open LLM Provider option when gateway connectors were present,
  blocking client GenAI gateway configuration via wizard.
- Assessment limit defaults in all licence tiers removed; all tiers are now unlimited
  per the v1.0 tier model.
- YAML indentation mismatch in primary block rewrite corrupted `.swao.yml` after wizard
  reconfiguration.
- Corporate proxy support: `git_proxy` and `ssl_verify` fields added to VCS provider
  configuration.
- Enterprise binary PKI: enterprise internal CA certificates now trusted in pkg-bundled
  binary.
- Missing git binary now detected with a clear hint to install the portable Git
  distribution.
- `lz-catalog` assessment type now reads `.swao.yml` LZ region configuration correctly
  instead of falling back to defaults.

---

## [1.0.1] - 2026-09-06

Patch release: obfuscated binary startup hang.

### Fixed

- Consultant and Enterprise binaries hung indefinitely on startup with no
  output. `selfDefending: true` and `controlFlowFlattening: true` in
  `scripts/obfuscate.mjs` were incompatible with `@yao-pkg/pkg`'s module
  loader. Both options disabled; stringArray encoding and identifier renaming
  remain active.

## [1.0.0] - 2026-09-04

First public stable release of SWAO Community Edition.

### What is SWAO?

SWAO (Sovereign Workload Assessment and Onboarding) is an open-source CLI tool
that assesses cloud workloads for sovereign readiness and cloud-native maturity.
It analyses source code, infrastructure definitions, and runtime signals to
produce actionable migration plans and compliance evidence.

### Included in this release

**Assessment engine**

- 14 automated assessment passes: static analysis (AST, IaC, dependencies),
  LLM-assisted classification (7R migration label, compliance verdicts, cloud-native
  maturity, portability scoring), dynamic analysis (Playwright-driven UI traces),
  security scanning (credential detection, entropy analysis, SAST integration).
- Coverage score reporting: Assessment Coverage, Cloud-Native Score, and Portability
  Score computed per application and aggregated across a portfolio.
- 11 community frameworks: GDPR, AI 10 Pillars, BSI C5, BSI IT-Grundschutz
  2023, HIPAA/NIST SP 800-66r2, LLM Selection, NCA CCC 2024, NCA ECC 2024,
  PCI-DSS v4, SAMA CSF v1.
- Landing zone catalogue assessment against AWS, Azure, GCP, StackIT, and AWS
  sovereign landing zones.

**Outputs**

- Workload Sovereignty Profile (WSP) - structured YAML assessment record per
  application run.
- HTML publication with interactive coverage tiles, migration rationale prose,
  severity breakdown chart, and per-finding tables.
- Text, YAML, and JSON report formats for CI integration.
- SBOM generation (CycloneDX) included.

**CLI and TUI**

- `swao assess` - run a full assessment against an application workspace.
- `swao report` - generate reports from an existing WSP.
- `swao publish` - produce the HTML publication from a WSP.
- `swao health-check` - verify environment readiness (LLM provider, Playwright,
  community frameworks, licence).
- `swao init` - scaffold a new SWAO workspace interactively.
- Interactive TUI menu (`swao menu`) for guided operation.

**Platform**

- Binaries available for Windows (x64), Linux (x64), macOS (x64), macOS (Apple Silicon).
- Docker image: `ghcr.io/accenture/swao:1.0.0`.
- Node.js >= 20 required if running from source.

### Added (OSS launch)

- 11 community frameworks available at `community-frameworks/` for
  standalone download and customisation.
- Structured GitHub Issue forms: bug report, feature request, community framework,
  provider driver.
- CODEOWNERS file assigning default review to the `swao-maintainers` team.
- Dependabot weekly schedule for GitHub Actions dependencies.
- CodeQL default-setup code scanning on push and pull request.

### Known Limitations

- LZ Stakeholder Challenge findings are not yet shown in the HTML publication.
  The CLI text report (`swao report-lz`) reads the YAML files correctly; the HTML
  block is scheduled for the next release. See.
- Authenticode (Windows code signing) is not yet applied to the Windows binary.
  The unsigned PE may trigger AV heuristics on some systems. See the VirusTotal
  baseline at `docs/releases/v1.0.0-vt-baseline.md` for the current detection
  profile. Code signing is planned for v1.1.0.
- **MCP server WSP read coverage (Enterprise).** The MCP integration already
  surfaces signals, stakeholder challenge YAMLs, reports, costs, risks, feedback
  annotations, workspace inventory, portfolio views, and landing zone selection
  rationale. The following artefact types are in active development under milestone
  MCP-1.1 and will be available in the next minor release: ingested input file
  listing, assessment run history, WSP verdict summary (7R label, coverage score,
  recommended landing zone), saved report retrieval, and per-provider LZ fit score
  matrix. All written artefacts are preserved to disk in the interim and accessible
  via the CLI or existing MCP read tools.

---

## [0.12.3] - 2026-09-02

### Fixed

- License guard `_paths.legacyLicencePath` exported so test suites can redirect migration source and prevent real-system licence pollution (test isolation)
- GuidanceBox TU-GB-06 test updated to match Esc-collapse behaviour
- screens-contract SupportBundleScreen import converted to static to prevent 5 s timeout under full-suite load
- workspace-setup-e2e PowerBI scaffolder test mocks Enterprise tier so tier-gated `scaffoldPowerBiTemplates` is exercised
- Auditor-view DATA-02 test expectation aligned to Layer 4 report standardisation (drill-down restricted to high/critical; medium-severity verified via coverage table)
- 62 closed issue files updated to `state: closed` frontmatter (tracker integrity)
- Export BI progress bar colour set to cyan; "Output" section label corrected
- TUI main-menu tier-gated items always rendered; dim applied only to comingSoon items not locked by tier
- TUI LLM assessment running-stage progress bar label shortened for narrow terminals
- LLM assessment onProgress messages logged to NDJSON and poll filter extended
- LZ Catalog Assessment TUI logs tui.output NDJSON events
- ReportScreen "all" format label corrected; LLM CLI report handler registered; Export BI hint hidden at Community tier
- LicenseScreen explains binary-tier cap when effective tier is lower than the licence tier
- Licence request form pre-populates email from system context
- `LicenseStatusLine` "previous licence (inactive)" label for manually-removed keys; avoids implying natural expiry
- `SupportBundleScreen` replaces text spinner with `ProgressBar` for consistency with other long-running screens

## [0.12.2] - 2026-09-01

### Fixed

- LZ catalog report missing verdict sections for cloud readiness, compliance, and migration
- TUI content width no longer overflows narrow terminals; line-wrap capped at column 100
- GuidanceBox ESC key now closes the panel correctly
- PKG_EXECPATH cleared in all child spawns preventing double-binary-init hang
- NDJSON portfolio event errors on license request and LLM saving stage
- Auditor report renamed to `auditor.yaml` / `auditor.json`; `schema_version: '1.0'` added
- Auditor drilldown filtered to critical/high signals only (was including medium)
- ReportScreen "all" format option generates text + yaml + json in one step
- BI export dual LZ-fit file structure (passes/lz-fit.yaml vs run-root lz-catalogue-fit-*.yaml)
- `swao init` PowerBI template scaffolding gated to Consultant/Enterprise tiers
- LZ assessment run writes `findings.yaml` placeholder at run root
- MainMenu tier badges visible for Community / Consultant / Enterprise
- LicenseScreen email placeholder is now static; PII no longer leaks into NDJSON events

## [0.12.1] - 2026-08-29

### Fixed

- LLM report `--format text/yaml/json` now renders correctly (was restricted to PDF only)
- LLM HTML publication filename preserves ISO 8601 T separator (was all-dash)
- LZ PDF service items display readable labels instead of raw enum (AVAILABLE_NOT_ENABLED)
- Export BI Tableau label no longer shows internal tracker issue number
- Portfolio `--portfolio` failure now prints per-app stderr/stdout diagnostic
- `swao init` PowerBI template path resolves correctly in pkg binary
- Support bundle `health-check.json` includes full probe array on failure
- Support bundle machine fingerprint matches licence system fingerprint
- `swao doctor` CLI alias removed; use `swao health-check`
- GuidanceBox UX: MCP Client step, HTML editor step, LLM report type, PDF-locked phase

