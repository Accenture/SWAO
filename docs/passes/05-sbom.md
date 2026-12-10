# Pass 05: Dependencies and Vulnerabilities (SBOM)

| Property | Value |
|---|---|
| Pass number | 05 |
| Key | `sbom` |
| Pass name in output | `sbom_cve` |
| Signal prefix | `SBOM` |
| Type | Deterministic (rule engine) with an optional online vulnerability lookup, no LLM |
| Default | On |
| Assessment types | `application`; `llm` (inside each leg); `service` (conditional: runs when a CycloneDX or SPDX SBOM is supplied with the binaries). Not run for `landing-zone-catalog`. |
| Tier | Not tier-gated (Community and above) |

## What it is for

Third-party packages carry known vulnerabilities and maintenance risk into any target platform. Pass 05 answers: **"Do the application's dependencies contain known vulnerabilities or abandoned packages, and is the runtime still supported?"**

It is a pre-assessment check, not a full software composition analysis. It looks up the dependencies of npm, Maven and Gradle projects (and of a supplied SBOM) in the OSV vulnerability database in one batched request or in a local OSV database, flags packages known to be unmaintained, reports the Node.js and Java runtime support status, and always records that a complete SBOM scan is required as a pre-migration gate.

## What you need to provide

- The application source tree with one or more `package.json` files, Maven builds (`pom.xml`) or Gradle builds (`build.gradle`, `build.gradle.kts`, with `gradle.properties`, `gradle/libs.versions.toml` and `gradle.lockfile` when present), and/or
- An external SBOM placed directly in `wsp/inputs/compliance/` (not in a subfolder):
  - CycloneDX JSON: `*.cdx.json`
  - Spreadsheet exports: `SBOM-*.xlsx.*.csv` (the per-sheet CSV that [Pass 00](/passes/00-ingest) creates from an `SBOM-*.xlsx` file placed directly in `ingestion/`) or `*.sbom.csv`. The CSV needs a header with a name column (`packageName`, `name` or `component`) and optionally a version column (`version` or `ver`); comma and semicolon separators are both accepted.
  To route a CycloneDX file through [Pass 00](/passes/00-ingest), give it a name containing `sbom` or `bom` (for example `app-sbom.cdx.json`) and place it directly in `ingestion/`, not in a subfolder; otherwise it lands in `structured/` and this pass does not read it.
- Or an SBOM inside the source tree: CycloneDX (`*.cdx.json`, `bom.json`, `sbom.json`) or SPDX (`*.spdx.json`, or tag-value `*.spdx`), up to three folder levels below the source root (at most 20 files; `node_modules` and hidden folders are skipped). In a [Service Portfolio Assessment](/service-assessment/) the source root is the binary input folder, so an SBOM supplied with the installers is read there.
- Network access to `https://api.osv.dev` for the vulnerability lookup (the proxy variables `HTTPS_PROXY` and `HTTP_PROXY` are honoured), a reachable OSV-compatible mirror, or a local OSV database for air-gapped work: OSV JSON records or the osv.dev ecosystem exports (`<Ecosystem>/all.zip`) in `wsp/inputs/osv/` or at `SWAO_OSV_DB_PATH`. Without any of them the pass still runs and records that the lookup was skipped.

## How it works

