# SWAO-CLI-Referenz

Dieses Dokument ist der **Wegweiser** für die `swao`-CLI. Es sagt Ihnen, zu welchem Befehl Sie in welchem Moment eines
Engagements greifen und in welcher Reihenfolge die Befehle zusammenspielen. Die genaue Liste der Flags liefert die
Hilfe in der Binary, die maßgeblich ist:

```cmd
swao --help                 :: top-level + list of subcommands
swao <subcommand> --help    :: full flag list for one command
swao assess --help          :: e.g. all flags for `assess`
```

Die Hilfe in der Binary wird aus den Befehlsmodulen erzeugt und weicht daher nie ab. Dieses Runbook erledigt die
andere Aufgabe: Es erklärt *Zweck* und *Reihenfolge*.

---

## Schnellstart (minimales Engagement)

```cmd
swao init                              :: scaffold a workspace
swao health-check                            :: pre-flight environment check
swao assess --app <appId>              :: run the 14-pass pipeline
swao report --app <appId> --view auditor
swao export                            :: emit the BI bundle
```

Für ein Portfolio (mehrere Apps in einem Engagement) springen Sie zum Abschnitt **Batch-Beispiele** unten.

---

## Ablauf eines Engagements im Überblick

```
+--------------+    +----------+    +----------+    +----------+    +----------+
|  init        |    | health-  |    |  assess  |    |  report  |    |  export  |
|  (or setup)  | -> |  check   | -> | (per app)| -> | (per app)| -> |  (BI)    |
+--------------+    +----------+    +----------+    +----------+    +----------+
                                          |               |
                                          v               v
                                    +----------+    +----------+
                                    |challenge |    |   menu   |
                                    | (review) |    |  (TUI)   |
                                    +----------+    +----------+
```

- **init / setup**: einmal je Workspace.
- **health-check**: immer vor dem ersten assess; erneut, sobald sich die Umgebung ändert (neue Lizenz, neue
  MCP-Installation, neuer Katalog).
- **assess**: einmal je App und Engagement (erneut, wenn sich Quellcode oder Importe ändern).
- **report**: Sichten für Stakeholder aus fertigen assess-Ergebnissen. Günstig zu wiederholen; keine LLM-Aufrufe.
- **export**: das BI-Bundle für die Power-BI-Dashboards. Nach jedem assess ausführen, wenn Sie aktuelle Dashboards
  wollen.
- **challenge**: optionale kritische Prüfung einer Bewertung, bevor der Bericht an den Kunden geht.

---

## Befehlskatalog

Jeder Eintrag unten gibt in einem Absatz Orientierung. `swao <command> --help` zeigt die vollständige Liste der
Optionen.

### `swao init [directory]`

**Zweck.** Einen neuen SWAO-Workspace anlegen: Engagement-Gerüst `.swao.yml`, Gerüst `apps/`, `catalogs/`,
Beispielinhalte in `imports/`. Verwenden Sie den Befehl, wenn Sie ein neues Engagement beginnen und noch kein
Workspace-Verzeichnis haben. Die `.swao.yml` in der Workspace-Wurzel (die Datei, die den Workspace für `swao assess`
und `swao report` kennzeichnet) wird geschrieben, wenn sie fehlt, und nie überschrieben; bearbeiten Sie danach ihren
Block `engagement:`. Ein erneutes `swao init` in einem Workspace ohne diese Datei legt sie an. Der Ordner für
Pass-Kataloge `wsp/inputs/pass-catalogs/` erhält nur `README.md` und `_template.yaml`: Ergänzen Sie nur die
Katalogeinträge, die Sie überschreiben wollen (siehe [Pass 08](/de/passes/08-crypto)).

**Typische Nutzung.** Erster Befehl jedes Engagements.

```cmd
swao init                  :: scaffold in the current directory
swao init C:\swao-acme     :: scaffold in a named directory
swao init --reconfigure    :: re-run the workspace scaffold; seeds missing demo frameworks only
```

