<!--
// =======================================================================
//
//                          S  W  A  O
//
//     Sovereign Workload Assessment and Onboarding
//     Log Event Reference (DE)
//
//     Community Edition  -  Apache 2.0
//
//     Website       :  https://steady-echo-yp4z.here.now/
//     Technical Docs:  https://accenture.github.io/SWAO/en/
//     Source Code   :  https://github.com/Accenture/SWAO
//
// =======================================================================
-->
# Referenz der Log-Ereignisse

**Gilt für:** SWAO v1.4.0+  
**Zugehörige Issues:** #3284 (gemeinsamer LLM-Request-Helper), #3221, #3225, #3222

SWAO schreibt strukturierte Ereignisse in zwei NDJSON-Logdateien im Workspace:

| Bereich | Datei |
|---|---|
| Portfolio | `<workspace>/wsp/logs/portfolio-events-<YYYY-MM>.ndjson` |
| App | `<workspace>/apps/<app-id>/wsp/logs/app-events-<YYYY-MM>.ndjson` |

Jede Zeile ist ein JSON-Objekt mit `ts` (ISO 8601 UTC), `level` (`debug`, `info`,
`warn`, `error`, `enhancement`), `scope` (`portfolio` oder `app`), `code`
(Ereigniscode mit Punkten), `message`, einem optionalen `context`-Objekt und im
App-Bereich `app_id` (`packages/@swao/core/src/log.ts`). Ereignisse der Stufen
`warn` und `error` erscheinen zusätzlich im Terminal. Die Dateien rotieren monatlich.

Der Kontext enthält nie Prompt-Text, Request-Bodies, Bilddaten, API-Schlüssel oder
Tokens (CLAUDE.md Abschnitt 5.7). Benutzerangaben in URLs werden beim Schreiben entfernt.

---

## 1. Ereignisse der LLM-Provider

Jeder LLM-Aufruf läuft für jeden Provider und jede Aufrufart über einen
gemeinsamen Request-Helper (`packages/@swao/module-llm-providers/src/llm-request.ts`,
`requestLlmWithRetry`). Er wendet eine Retry-Regel, eine Zählweise der Versuche,
einen Idle-Watchdog und den Concurrency-Limiter auf Provider-Ebene an und
schreibt für jeden Provider dieselben Ereignisse.

### 1.1 Ereigniscodes

Der Code lautet `provider.llm.<provider>.<event>`; `<provider>` ist einer von:

| `<provider>` | Treiber | Aufrufarten |
|---|---|---|
| `anthropic` | `anthropic.ts` (auch Gateway-Protokoll `anthropic-messages`) | text, vision, tools |
| `openai` | `openai.ts` | text, vision |
| `ollama` | `ollama.ts` (auch Gateway-Protokoll `ollama`) | text, vision |
| `open-llm-provider` | `open-llm-provider.ts` (auch Gateway-Protokoll `openai-chat`) | text, vision, tools |
| `bedrock` | `bedrock.ts` (Gateway-Protokoll `bedrock`, AWS SDK) | text |