1. **Read external SBOMs** from the top level of `wsp/inputs/compliance/` and the CycloneDX and SPDX files in the source tree, and collect component names and versions.
2. **Find `package.json` files.** If one exists at the source root, only that file is used. Otherwise the pass searches up to four directory levels (skipping `node_modules` and hidden folders) and uses at most five files, which covers typical monorepos.
3. **Merge dependencies.** `dependencies` and `devDependencies` from all files are merged; the runtime `dependencies` are kept separately. External SBOM components are added to the merged list.
4. **Read Maven and Gradle builds** without running Maven or Gradle and without network access. Versions come from what the repository declares: Maven properties (with local parent inheritance), `dependencyManagement`, local BOM imports and the Spring Boot family rule; Gradle string, map and Kotlin notation, variables, `gradle.properties`, the version catalogue and `gradle.lockfile` (exact, including transitive dependencies). A version that cannot be resolved locally (remote parent or BOM, version range, unknown property) is recorded as unresolved, never guessed. The JVM files of an Android app are left out (same rule as Pass 02).
5. **Look up vulnerabilities.** Every dependency with a concrete version is queried: npm runtime dependencies, Maven and Gradle dependencies except test scope, and SBOM components that carry a package URL (`pkg:npm`, `pkg:maven`). With a local OSV database the lookup is offline (no network call; affected ranges are evaluated locally). Otherwise the pass sends `POST /v1/querybatch` in chunks of 1,000 queries, at most 2,000 queries per run, and fetches the full record of at most 200 distinct advisories (`/v1/vulns/{id}`) for their severity; advisories beyond that cap keep severity `unknown`, so the high and critical count is then a lower bound. Each OSV entry is then classified by severity: first by the advisory database rating (`CRITICAL`, `HIGH`, `MODERATE`, `LOW`), otherwise by a numeric score, otherwise by computing the base score from a CVSS v3 vector (9.0 and above critical, 7.0 high, 4.0 medium, above 0 low). An entry with none of these is `unknown`.
6. **Check for unmaintained packages** in the merged list against a built-in list of six packages: `alphavantage`, `left-pad`, `event-stream`, `node-uuid`, `csurf`, `request`.
7. **Assess the Node.js runtime** from the first `engines.node` value found: major version 22 or later is `active_lts`, 20 to 21 is `maintenance_lts`, below 20 is `eol`.
8. **Assess the Java runtime** of a Maven or Gradle build: the lowest declared Java release is dated against `pass-catalogs/pass-05-runtime-eol.yaml`. Its status is `eol` after the EOL date, `near_eol` when the EOL date is less than 12 months away (for example Java 8 until 2026-12-31), `supported` before that, and `unknown` without a catalogue entry or a declared release.

## How it is measured

| Signal | Emitted when | Severity | Meaning |
|---|---|---|---|
| `SBOM-01` (early exit) | No `package.json`, no Maven or Gradle build and no external SBOM | high | Dependency scan impossible; the pass stops here with `scan_type: skipped` |
| `SBOM-00` | At least one dependency was to be queried and no lookup was possible: OSV not reachable, an OSV database without a readable file, or `SWAO_OSV_OFFLINE=true` without a database | low | CVE data not verified; a manual SBOM scan is required before production |
| `SBOM-01` | Normal run | high when a queried package has at least one high or critical OSV entry; medium when packages have only lower or unclassified entries; informational when nothing was queried (for example an SBOM without package URLs) or the lookup was skipped, because nothing was verified; otherwise positive | Lookup result: dependencies queried per ecosystem (npm, Maven), lookup status, affected packages, dependencies without a resolvable version and beyond the cap, reminder that a full scan is a pre-migration gate |
| `SBOM-02` onwards | One per unmaintained package found | medium | Package is unmaintained (CWE-1104, use of unmaintained third-party components); replace before production |
| Next number after the unmaintained packages | Always in a normal run | high (`eol`), low (`maintenance_lts`), positive otherwise | Node.js runtime support status |
| Java runtime signal | A Maven or Gradle build | high (`eol`), medium (`near_eol`), low (`supported` or `unknown`; positive when the catalogue rates the release positive) | Java runtime support status; `assessment.java_runtime` records release, setting, file, EOL date and status |

Numbering is dynamic: with two unmaintained packages, they are `SBOM-02` and `SBOM-03` and the runtime signal is `SBOM-04`.