`--reconfigure` ohne `--name` führt die Gerüste auf Workspace-Ebene erneut aus (Demo-Community-Frameworks,
Power-BI-Vorlagen, soweit lizenziert, `.gitignore`) und lässt `apps/` unverändert; es legt keine App an. Wie ein
einfaches erneutes `swao init` legt es unter `wsp/inputs/catalogs/community/` nur Demo-Framework-Ordner an, die fehlen
und noch nie angelegt wurden, und überschreibt nie einen vorhandenen oder geänderten Framework-Ordner; die Ausgabe
listet die angelegten Frameworks und sagt, dass vorhandene Ordner erhalten blieben. Mit `--name <app-id>` frischt es
zusätzlich das Gerüst dieser App auf, ohne ihre `.swao.yml` zu überschreiben.

`swao init` macht den Workspace zum gespeicherten Standard-Workspace (`~/.config/swao/config.json`, die letzte
Rückfallebene des MCP-Servers und von Befehlen außerhalb eines Workspace) und meldet in einer Zeile, wenn sich der
gespeicherte Standard dadurch ändert (alter Pfad zu neuem Pfad). `--no-save-default` lässt den gespeicherten Standard
unverändert, zum Beispiel für einen Test- oder Sandbox-Workspace.

Ergänzt sich mit `setup`: Beide überschneiden sich in der Funktion. `init` ist der nicht interaktive, skriptfreundliche
Weg; `setup` ist die geführte TUI.

### `swao setup`

**Zweck.** Geführter TUI-Assistent: Workspace anlegen, Zugangsdaten der Provider einrichten und Health Check in einem
Durchgang. Die bedienerfreundliche Alternative dazu, `init`, `credential set` und `health-check` von Hand
hintereinander auszuführen.

**Typische Nutzung.** Ersteinrichtung auf einem neuen Rechner, oder wenn Sie die Binary an eine neue Beraterin oder
einen neuen Berater übergeben.

```cmd
swao setup
swao setup --type lz-live                     :: open one assessment type's setup
swao setup --type service --non-interactive   :: check one type, no wizard (exit 1 = needs attention)
```

`--type` nimmt `application`, `service`, `lz-catalog`, `lz-live` oder `llm`. `--non-interactive` (oder kein
Terminal) führt den Health Check dieses Typs aus, speichert seinen Zustand in `workspace.setup_state` und gibt die
fehlgeschlagenen und gewarnten Prüfungen sowie die fehlenden Punkte aus; `--json` gibt das Ergebnis als JSON aus.
Siehe [Workspace-Setup](/de/workspace-setup).

### `swao health-check`

**Zweck.** Vorabprüfung der Umgebung. 26 Prüfungen, darunter:

- Lizenzstatus (Stufe Community / Consultant / Enterprise; Fingerabdruck)
- Verfügbarkeit von Playwright / Chromium (für den dynamischen UI-Crawl)
- Eintrag des SWAO-MCP-Servers in der Claude-Desktop-Konfiguration
- Integrität der Compliance-Kataloge (Standard- und Overlay-Regime)
- Registrierung der Importvorlagen
- Abdeckung der Nachvollziehbarkeit (Vollständigkeit von Begründung und FP-Erläuterung)
- Prüfung des BI-Export-Manifests
- Prüfungen für Service-Portfolio-Workspaces (17 bis 25) und die Verbindungen zu Live-Landing-Zones (26)

Die vollständige Liste steht unter [Health Check](/de/health-check).

Ausgabe: `ok` / `warn` / `INFO` / `FAIL` je Zeile. `--format text` (Standard), `--format yaml` oder `--format json`
für maschinenlesbare Ausgabe. Ein fehlender Credential Vault ist eine WARN (noch keine Zugangsdaten gespeichert, der
normale Zustand eines neuen Workspace); ein Vault, der sich nicht entschlüsseln lässt, ist ein FAIL.

**Typische Nutzung.** Immer vor dem ersten `assess` eines Engagements. Erneut, sobald sich die Umgebung ändert (neue
MCP-Installation, neue Lizenz, neues Katalog-Overlay).