| Ereignis | Stufe | Wann | Kontextfelder |
|---|---|---|---|
| `attempt` | info | Ein Versuch wird gesendet (nachdem ein Concurrency-Slot frei war) | gemeinsame Felder, `endpoint`, `prompt_chars`, `idle_timeout_ms`, `queued_ms`; tools: `iteration`, `max_iterations`, `tool_count` |
| `waiting` | info, oder warn, wenn bei einer Streaming-Antwort oder in der Body-Phase 60 s keine Daten kamen | Alle 60 s, solange ein Versuch offen ist | gemeinsame Felder, `phase` (`headers` oder `body`), `elapsed_ms`, `ms_since_data`, `bytes_received`, `idle_timeout_ms`, `streaming` |
| `timeout` | warn | Das Idle- oder Gesamtlimit hat den Versuch beendet; der Request wird abgebrochen und wiederholt | gemeinsame Felder, `phase`, `limit` (`idle` oder `total`), `limit_ms`, `elapsed_ms`, `bytes_received` |
| `http-error` | warn bei transienten oder sofort neu gesendeten Antworten; error bei endgültigen (`open-llm-provider`: warn, #1896) | Eine Antwort außerhalb von 2xx | gemeinsame Felder, `http_status`, `reason`, `latency_ms`, `body_excerpt` (Fehlertext der API, max. 500 Zeichen, bei `open-llm-provider` ohne PII-Felder), `transient`, `retry_now`; Anthropic: `temperature_deprecated`; open-llm: `token_refreshed` |
| `retry` | warn | Vor der Wartezeit bis zum nächsten Versuch | gemeinsame Felder, `attempt` (der fehlgeschlagene Versuch), `next_attempt`, `reason`, `delay_ms` |
| `ok` | info | Der Versuch war erfolgreich | gemeinsame Felder, `http_status`, `latency_ms`, `tokens_in`, `tokens_out`, `cost_usd`; open-llm: `tokens_reasoning`, `content_source`; Anthropic tools: `stop_reason` |
| `error` | error | Ein nicht wiederholbarer Fehler ohne HTTP-Status (zum Beispiel ein fehlendes Antwortfeld) | gemeinsame Felder, `reason` (`non_retryable`), `error_name`, `error_message` (max. 300 Zeichen), `latency_ms` |
| `connectivity-failure` | error | Alle Versuche sind fehlgeschlagen; der Aufruf meldet einen Verbindungsfehler, der Pass degradiert oder wechselt auf den Sekundär-Provider (#1703) | `provider`, `model`, `kind`, `image_count` (vision), `max_attempts`, `reason`, `last_error` (max. 300 Zeichen) |

Gemeinsame Felder: `provider`, `model`, `kind` (`text`, `vision` oder `tools`),
`image_count` (nur vision), `attempt`, `max_attempts`. Ein Aufruf für einen
bekannten Aufrufer trägt zusätzlich `caller` (zum Beispiel
`service.research.vendor-profile`) und `app_id`, wenn er für eine App erfolgt
(#4270, `withLlmCallContext` in `@swao/core/src/llm-call-context.ts`); der
Aufrufer summiert die `cost_usd` seiner ok-Events in seine eigenen `llm_calls`
und `cost_usd`.

Alle Meldungen zählen Versuche gleich: `attempt N/6`. Eine Retry-Zeile lautet
`attempt 1/6 failed (...), retrying in 3s as attempt 2/6`.

Werte von `reason`: `bad_request`, `auth`, `not_found`, `request_timeout`,
`payload_too_large`, `rate_limited`, `overloaded`, `server_error`, `client_error`
(HTTP-Status), `timeout_idle_headers`, `timeout_idle_body`,
`timeout_total_headers`, `timeout_total_body` (Watchdog),
`network_or_malformed_response` (Netzwerkfehler oder fehlerhafte bzw. abgeschnittene
Antwort), `non_retryable`.

### 1.2 Portfolio- und App-Bereich

Jedes der obigen Ereignisse wird ins Portfolio-Log geschrieben. Läuft der Aufruf
im Kontext einer App (Assessment einer Anwendung), wird dasselbe Ereignis mit
demselben Code und Kontext zusätzlich ins Log dieser App geschrieben. Die App-Kopie
eines endgültigen `http-error` hat die Stufe warn. Die App-Kopie erscheint nicht ein
zweites Mal im Terminal.

### 1.3 Weitere Provider-Ereignisse

| Code | Stufe | Bedeutung | Quelle |
|---|---|---|---|
| `provider.llm.anthropic.temperature-retry` | info | Das Modell lehnt das Feld `temperature` ab; der Request wird ohne das Feld neu gesendet (zählt nicht als Versuch) | `anthropic.ts` |
| `provider.llm.anthropic.tool-result` | info | Ein MCP-Tool hat im Chat-Tool-Loop ein Ergebnis geliefert (`tool`, `raw_chars`, `scrubbed_chars`) | `anthropic.ts` |
| `provider.llm.open-llm-provider.empty-response` | warn | Die Antwort enthielt weder `content` noch `reasoning_content` (`completion_tokens`, `hint`); Portfolio- und App-Bereich | `open-llm-provider.ts` |
| `provider.open-llm.init` | info | `OpenLlmProvider` erstellt (`model`, `hasProxy`, `tlsSkip`) | `open-llm-provider.ts` |
| `provider.llm.egress.redacted` | info | Die Redaktion vor dem LLM-Aufruf hat Inhalte ersetzt (nur Zähler) | `egress-redaction.ts` |
| `provider.llm.unknown` | error | Unbekannter Provider-Typ (Legacy-Pfad) | `factory.ts` |
| `provider.llm.max-concurrency-invalid` | warn | `providers.llm.max_concurrency` ist keine ganze Zahl von 1 bis 64; der Standardwert gilt | `factory.ts` |
| `provider.llm.leg-failover` | warn | Der Primär-Provider meldet einen Verbindungsfehler; der Sekundär-Provider übernimmt | `packages/swao/src/commands/assess.ts` |
| `provider.llm.gateway.model-not-in-catalogue` | warn | Das konfigurierte Modell steht nicht im Katalog des Connectors (Hinweis) | `gateway/resolve.ts` |
| `provider.llm.gateway.token-command-executed`, `.token-command-failed` | info, warn | `auth.token_command` des Connectors wurde ausgeführt (das Token wird nie protokolliert) | `gateway/resolve.ts` |
| `provider.llm.gateway.tls-reject-unauthorized-disabled`, `.tls-ca-bundle-not-found` | warn | TLS-Einstellungen des Connectors | `gateway/resolve.ts` |
| `provider.llm.gateway.alias-*` | warn | Auflösung von Modell-Aliasen (`alias-resolved`, `alias-no-match`, `alias-no-discovery`, `alias-discovery-failed`; `alias-batch-model` tritt nicht mehr auf: Batch-Modelle werden nie gewählt, #4500) | `gateway/alias-resolver.ts` |

Pfade ohne Paketangabe liegen unter `packages/@swao/module-llm-providers/src/`.

### 1.4 In v1.4.0 ersetzte Codes (#3284)

| Alter Code | Neuer Code |
|---|---|
| `provider.bedrock.retry` | `provider.llm.bedrock.retry` (plus alle Ereignisse aus 1.1) |
| `provider.llm.anthropic.tool-call-attempt` | `provider.llm.anthropic.attempt` mit `kind: tools` und `iteration` |
| `provider.llm.gateway.ok` (App-Bereich) | `provider.llm.open-llm-provider.ok` (Portfolio- und App-Bereich) |
| `provider.llm.gateway.http-error` (App-Bereich) | `provider.llm.open-llm-provider.http-error` |
| `provider.llm.gateway.empty-response` (App-Bereich) | `provider.llm.open-llm-provider.empty-response` |

---

## 2. Timeouts, Wiederholungen und Parallelität

| Einstellung | Standard | Bedeutung |
|---|---|---|
| Versuche pro Aufruf | 6 | Ein erster Versuch und bis zu 5 Wiederholungen für jeden Provider und jede Aufrufart. Wartezeiten 3, 6, 12, 24, 48 s. Der Live-Ping von `swao health-check` nutzt 4 Versuche, damit er innerhalb seiner Grenze von 35 s antwortet. |
| Transiente HTTP-Status | 408, 429, 5xx (inklusive 529) | Werden mit Wartezeit wiederholt. Andere Status schlagen sofort fehl. |
| `SWAO_LLM_IDLE_TIMEOUT_MS` | 120000 | Idle-Timeout pro Versuch in ms: Warten auf die Antwort-Header und jede Lücke zwischen Body-Daten. `SWAO_ANTHROPIC_IDLE_TIMEOUT_MS` gilt weiterhin als Alias; sind beide gesetzt, gewinnt der Provider-neutrale Name. |
| Mindestwartezeit auf Header ohne Streaming | 300000 | OpenAI, Ollama, open-LLM, Bedrock und Tool-Aufrufe streamen nicht; Daten kommen erst, wenn das Modell fertig ist. Ihre Header-Phase nutzt den größeren Wert aus Idle-Timeout und 300 s. |
| Gesamtgrenze pro Versuch | 600000 | Harte Grenze für einen Versuch, Header und Body zusammen. |
| `providers.llm.max_concurrency` | 4 | Maximal gleichzeitig offene LLM-Requests pro Endpunkt (Provider und Endpunkt-Origin), gemeinsam für alle Passes des Prozesses. Ganze Zahl von 1 bis 64. Wird in der Workspace-`.swao.yml` gesetzt. |
| `max_concurrency` im Connector | keiner | Eine Gateway-Connector-Datei kann ein eigenes Limit setzen. Es gilt, wenn `.swao.yml` keines setzt. |

```yaml
# .swao.yml
providers:
  llm:
    max_concurrency: 2        # client gateway allows two parallel requests
    primary:
      connector: my-gateway
```

Pass 11 (Compliance) sendet seine Batch-Prompts parallel und bemisst die Anzahl am
selben Limit. Die Wartezeit auf einen freien Slot zählt nicht zum Idle-Timeout; sie
steht als `queued_ms` im Ereignis `attempt`.

---

## 3. Weitere Ereignisfamilien

Codes und Bedeutung, aus dem Code abgeleitet. Pfade liegen unter `swao/packages/`.

| Familie | Codes | Bedeutung | Quelle |
|---|---|---|---|
| `swao.run.*` | `start`, `complete`, `aborted` | Ein Assessment-Lauf einer App: Start und Ende. `complete` trägt auf jedem Ausgangspfad `status` (`complete`, `partial`, `failed` oder `aborted`, wie in `run-status.json`) und `exit_code`, auch bei Gate-Abbrüchen (`--fail-on`) und Fehlern (#3283); `aborted` wird nur bei SIGINT, SIGTERM und nicht abgefangenen Ausnahmen ausgegeben | `swao/src/commands/assess.ts`, `run-lifecycle.ts` |
| `assessment.*` | `pass.start`, `pass.complete`, `pass.connectivity-failure`, `pass.provider-error`, `pass.invalid-llm-response`, `pass.fatal`, `heartbeat` | Lebenszyklus der Passes, LLM-Fehler pro Pass, regelmäßiger Heartbeat | `swao/src/commands/assess.ts` |
| `assess.post_run.*` | `<step>.start`, `<step>.complete`, `<step>.failed` | Gemessene Schritte nach den Passes (`file_counts`, `run_manifest`, `run_context`, `scope_coverage`, `portfolio_summary`, `plan_derivation`, `findings`, `pii_scrub`, `assessment_counter`, `run_retention`); `complete` (Level info, `status: ok`) und `failed` (Level warn, `status: error`, dazu `error`) enthalten `duration_ms`. `pii_scrub.complete` enthält zusätzlich `files_scanned`, `files_scrubbed`, `values_redacted` und `redacted_by_kind` (zum Beispiel `{ email: 2, ipv4: 2 }`) (#4507). Ein Schritt protokolliert genau eines von beiden. Ein fehlgeschlagener Schritt bricht den Lauf nicht ab; `assessment_counter.failed` gibt zusätzlich eine Warnung aus, und der Lauf wird nicht gezählt (ein Schreibversuch, keine Wiederholung, also keine Doppelzählung) (#3440). LLM Assessment und Landing-Zone-Katalog haben keinen Post-Run-Timer: dort erscheint `assessment_counter.failed` allein, ohne `.start` (erwartet, keine Anomalie) | `swao/src/commands/post-run-timing.ts` |
| `assess.pass.*` | `challenge.start/.skip/.complete`, `challenge-lz.start/.skip/.complete`, `sbom.external-inputs-found` | Challenge-Passes und SBOM-Eingaben | `swao/src/commands/assess.ts`, `@swao/module-app-assessment/src/passes/pass-05-sbom.ts` |
| `assess.app.*`, `assess.lz.*` | `start`, `pass.start`, `pass.complete`, `complete`, `select.confirmed`, `provider.selected`, `region.selected`, `frameworks.selected` | Assessment-Bildschirme der TUI | `@swao/module-app-assessment/src/tui/assess/` |
| `assess.preflight.*` | `llm.ping.ok`, `llm.ping.fail` | LLM-Preflight-Ping der TUI | `@swao/module-app-assessment/src/tui/assess/shared/PreflightLlmPhase.tsx` |
| `lz.assessment.*` | `start`, `target.resolved`, `provider.start`, `provider.complete`, `provider.error` | Landing-Zone-Assessment pro Provider und Region | `swao/src/commands/assess.ts`, `lz-run-lifecycle.ts`, `lz-target-config.ts` |
| `lz.live.probe` | eines pro Scope und Probe-Aufruf | Read-only-Probe einer Landing Zone (#4265): `lz_id`, `scope_id`, `caller` (`lz.probe`, `lz.connect`, `health-check.lz_connections`, `wizard.lz-live.probe`), `read_only`, `reason` und `detected_permissions` (maskiert, keine nativen IDs), `overrides`, `proceed`, `override_hint` (nur wenn der Scope gestoppt wird), `duration_ms`; warn, wenn gestoppt. Eine Probe stoppt nichts: ein schreibfähiger Login meldet `<lz>/<scope> write-capable, needs a confirmation per run` (#4460); ein Scope, der nicht geprüft werden kann, meldet `<lz>/<scope> not probed` (warn) mit `read_only` `login-failed` oder `not-probed`, `http_status`, dem maskierten ersten Fehlertext als `reason` und `display_level` `fail` (#4496) | `@swao/module-landing-zone/src/live/session.ts` |
| `service.intake.import.*` | `start`, `complete` | `swao service init` (#4270): genau je eines; `complete` trägt `status` (`ok`, `refused`, `failed`), `source` (relativ zum Workspace, sonst der Dateiname), `rows_read`, `apps_created`, `apps_updated`, `apps_skipped`, `apps_rejected`, `apps_not_in_intake`, `duration_ms` | `@swao/module-service-assessment/src/scaffold/init.ts` |
| `service.research.*` | `prepare.start`, `prepare.phase`, `prepare.complete`, `estimate`, `start`, `app.complete`, `app.failed`, `complete` | `swao service research` (#4270): `prepare.start` als erste Zeile des Research-Kindprozesses, ein `prepare.phase` je Vorbereitungsschritt (`step`, `duration_ms`) und `prepare.complete` (`duration_ms` seit `prepare.start`) vor `start` (#4485); `estimate` (erwartete LLM-Aufrufe und Kosten, `above_threshold` gegen `service_portfolio.cost_confirm_usd`; One service zählt die gecachten Themen dieser App, #4497), ein `app.complete` oder `app.failed` pro App (`index`, `total`, geschriebene Themen, `signals`, `llm_calls`, `cost_usd`, `duration_ms`; eine fehlgeschlagene App stoppt den Batch nicht), `complete` mit `apps_ok`, `apps_failed`, `llm_calls`, `cost_usd`, `duration_ms` und `skipped_reasons` pro Thema (`no_api_key`, `no_binary_hash`, `no_input`, ...) | `@swao/module-service-assessment/src/research/research.ts`, `swao/src/commands/service-batch-log.ts` |
| `service.assess.batch.*` | `start`, `progress`, `complete`, `cancel` | Service-Assessment von N Apps (#4273), CLI `swao service assess` und der TUI-Bildschirm Service Portfolio Assessment: ein `start` (`apps_total`, `selection`, `caller`), N `progress` (`index`, `total`, `app_id`, `status`, `exit_code`, `duration_ms`, `cost_usd`), ein `complete` (`ok`, `failed`, `skipped`, `duration_ms`, `cost_usd`) oder `cancel` (`last_completed_index`) | `swao/src/commands/service-batch-log.ts` |
| `assess.service.*` | `start`, `complete` | TUI-Bildschirm Service Portfolio Assessment, analog zu `assess.app.*` (#4273): `start`, wenn ein Lauf oder eine Wiederholung bestätigt wird, `complete` mit `ok`, `exit_code`, `duration_ms` | `swao/src/tui/screens/ServiceInitScreen.tsx` |
| `lz.catalogue.*` | `update.start` | Aktualisierung des LZ-Katalogs | `@swao/module-landing-zone/src/commands/lz-premium.ts` |
| `dynamic.*` | `start`, `complete`, `skip`, `error`, `playwright-absent`, `vision.start/.complete/.skipped/.cloud/.baseline/.baseline.error` | Dynamische Analyse (Pass 10) und Screenshot-Analyse | `swao/src/commands/assess.ts` |
| `ctx.pass.*` | `ceiling-risk`, `truncation-detected`, `json-parse-error` | Ausgabegrenzen des Kontext-Pass (Pass 04) | `@swao/module-app-assessment/src/passes/pass-04-ctx.ts` |
| `pass.iac.*`, `pass.malware.*` | `scanner.start/.complete/.skipped`, `tools.missing` | IaC-Scanner und Malware-Werkzeuge | `@swao/module-app-assessment/src/passes/` |
| `provider.vcs.*` | `clone-start`, `clone-ok` | Klonen des Quell-Repositorys | `swao/src/commands/assess.ts` |
| `llm-assessment.*`, `leg.*`, `swao.llm.run.*` | `start`, `refused`, `pass.start`, `pass.complete`; `leg.start/.heartbeat/.stall/.error/.complete`; `run.start`, `run.complete` | Orchestrierung des LLM Assessment (Modellvergleich) und seiner Legs | `swao/src/commands/assess.ts`, `@swao/module-llm-assessment/src/orchestrator.ts` |
| `health-check.*` | `start`, `prefetch.start`, `prefetch.complete`, `prefetch.tools.complete`, `prefetch.failed`, `probe.start`, `probe.complete`, `lz-catalogue-provenance` | Prüfungen von `swao health-check`; `prefetch.tools.complete` (warn bei einer Zeitüberschreitung) nennt pro Versionsprüfung `ms`, `outcome` (`found`, `not_found`, `timeout`, `error`), `retry_ms` und `timed_out` (#4487, #4488) | `@swao/module-health-check/src/commands/health-check.ts` |
| `report.generate.*` | `start`, `ok`, `complete`, `error` | `swao report` | `swao/src/commands/report.ts` |
| `publish.*` | `start`, `ok`, `complete`, `error`, `precondition.missing` (warn: noch kein Live-Lauf oder kein Portfolio-Merge, nach `start`, #4125), `editor.start/.stop`, `template.export` | HTML-Publikation | `@swao/module-html-report/src/` |
| `export.*` | `start`, `complete`, `error` | Power-BI-Export | `@swao/module-powerbi/src/export.ts` |
| `ingest.*` | `start`, `complete`, `error` | Kontext-Ingestion | `swao/src/commands/ingest.ts` |
| `credential.*` | `stored`, `deleted`, `store.error`, `export`, `import` | Credential Store (nur Namen, nie Werte) | `@swao/core/src/credential-store.ts`, `swao/src/commands/credential.ts` |
| `licence.*` | `load`, `activate`, `remove`, `expired`, `invalid`, `upgrade_request`, `*.error`, `state.corrupt` | Lizenz-Lebenszyklus und Tier-Gates. `state.corrupt` (Level error, Portfolio-Scope): die Lizenz-Statusdatei (Assessment-Zähler, Fingerprint) ist kein gültiges JSON oder hat nicht die erwartete Form; sie wird nicht zurückgesetzt, ihr Inhalt bleibt als `<state>.corrupt-<hash>` erhalten und der Befehl bricht mit Hinweisen zur Wiederherstellung ab (#3440) | `swao/src/commands/license.ts`, `swao/src/lib/license-gate-error.ts`, `swao/src/tui/screens/LicenseScreen.tsx`, `@swao/core/src/license-guard.ts` |
| `wizard.*`, `setup.*`, `wsp.setup.*`, `playwright.check.*` | `step.complete` (eines pro Schritt, mit dem Schritt-Schlüssel und dem Kontext des Schritts), `step.cancelled`, `credentials.llm.ping.ok/.fail`, `llm.model-check.ok/.skipped/.fail` (Testaufruf des gewählten Modells im LLM-Schritt, #4500), `llm.connector-update` (Angebot zur Aktualisierung der Connector-Datei, #4491), `health-check.start/.complete/.empty`, `abort`, ... (`llm.configured`, `llm.secondary.configured` und `integrations.mcp.complete` sind seit #4275 entfallen: sie doppelten `step.complete` desselben Schritts) | Schritte des Setup-Assistenten | `swao/src/tui/screens/SetupWizard.tsx`, `swao/src/tui/screens/wizard/steps/` |
| `challenge.*` | `session.start`, `session.complete`, `agent.start`, `agent.complete`, `agent.error`, `auth_failed`, `output.invalid`, `error` | Stakeholder Challenge der App und LZ Sovereignty Challenge, eine Familie mit `type` (`app` oder `lz`) (#4275, Design 074 Abschnitt 5.3): eine Zeile pro Übergang; `agent.complete` trägt `agent_id`, `role`, `output`, `duration_ms`, `llm_calls`, `cost_usd`; `session.complete` trägt `agents_total`, `agents_ok`, `agents_failed`, `duration_ms` (CLI-Läufe auch `llm_calls`, `cost_usd`), App- und Portfolio-Log. Entfallen, kein Alias: `challenge.start` / `challenge.complete` (pro App-Agent und kombinierter Bericht), `challenge.stakeholder.start` / `.complete` und `challenge-lz.complete` (pro LZ-Agent); in Logs vor Sprint 158 als `challenge.agent.*` und `challenge.session.*` lesen | Challenge-Modul, `challenge/events.ts` |
| `support.bundle.*` | `start`, `created` | `swao support-bundle` | `swao/src/commands/support-bundle.ts` |
| `swao.log.file-large` | warn | Eine Logdatei hat die Größengrenze überschritten | `@swao/core/src/log.ts` |

### 3.1 Leg-Ereignisse der LLM-Bewertung im Lauf-Log (Sprint 158)

Geschrieben nach `llm-assessments/swao/<run>/log.ndjson` (Design 092 Abschnitt 5.7).

| Code | Level | Wann | Kontextfelder |
|---|---|---|---|
| `leg.heartbeat` | info | Alle 30 s, solange ein Leg läuft (`SWAO_LEG_HEARTBEAT_MS`) | `leg_id`, `elapsed_ms`, `calls_so_far`; ab #4469 auch `pass` (aktueller Pass, "03 data_classification") und, während ein Aufruf wiederholt wird, `attempt`, `max_attempts`, `last_error` (Grund der Wiederholung, zum Beispiel `timeout_idle_body`) |
| `leg.pass.start`, `leg.pass.complete` | info | Ein Pass des Legs beginnt oder endet, weitergereicht aus dem eigenen Ereignis-Log des Legs, während das Leg läuft (#4469) | `leg_id`, `pass`, `pass_id`; complete: `wall_clock_ms` |
| `leg.pass.degraded` | warn | Jeder LLM-Versuch eines Passes ist fehlgeschlagen (der Pass degradiert, #4469) | `leg_id`, `pass`, `pass_id` |
| `leg.llm.retry` | warn | Ein Leg-Aufruf wird wiederholt; Meldung `leg <id>: pass 03 ...: retry 1 of 5 after a body timeout, attempt 2 of 6 in 3 s` (#4469) | `leg_id`, `pass` oder `caller` (Challenge-Aufrufe), `provider`, `model`, `attempt`, `next_attempt`, `max_attempts`, `reason`, `delay_ms` |
| `leg.llm.timeout` | warn | Ein Versuch eines Leg-Aufrufs hat das Zeitlimit überschritten (#4469) | `leg_id`, `pass`, `provider`, `attempt`, `max_attempts`, `phase`, `limit`, `limit_ms`, `elapsed_ms` |
| `leg.llm.http-error`, `leg.llm.connectivity-failure` | warn | Ein Leg-Aufruf erhielt einen HTTP-Fehler, oder alle seine Versuche sind fehlgeschlagen (#4469) | `leg_id`, `pass`, `provider`, `attempt` / `max_attempts`, `http_status` oder `reason` |
| `leg.stall` | warn | Ein Leg-Limit hat ausgelöst (#4470): `limit: stall` = keine Leg-Aktivität für `SWAO_LEG_STALL_TIMEOUT_MS` (Standard 30 Min.; Aktivität = ein Pass-Ereignis, ein LLM-Ereignis attempt / waiting / ok / retry, ein Heartbeat mit neuem Pass oder ein neuer Aufrufdatensatz), `limit: total` = das Leg lief `SWAO_LEG_MAX_MS` (Standard 3 Std.). Der Prozessbaum des Legs wird per PID beendet | `leg_id`, `limit`, `timeout_ms`, `idle_ms`, `elapsed_ms`, `calls_so_far`, `pass`, `attempt`, `pid` |
| `leg.failed` | error | Ein Leg ist fehlgeschlagen | `leg_id`, `status`, `exit`, `calls`, `reason`, `last_phase`, `wall_clock_ms`, `spawn_ms`, `stderr_log`, `stderr_tail`, `workspace`; ab #4470 nach einem ausgelösten Limit `last_pass`, `limit`, `killed: true` und `exited` (der Prozess endete innerhalb von `SWAO_LEG_KILL_GRACE_MS`, Standard 15 s), `pid` |
| `leg.challenge.stall`, `leg.challenge-lz.stall` | warn | Ein Challenge-Limit hat ausgelöst (#4478): `limit: stall` = keine Challenge-Aktivität für `SWAO_CHALLENGE_STALL_TIMEOUT_MS` (Standard 30 Min.; Aktivität = ein neues Ereignis im Ereignis-Log des Legs oder ein neuer Aufrufdatensatz in der Senke des Legs), `limit: total` = die Challenge lief `SWAO_CHALLENGE_MAX_MS` (Standard 2 Std.). Der Prozessbaum der Challenge wird per PID beendet; das Ergebnis des Legs bleibt, und der Lauf geht weiter | `leg_id`, `llm_run_id`, `limit`, `timeout_ms`, `idle_ms`, `elapsed_ms`, `calls_so_far`, `pid` |
| `leg.challenge.complete`, `leg.challenge-lz.complete` | info / warn | Eine Leg-Challenge ist beendet; warn bei einem Exit-Code ungleich null (#4323) oder wenn der Orchestrator sie beendet hat (#4478: Meldung `leg ... challenge failed: <reason>`) | `leg_id`, `llm_run_id`, `agents`, `exit_code`, `stderr_tail`; ab #4478 nach einem ausgelösten Limit oder einem Abbruch `failure_reason`, `limit` und `killed: true` (oder `cancelled: true`), `exited` (der Prozess endete innerhalb von `SWAO_LEG_KILL_GRACE_MS`), `pid` |
| `run.synthesis.progress` | info | Jeder Syntheseschritt (`tick: false`) und alle 15 s, solange er läuft (`tick: true`, `SWAO_LLM_STATUS_TICK_MS`) (#4472) | `step`, `elapsed_ms`, `tick` |

---

## 4. Logs auswerten

```bash
# All provider events of today's runs, newest last
grep '"code":"provider.llm.' wsp/logs/portfolio-events-2026-10.ndjson | tail -50

# Calls that waited for a concurrency slot
grep '"code":"provider.llm.[a-z-]*.attempt"' wsp/logs/portfolio-events-2026-10.ndjson | grep -v '"queued_ms":0'
```

`swao support-bundle` sammelt beide Log-Bereiche für einen Supportfall.