The `assessment` block records `scan_type` (`osv_batch`, `osv_offline_db`, or `static_analysis` when no lookup was possible), `cve_lookup` (`completed` or `skipped`), `full_scan_required: true`, `full_scan_gate: pre_migration`, `critical_cves_found` (number of checked packages with at least one high or critical OSV entry), `vulnerable_packages_found` (checked packages with any OSV entry), `known_vulnerabilities_found` (total OSV entries), `dependency_count`, `unmaintained_packages`, `external_sbom_files`, `external_sbom_component_count`, `runtime`, `node_constraint` and `node_eol_status`. `osv` holds the lookup details (`mode`, `queried`, `queried_by_ecosystem`, `truncated`, `unresolved_versions_not_queried`, `batch_size`, `query_cap`, `detail_cap`, `details_fetched`, `details_capped`, and `database_files` for an offline lookup); `high_critical_vulnerabilities` lists up to 50 affected packages with their advisory ids. For a Maven or Gradle project `jvm_build` summarises build tools, build files, modules, direct and locked transitive dependency counts, unresolved versions and Spring Boot, `jvm_dependencies` lists up to 500 dependencies (group, artifact, version, scope, version source, direct, build tool, build file, package URL; `jvm_dependencies_truncated` counts the rest), and `java_runtime` holds the Java runtime result.

**How results feed later passes.** SBOM signals are evidence for supply-chain and vulnerability management controls evaluated by Pass 11 (COMP) (for example under NIS2, DORA or the EU Cyber Resilience Act when active in `assessment.regimes_active`) and for [Pass 09 (SYNTH)](/passes/09-synth). A high `SBOM-01` becomes a derived security finding. For a full vulnerability and secret scan use the opt-in malware pass described in [Malware scanning](/malware-scanning).

## Third-party modules and tools

| Name | Purpose in this pass | Licence (package metadata) | Bundled or external | When missing |
|---|---|---|---|---|
| OSV API (`api.osv.dev`) | Batched vulnerability lookup (`/v1/querybatch`, `/v1/vulns/{id}`) | External service; licence not recorded in repo | External, network access | `SBOM-00` (low) is emitted; `cve_lookup: skipped` |
| OSV database files (osv.dev exports) | Offline lookup in `wsp/inputs/osv/` or `SWAO_OSV_DB_PATH` | Supplied by the operator | External files, read locally (`adm-zip` reads `all.zip`) | The online lookup is used |

The pass uses Node.js built-in `fetch` and its own CSV, CycloneDX JSON and SPDX (JSON and tag-value) readers. It does not invoke OSV-Scanner, Syft, Trivy or any other command-line tool.

## Outputs

- `wsp/runs/<ts>/passes/05-sbom.yaml` with header (`id: 5`, `name: sbom_cve`), signals and `assessment`.
- An `assess.pass.sbom.external-inputs-found` entry in the app event log when external SBOM files were loaded.

## Configuration and limitations

**Configuration**

| Setting | Effect |
|---|---|
| `SWAO_OSV_BASE_URL` | Base URL of an OSV-compatible mirror for air-gapped or sovereign environments (default `https://api.osv.dev`) |
| `SWAO_OSV_DB_PATH` | File or folder of a local OSV database; default `wsp/inputs/osv/` when it exists. A database makes the lookup offline |
| `SWAO_OSV_OFFLINE=true` | No network query; without a database the lookup is skipped and `SBOM-00` explains it |
| `--passes sbom` | Run the pass alone |

**Limitations and known gaps**

- Only the npm and Maven ecosystems are looked up; npm devDependencies and JVM test dependencies are not queried. At most 2,000 queries and 200 advisory details per run (counted in `osv`); the pass says in every result that this does not replace a full scan.
- A dependency without a locally resolvable version (a remote parent or BOM, a version range, an npm range without a concrete version) is not queried; the count is in the derivation and in `osv.unresolved_versions_not_queried`. Python, Go or Rust manifests are not read.
- SBOM components without a package URL are checked only against the unmaintained list.
- The runtime signal assumes Node.js. When no `engines.node` constraint exists, the status is `unknown` but the signal severity is `positive`; read the derivation text rather than the severity in that case.
- SPDX files are read from the source tree only; in `wsp/inputs/compliance/` only CycloneDX JSON and the CSV exports are read.
- No licence classification is performed by this pass.