```cmd
swao health-check
swao health-check --format json   :: machine-readable for CI
swao health-check --type llm      :: generic probes plus one assessment type
```

### `swao assess`

**Zweck.** Die vollständige Pipeline mit 14 Passes für eine App ausführen:

| # | Pass | Zweck |
|---|---|---|
| 01 | inv | Inventar (Manifest, Sprachen, Frameworks) |
| 02 | state | Zustandsbehaftung |
| 03 | data | Datenklassifizierung (LLM) |
| 04 | ctx | Kontextaufnahme (CMDB, FinOps, Incidents) |
| 05 | sbom | SBOM und CVE-Scan |
| 06 | tf | Twelve-Factor-Konformität |
| 07 | egr | Ausgehende Verbindungen / SDKs von Drittanbietern |
| 08 | crypto | Kryptografische Lage |
| 09 | synth | Synthese des 7R-Urteils (LLM) |
| 11 | comp | Compliance-Bewertung je Regime (LLM) |
| 12 | blocks | Bewertungen auf Bausteinebene (LLM) |

Pass 10 (dynamischer UI-Crawl) wird mit `--crawl` zugeschaltet. Die Landing-Zone-Eignung wird mit
`--lzr <landingZoneId>` zugeschaltet.

**Typische Nutzung.** Einmal je App und Bewertungsrunde. Erneut, wenn sich Quellcode oder Importe ändern. Mit echtem
LLM kostet eine App bei Anthropic etwa 0,05 bis 0,20 USD; `--skip-llm` führt die Pipeline kostenlos gegen
deterministische Fixtures aus.

```cmd
swao assess --app my-app
swao assess --app my-app --skip-llm          :: free dry run
swao assess --app my-app --crawl             :: include dynamic crawl
swao assess --portfolio                      :: all apps (Enterprise)
```

### `swao report`

**Zweck.** Berichte für Stakeholder aus fertigen assess-Ergebnissen erzeugen. Diese Sichten gibt es heute:

- `technical` (Standard): vollständige Signalliste für Engineers
- `exec`: einseitige Einordnung und Blocker für das Management
- `compliance`: Aufschlüsselung je Regime für GRC
- `finops`: Sicht auf Portabilität und Kosten ausgehender Verbindungen
- `migration-manager`: Runbook und Risikoregister für die Programmleitung
- `auditor`: Abdeckung der Nachvollziehbarkeit mit FP-Erläuterungen
- `lzr`: Sicht mit Fokus auf Landing-Zone-Eignung

Drei Formate in jeder Stufe: `text` (Standard), `yaml`, `json`. `pdf` und `html` brauchen eine Consultant- oder
Enterprise-Lizenz. `--view auditor --format json` erzeugt eine mit Zod validierte Nutzlast für CI- und
ETL-Verbraucher.

**Typische Nutzung.** Nach jedem assess. Günstig (keine LLM-Aufrufe); erzeugen Sie die Berichte beliebig oft neu,
während die Sichten nach Rückmeldungen der Stakeholder angepasst werden.

```cmd
swao report --app my-app --view auditor
swao report --app my-app --view exec --format yaml
swao report --app my-app --all-views    :: write all views to wsp/reports/
swao report --app my-app --run 2026-10-18T21-36-25   :: report that run, not the latest
```

`--run <id>` (auch als `runs/<id>` angenommen) wählt `wsp/runs/<id>` für die Daten, jede Sicht, die Zuordnung der
Challenge und den Namen der Ausgabedatei, bei Anwendungsberichten und bei Berichten mit
`--type landing-zone-catalog`. Eine ungültige ID, ein fehlender Lauf oder ein Lauf eines anderen Bewertungstyps endet
mit Exit-Code 1 und einer `[error]`-Zeile, statt auf den letzten Lauf auszuweichen.

### `swao export`

**Zweck.** Das BI-Export-Bundle erzeugen: Sternschema mit 19 Tabellen als CSV, NDJSON und XLSX, dazu die
Power-BI-Vorlagen `swao-report.pbit` und `swao-portfolio.pbit`, bereit zur Aktualisierung gegen das Bundle. Der Pfad
des Bundles wird am Ende ausgegeben: Fügen Sie ihn in Power BI Desktop in den Parameter SWAOExportPath ein.

**Typische Nutzung.** Nach jedem assess (einzelne App) oder nach dem letzten assess eines Portfolios (mit
`--portfolio` für die Zusammenfassung). Der Ablauf ist `assess` -> `assess` -> ... -> `export`.

```cmd
swao export                       :: single-app bundle (auto-detects)
swao export --app my-app          :: explicit single-app
swao export --portfolio           :: portfolio bundle (Enterprise)
```

### `swao publish`

**Zweck.** Eine in sich geschlossene HTML-Publikation eines Bewertungslaufs schreiben (ab Consultant). Das Profil
folgt dem Typ des Laufs; die Kurzformen wählen ein anderes: `--lz` (Landing Zone Catalog), `--llm` (LLM Assessment),
`--lz-live <lz-id>` (Landing Zone Live einer registrierten Landing Zone). `--portfolio` erzeugt den Engagement Hub
und die Portfolio-Sichten, `--edit` öffnet den Publikationseditor im Browser (beides Enterprise). Siehe
[HTML veröffentlichen](/de/publish-html).

**Typische Nutzung.** Nach einer Bewertung, um einer Stakeholderin oder einem Stakeholder eine einzige Datei zu
übergeben, die offline funktioniert.

```cmd
swao publish --app my-app                  :: Application Assessment
swao publish --app my-app --lz             :: Landing Zone Catalog Assessment
swao publish --app my-app --llm            :: LLM Assessment
swao publish --lz-live otc-prod            :: Landing Zone Live Assessment
swao publish --portfolio                   :: Engagement Hub (Enterprise)
```

### `swao challenge`

**Zweck.** Kritische Prüfung einer Bewertung durch einen simulierten Stakeholder-Agenten (legal-counsel,
programme-board, security-lead, risk-officer, CFO usw.). Jeder Agent liest das Bewertungsergebnis und liefert eine
strukturierte Kritik mit konkretem Widerspruch. Die Ausgabe landet in `wsp/challenges/<agent>-<ts>.yaml`.

**Typische Nutzung.** Vor dem Versand des Berichts an den Kunden; der Agent findet Lücken, die die Passes nicht
aufgedeckt haben. Erfordert die Stufe Enterprise.

```cmd
swao challenge --app my-app --agent legal-counsel
swao challenge --app my-app --agent programme-board --report
```

### `swao menu`

**Zweck.** Vollbild-TUI für alle, die interaktive Navigation dem Zusammensetzen von Flags vorziehen. Dieselben
Funktionen wie die CLI: assess, report, export, Lizenz, Verwaltung der Zugangsdaten, Setup-Assistent, Regime-Auswahl,
Portfolio-Operationen.

**Typische Nutzung.** Bei einer Vorführung von SWAO beim Kunden, oder wenn Optionen schrittweise angeboten werden
sollen, statt sich die Syntax der Flags zu merken.

```cmd
swao menu
```

### `swao license`

**Zweck.** Lizenzverwaltung. Drei Unterbefehle:

- `status`: aktuelle Stufe, Fingerabdruck und Nutzungszähler anzeigen
- `request`: eine E-Mail-Vorlage für die Lizenzanfrage erzeugen, mit dem Fingerabdruck des Rechners vorausgefüllt
- `activate <key>`: einen per E-Mail erhaltenen Lizenzschlüssel installieren

**Typische Nutzung.** Upgrade von Community auf Consultant oder Enterprise, wenn das Engagement den Portfolio-Modus,
den PDF-Export, die Terraform-Erzeugung oder `--challenge` braucht. Lizenzen für Enterprise und Consultant sind an den
Rechner gebunden.

**Exit-Codes der Lizenzprüfung.** Ein Befehl, der eine höhere Stufe braucht, gibt den Block `[LICENSE]` mit der
erforderlichen Lizenz aus und endet mit Exit-Code 2 (ADR-0055). Ein aufgebrauchtes Bewertungskontingent endet
ebenfalls mit 2; eine ungültige Lizenzdatei mit 3.

```cmd
swao license status
swao license request
swao license activate <key-from-email>
```

### `swao mcp`

**Zweck.** Den SWAO-MCP-Server starten, standardmäßig mit dem stdio-Transport. Stellt `swao_assess`, `swao_report`,
`swao_health_check` und `swao_challenge` als MCP-Werkzeuge für Claude Desktop, Claude.ai im Web oder jeden
MCP-kompatiblen Client bereit.

Werkzeuge der Service-Portfolio-Bewertung (#3213): `swao_service_portfolio`, `swao_service_app`,
`swao_service_research`, `swao_service_waves`, `swao_service_vendors`, `swao_service_delta`,
`swao_service_scaffold`, `swao_service_runs` (lesend; Gate `service-assessment`, Community) und `swao_service_init`,
`swao_service_research_run`, `swao_service_export` (Export: Enterprise), die MCP-Gegenstücke zu `swao service`.
Siehe das Runbook zur MCP-Integration, Abschnitt 4.1.

```
swao mcp [options]
swao mcp install
```

| Flag | Beschreibung |
|---|---|
| `--http` | HTTP-Transport statt stdio verwenden (optional) |
| `--port <port>` | Port (Standard: 3737, nur mit `--http`) |
| `--workspace <path>` | Wurzelpfad des Workspace festlegen (hat Vorrang vor der Erkennung über das aktuelle Verzeichnis) |
| `--host <addr>` | Bindeadresse des HTTP-Transports (Standard `localhost`); eine Adresse außerhalb von Loopback braucht `--allow-remote` |
| `--allow-remote` | Bindung außerhalb von Loopback erlauben; startet ohne `SWAO_MCP_TOKEN` nicht (Exit-Code 2) |
| `--replace` | Einen SWAO-MCP-Server neu starten, der bereits auf dem Port läuft |

**Bearer-Token (HTTP-Transport).** Ist die Umgebungsvariable `SWAO_MCP_TOKEN` gesetzt, muss jede Anfrage
`Authorization: Bearer <token>` mitsenden; ein fehlendes oder falsches Token erhält HTTP 401. Die lokale Nutzung ohne
Token bleibt unverändert. Die Regeln für Bindeadresse und Port beschreibt das
[Runbook zur MCP-Integration](/de/runbooks/mcp-integration).

**Typische Nutzung.** Wird nicht direkt aufgerufen. Claude Desktop startet den Server anhand des Eintrags
`mcpServers` in seiner Konfigurationsdatei. Im `health-check` unter `SWAO-MCP` sichtbar.

**Speicherorte der Claude-Desktop-Konfiguration (Windows).**

- Installation aus dem Microsoft Store (MSIX):
  `%LOCALAPPDATA%\Packages\Claude_<id>\LocalCache\Roaming\Claude\claude_desktop_config.json`
  (nur berücksichtigt, wenn dieser Ordner existiert, also nachdem Claude Desktop mindestens einmal lief)
- Direkte .exe-Installation (klassisch):
  `%APPDATA%\Claude\claude_desktop_config.json`

Claude Desktop liest die Store-Konfiguration (MSIX), wenn es sie gibt, sonst die Konfiguration unter `%APPDATA%`.
Unter macOS liegt die Konfiguration unter `~/Library/Application Support/Claude/claude_desktop_config.json`.

**SWAO registrieren.** `swao mcp install`, `swao init --mcp` und der Schritt MCP-Client des Setup-Assistenten folgen
derselben Regel: Sie aktualisieren die Konfiguration, die Claude Desktop liest (bei Bedarf neu angelegt), sowie jede
weitere Konfiguration, die bereits einen SWAO-Eintrag hat, und listen jede Datei mit ihrem Ergebnis. Eine
Konfiguration ohne SWAO-Eintrag wird nicht angelegt oder geändert, solange Claude Desktop die Store-Konfiguration
liest. Alle drei registrieren dieselbe Binary: eine stabile Kopie im Ordner der laufenden Binary, damit ein Neubau
oder ein Upgrade der heruntergeladenen Binary nicht daran scheitert, dass Claude Desktop die registrierte Datei offen
hält. Die Kopie trägt auf jeder Plattform den Namen der Stufe der laufenden Binary
(`swao-<tier>-<os>-<arch>[.exe]`; die Enterprise-Binary für Windows registriert `swao-enterprise-win-x64.exe`), damit
eine Release-Binary unter ihrem eigenen Namen registriert wird und die Binary einer Stufe nie die einer anderen
überschreibt. Die Registrierung des MCP-Servers ist eine Enterprise-Funktion: Aus der Community- oder
Consultant-Binary oder ohne Enterprise-Lizenz lehnen alle drei mit der Meldung `[LICENSE]` ab (die CLI endet mit
Exit-Code 1), bevor etwas kopiert oder geschrieben wird. Kopiert wird nur, wenn die laufende Binary eine
SWAO-Release-Binary ist: Läuft SWAO aus dem Quellcode (`node dist/index.js`), wird nichts kopiert, und der Eintrag
registriert `node` mit dem Skriptpfad und `mcp` als Argumenten. Ein vorhandener SWAO-Eintrag wird unter jedem
Schlüssel erkannt, ob er eine SWAO-Binary oder `node` mit einem SWAO-Skript registriert, und an Ort und Stelle
aktualisiert. Beenden Sie Claude Desktop nach jedem Upgrade vollständig über das Symbol im Infobereich (Beenden,
nicht nur das Fenster schließen), führen Sie `swao mcp install` aus und starten Sie Claude Desktop neu. Solange
Claude Desktop läuft, hält es die stabile Kopie offen, sodass sie nicht aufgefrischt werden kann: `swao mcp install`
gibt dann eine Warnung aus und lässt die vorherige Kopie registriert.

```cmd
swao mcp           :: typically auto-launched by Claude Desktop
swao mcp --http --port 3737   :: HTTP transport on localhost for Claude Code
swao mcp install   :: write or refresh the SWAO entry in the Claude Desktop config(s)
```

### `swao lz`

**Zweck.** Landing Zones: die mitgelieferten und die Workspace-Kataloge sowie Live-Landing-Zones.
`swao lz catalogue list|show|copy|new|update` arbeitet mit den Katalogen (siehe
[Landing-Zone-Katalog-Bewertung](/de/assessment/landing-zone)). `swao lz connect|probe|list|remove` registriert eine
bereitgestellte Landing Zone, legt ihre Zugangsdaten im Vault als `lz:<lz-id>:<scope-id>:<field>` ab und prüft, dass
sie nur lesend sind. `swao lz scan --mode live` liest ihre Scopes in einen Ordner, und `swao lz diff` vergleicht zwei
Live-Läufe (beides Consultant).

**Typische Nutzung.** Eine Landing Zone einmal verbinden, dann `swao assess --type landing-zone-live --lz <lz-id>` und
`swao publish --lz-live <lz-id>` ausführen. Siehe [Landing-Zone-Live-Bewertung](/de/assessment/landing-zone-live).

`swao lz list` zeigt für jeden Scope, der ein Sitzungsende speichert (zum Beispiel Sitzungsschlüssel von AWS SSO),
den Ablaufzeitpunkt und die verbleibende Zeit. Zwei Optionen machen daraus eine Vorabprüfung für unbeaufsichtigte
Läufe:

| Option | Wirkung |
|---|---|
| `--check-expiry` | Exit-Code 3, wenn eine gespeicherte Sitzung abgelaufen oder unlesbar ist oder innerhalb des Fensters endet (Standard 15m); jeder solche Scope wird mit dem Befehl zur Auffrischung genannt. Scopes ohne gespeichertes Ablaufdatum bestehen. |
| `--min-valid <duration>` | Das Fenster der Prüfung, zum Beispiel `2h`, `30m` oder `1h30m`; schließt `--check-expiry` ein. Eine ungültige Dauer endet mit Exit-Code 1. |

`swao lz credentials refresh <lz-id> [<scope-id>...]` erneuert die AWS-SSO-Sitzung von AWS-Scopes mit Sitzungsschlüsseln: Sie melden sich je SSO-Start-URL und Region einmal im Browser an (Gerätecode), und die neuen kurzlebigen Schlüssel und ihr Ablaufzeitpunkt werden im Vault gespeichert, ein Schreibvorgang je Scope. Ohne Scope erneuert der Befehl jeden Scope der Landing Zone mit Sitzungsschlüsseln, der keine gespeicherten Schlüssel hat oder dessen Sitzung abgelaufen ist oder innerhalb von 15 Minuten endet. `--no-browser` gibt nur die Anmelde-URL aus; `--profile` und `--aws-profile` wählen das SSO-Profil des ersten genannten Scopes. SWAO bleibt gegenüber der Cloud nur lesend.

```cmd
swao lz connect otc-prod --provider otc --scope platform --kind platform --auth iam-password-token --region eu-de --credentials-file otc-prod.creds
swao lz list
swao lz list --check-expiry --min-valid 2h   :: exit 3 when a session ends within 2 hours
swao lz probe otc-prod
swao lz credentials refresh aws-prod          :: one sign-in per SSO start URL for every due scope
```

### `swao credential`

**Zweck.** API-Schlüssel der Provider im Schlüsselbund des Betriebssystems ablegen (Windows-Anmeldeinformationsverwaltung
/ macOS-Schlüsselbund / libsecret). So landen keine Geheimnisse in `.swao.yml`, in auf die Festplatte geschriebenen
Umgebungsvariablen oder in Prozessargumenten.

Unterbefehle: `set`, `get`, `list`, `delete`. Unterstützte Schlüssel sind unter anderem `anthropic-api-key`,
Schlüssel der AWS-, Azure- und meshStack-Adapter (für den LZR-Pass).

**Typische Nutzung.** Ersteinrichtung auf jedem Rechner. Führen Sie `set anthropic-api-key` einmal aus; spätere
assess-Aufrufe holen den Schlüssel aus dem Schlüsselbund.

```cmd
swao credential set anthropic-api-key
swao credential list
```

### `swao regime-select`

**Zweck.** Die Compliance-Regime wählen, gegen die ein vorhandener Workspace bewertet wird. Standardmäßig eine
interaktive Auswahl (TUI); `--regimes` für nicht interaktive Batch-Nutzung. Aktualisiert die Liste `regimes:` in
`.swao.yml`; Pass 11 liest beim nächsten assess aus dieser Liste.

**Typische Nutzung.** Wenn ein Engagement mittendrin einen neuen regulatorischen Umfang erhält (etwa ein vorhandener
DORA-Workspace zusätzlich die DSGVO).

```cmd
swao regime-select
swao regime-select --regimes BSI_C5,DORA,GDPR
```

### `swao migrate-workspace [directory]`

**Zweck.** Einen älteren Workspace auf das Layout `wsp/inputs/` umstellen. Verschiebt die Ordner `imports/` und
`source/` jeder App unter `wsp/inputs/` und passt die Pfade in `.swao.yml` an. Idempotent.

**Typische Nutzung.** Einmal je älterem Workspace vor dem ersten assess ab v0.0.27. Neue Workspaces aus `init` nutzen
bereits das aktuelle Layout und brauchen keine Migration.

```cmd
swao migrate-workspace             :: current directory
swao migrate-workspace C:\old-ws   :: explicit path
```

### `swao install-playwright`

**Zweck.** Das Chromium-Paket herunterladen, das Pass 10 (dynamischer UI-Crawl) braucht. Es wird im
Standard-Cache-Verzeichnis von Playwright gespeichert und übersteht so Upgrades der Binary.

**Typische Nutzung.** Bevor Sie zum ersten Mal `assess --crawl` ausführen. `health-check` warnt, wenn Chromium fehlt,
und verweist hierher.

```cmd
swao install-playwright
```

### `swao generate-tf`

**Zweck.** Terraform-Module für eine souveräne Landing Zone auf Basis der wsp-plan-Ausgabe erzeugen. Liest den
gewählten Eintrag des Landing-Zone-Katalogs aus der assess-Pipeline und erzeugt HCL, bereit für `terraform apply`.
Enterprise-Roadmap: Die Enterprise-Binary gibt einen Hinweis "coming soon" aus; niedrigere Stufen geben den
Enterprise-Block `[LICENSE]` aus und enden mit Exit-Code 2.

**Typische Nutzung.** Wenn assess fertig ist und das 7R-Urteil Rehost / Replatform / Refactor / Re-architect lautet
(jede Einordnung, die in der Cloud landet). Bei Retain / Retire entfällt der Schritt.

```cmd
swao generate-tf --app my-app
```

---

## Häufige Abläufe

### Eine App, eine Person, ein Engagement

```cmd
swao init
swao credential set anthropic-api-key
swao health-check
swao assess --app my-app
swao report --app my-app --view auditor
swao export
```

### Portfolio (mehrere Apps in einem Engagement)

```cmd
swao init
swao credential set anthropic-api-key
swao health-check
swao assess --app app-one
swao assess --app app-two
swao assess --app app-three
swao report --app app-one --view auditor
swao report --app app-two --view auditor
swao report --app app-three --view auditor
swao export --portfolio
```

Eine skriptgesteuerte Fassung dieser Schleife finden Sie unter **Batch-Beispiele** unten.

### Iteration nach Änderungen durch die Bearbeiterin oder den Bearbeiter

```cmd
:: edit imports/cmdb.csv or .swao.yml regimes...
swao assess --app my-app    :: re-run to pick up changes
swao export                 :: refresh BI bundle
```

### Iteration ohne Kosten für LLM-Aufrufe

```cmd
swao assess --app my-app --skip-llm
swao report --app my-app --view technical
```

---

## Batch-Beispiele

Anpassbare Batch-Skripte für den üblichen Ablauf mit mehreren Apps und Portfolio liegen unter
`examples/batch-samples/`:

- `assess-portfolio.cmd`: Windows; durchläuft eine einstellbare App-Liste, führt `health-check` als Vorabprüfung aus,
  hält bei jedem Fehler an und endet mit `export --portfolio`.
- `assess-portfolio.sh`: POSIX-Gegenstück (macOS / Linux / Git Bash).
- `README.md`: Anleitung: welche Variablen anzupassen sind, wie die Skripte laufen, wie die Exit-Codes zu lesen sind.

Kopieren Sie das Skript in den Workspace, passen Sie die drei Variablen oben an (Pfad der Binary, Workspace,
App-Liste) und führen Sie es aus. Beide Beispiele halten beim ersten Fehler an, damit keine unvollständigen Bundles
unbemerkt entstehen.

---

## Details erfahren: immer über `--help`

Jedes Flag, jeder Standardwert und jede Aufzählung von Optionen der Binary steht hinter `--help`. Dieses Runbook wird
aktualisiert, wenn sich die *Form* eines Engagements ändert; Änderungen auf Ebene der Flags erscheinen automatisch in
der Hilfe der Binary.

```cmd
swao --help
swao assess --help
swao report --help
swao export --help
swao health-check --help
```

Widerspricht etwas in diesem Runbook `swao <cmd> --help`, hat die Hilfe recht: Melden Sie eine Korrektur der Doku.

---

## Weitere Informationen

- Online-Handbuch (VitePress): die vollständige Flag-Referenz über `swao <subcommand> --help`.
- Projektseite: https://accenture.github.io/SWAO/de/
- Issues: https://github.com/Accenture/SWAO/issues
- Diskussionen: https://github.com/Accenture/SWAO/discussions
