# SWAO-Beispielgalerie

Screenshots aus echten Bewertungsläufen: CLI, Power-BI-Berichte, Terminal-Oberfläche und der MCP-Konnektor in Claude
Desktop. Die Screenshots stammen aus früheren SWAO-Versionen (ab v1.1.0) mit echten Workspaces, einige Ansichten sehen
in der aktuellen Version daher anders aus. Die [HTML-Publikationen](#html-publications) am Ende der Seite stammen aus
SWAO 1.7.0.

Live veröffentlichte HTML-Berichte aus SWAO-Läufen finden Sie auch auf der
[SWAO-Demoseite bei here.now](https://steady-echo-yp4z.here.now/).

---

## CLI {#cli}

### `swao init`: Workspace anlegen {#sample-01}

![Ausgabe von swao init neben dem angelegten Workspace-Ordner](../../samples/01-cli-init.png)

Ein Lauf von `swao init --name <app-id>` mit der geteilten Ansicht des Windows Explorer daneben. Der Befehl installiert
das Community-Framework GDPR nach `wsp/inputs/catalogs/community`, legt die Power-BI-Vorlagen (`.pbit`) unter
`wsp/templates/powerbi` an und erstellt den Ingestion-Ordner der App unter `apps/<app-id>/ingestion`. Der rechte
Bereich zeigt den entstandenen Workspace mit drei Einträgen: `ingestion/`, `wsp/` und `.swao.yml`.

**Ein Befehl, bereit für das Portfolio.** Kein manuelles Anlegen von Ordnern, keine Suche nach Vorlagen.

---

### `swao health-check`: alle sieben Prüfungen {#sample-02}

![swao health-check mit allen sieben bestandenen Prüfungen](../../samples/02-cli-doctor.png)

Ausgabe von `swao health-check` für einen vollständig eingerichteten Enterprise-Workspace. Alle sieben Prüfungen
melden ihren Status:

| Prüfung | Ergebnis |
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

Unten steht der Fingerabdruck des Rechners, den Sie für die Anforderung eines Lizenzschlüssels brauchen. Die aktuelle
Version führt 26 Prüfungen aus ([Health Check](/de/health-check)).

---

### `swao assess`: Pipeline mit mehreren Passes {#sample-03}

![swao assess zeigt die Passes für sovereign-health live](../../samples/03-cli-assess-anthropic.png)

`swao assess --app sovereign-health` in Echtzeit. Sichtbar sind die Passes 01 (Inventar), 02 (Zustandsanalyse), 03
(Datenklassifizierung) und 04 (Kontextaufnahme), jeweils mit Signalzahl und Laufzeit beim Abschluss. Die CTX-Warnungen
zeigen, dass die Bewertung nach optionalen Kontextdateien sucht (Architekturreview, Compliance-Richtlinie,
Workshop-Notizen), die in diesem Workspace fehlen. Der Pass läuft weiter, und die Signale, die sich allein aus dem
Quellcode ableiten lassen, werden trotzdem erzeugt.

**Die Pipeline mit mehreren Passes ist das Herz von SWAO.** Drei Passes rufen das LLM auf; alles andere ist
deterministische statische Analyse.

---

## Power-BI-Berichte {#power-bi-reports}

### Anwendungs-Dashboard: Übersichtsseite {#sample-04}

![Dashboard-Seite des Power-BI-Anwendungsberichts](../../samples/04-powerbi-dashboard-overview.png)

Der Power-BI-Bericht für eine App, geöffnet mit einem echten Bewertungs-Bundle. Die Kopfzeile zeigt die Metadaten des
Engagements, das SWAO-Logo und den Zeitpunkt der Bewertung. Darunter: ein Ringdiagramm **Total Signals by outcome**,
ein Balkendiagramm **Controls With Gap by Regime ID**, das zeigt, welche Compliance-Regime die meisten offenen Lücken
haben, und Kennzahlkarten für Rationale Coverage und FP Consideration Rate. Die Tabelle unten zeigt den
Begründungstext je Signal, der jedes Urteil trägt: Damit sind die Befunde vor Auditoren vertretbar.

**Die erste Seite, die eine Beraterin oder ein Berater mit dem Kunden öffnet.** Signale, Lücken und Begründungen in
einer Ansicht.

---

### Compliance-Matrix: Status je Kontrolle {#sample-05}

![Power-BI-Seite Compliance mit der GDPR-Kontrollmatrix](../../samples/05-powerbi-compliance-matrix.png)

Die Seite Compliance mit der vollständigen GDPR-Kontrollmatrix. Die Karten oben zeigen: **5 Kontrollen Satisfied**,
**15 Kontrollen With Gap**, **1 Informational**. Die Haupttabelle listet jede GDPR-Kontrolle mit ID, Schweregrad und
Urteil (SATISFIED / PARTIAL / UNKNOWN). Der Bereich Supporting Evidence rechts verknüpft jedes Urteil mit den
Quellsignalen und Nachweis-URLs, aus denen es entstand.

**Nachvollziehbarkeit auf Audit-Niveau.** Jede Zelle führt zum Nachweis, der sie begründet.

---

### Seite Risks: Risikoregister mit Bewertung {#sample-06}

![Power-BI-Seite Risks mit Risikoregister und Diagrammen](../../samples/06-powerbi-risks.png)

Die Seite Risks mit drei Bereichen. Die **Tabelle des Risikoregisters** oben zeigt jedes Risiko mit
Wahrscheinlichkeit, Auswirkung, vollständiger Auslöserbeschreibung und Maßnahme. Der oberste Eintrag (RR-001,
Bewertung 6) betrifft personenbezogene Felder, die auf Datenbankebene unverschlüsselt gespeichert sind. Das
Balkendiagramm **Risk Score by risk\_id** ordnet alle Risiken nach Bewertung, farbig rot/orange/grün. Das Ringdiagramm
**Count of risk\_id by category** teilt das Register nach Bereich auf: application (60%), business\_processes (20%),
infrastructure\_platform (13%), enablement (7%).

**Ein Risikoregister, das Auditoren kennen.** Bewertung, Auslöser, Maßnahme und Verantwortliche in einer Ansicht.

---

### Seite Auditor: Begründung je Signal {#sample-07}

![Power-BI-Seite Auditor mit Bewertungen auf Baustein- und Signalebene](../../samples/07-powerbi-auditor.png)

Die Seite Auditor mit vier Kennzahlkarten: **Rationale Coverage 1.00**, **FP Consideration Rate 0.21**, **10 Negative
Signals**, **1 Control With Gap**. Das Balkendiagramm **Block-Level Assessments** gruppiert die Signale nach
Codebaustein und Bewertung. Darunter zeigt die Tabelle **Signal-Level False-Positive** jedes Signal mit dem Merkmal
`false_positive_considered` und dem vom LLM erzeugten Text `overall_rationale`. Diese Seite öffnet ein externer
Auditor, um zu prüfen, dass jeder Befund eine dokumentierte Herleitung hat.

**Jedes Urteil trägt eine nachvollziehbare Begründung**: `rule_engine` oder `llm`, mit sichtbarer Herleitung.

---

### Portfolio-Übersicht: Dashboard für mehrere Apps {#sample-08}

![Übersichtsseite des Power-BI-Portfolioberichts mit vier Apps](../../samples/08-powerbi-portfolio-overview.png)

Der Power-BI-Portfoliobericht mit vier bewerteten Anwendungen. Karten oben: **4 Total Apps**, **4 Apps With Critical
Risk**, **Average Coverage 24.75%**. Das Ringdiagramm **Total Apps by 7R** zeigt die Verteilung der
Migrationsstrategien im Portfolio. Die Portfoliotabelle darunter ordnet die Anwendungen nach Portabilität, Abdeckung,
negativen Signalen und gewichtetem Risiko, sodass sich leicht erkennen lässt, welche App zuerst Aufmerksamkeit braucht.

**Wächst das Portfolio auf 20 oder 50 Apps, wird diese Seite zum wichtigsten Dashboard.**

---

### Portfolio-Auditor-Zusammenfassung: Compliance über alle Apps {#sample-09}

![Power-BI-Seite Portfolio Auditor Roll-up](../../samples/09-auditor-md-excerpt.png)

Die Seite Portfolio Auditor Roll-up fasst den Compliance-Status aller Apps des Portfolios zusammen. Die Karten oben
zeigen Kennzahlen auf Portfolioebene: **Average Coverage 1.00**, **FP Consideration Rate 0.50**, **31 Negative
Signals**, **61 Total Signals**. Die Tabelle **Auditor Roll-Up** listet jede App mit eigener Abdeckung und FP-Rate.
Die Matrix **Compliance Status** zeigt jede GDPR-Kontrolle (Sicht d-10) mit dem Urteil je App nebeneinander. Die
Tabelle **Supporting Evidence** unten verknüpft jedes Urteil mit Quellsignalen und Nachweispfaden.

**Portfolio-Governance auf einer Seite.** Compliance-Verantwortliche erkennen Muster von Lücken über Apps hinweg
sofort.

---

## Terminal-Oberfläche (TUI) {#terminal-interface-tui}

### Hauptmenü {#sample-10}

![Hauptmenü der SWAO-TUI, v0.4.8](../../samples/10-tui-main-menu.png)

Die SWAO-Terminal-Oberfläche (`swao menu` aus einem beliebigen Verzeichnis). Die Statuszeile der
Enterprise-Lizenz zeigt `57/2000 used, expires 2027-06-30`. Alle neun nummerierten Optionen stehen mit ihrer
Beschreibung da:

| Taste | Option | Was sie tut |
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

Der Hinweiskasten unten zeigt die Beschreibung der markierten Option. Mit `Ctrl+G` klappen Sie ihn zu.

---

### Workspace-Setup-Assistent {#sample-11}

![Workspace-Setup-Assistent der SWAO-TUI, Schritt 1 von 7](../../samples/11-tui-workspace-setup.png)

Der Workspace-Setup-Assistent (Menüpunkt 1) bei **Schritt 1 von 7**. Die Fortschrittspunkte oben zeigen den Ablauf
dieser Version: Init, LLM, Credentials, Health Check, MCP Client, Playwright, Ready. Der aktuelle Assistent hat einen
allgemeinen Teil (Init, LLM, Credentials, MCP Client, Health Check) und danach je gewähltem Bewertungstyp ein kurzes
Setup mit eigenem Health Check und eigener Zusammenfassung ([Workspace-Setup](/de/workspace-setup)). Schritt 1 fragt
nach dem Workspace-Verzeichnis: Enter übernimmt das aktuelle Verzeichnis; vorhandene Workspaces werden erkannt und
weiterverwendet. Der Hinweiskasten (mit Ctrl+G zuklappbar) erklärt jedes Feld. Escape führt jederzeit zurück zum
Hauptmenü.

**Der Assistent ist der empfohlene Einstieg.** Er richtet Workspace, LLM-Anbieter, Zugangsdaten und MCP-Konnektor in
einem geführten Ablauf ein.

---

### Health Check: TUI-Ansicht {#sample-12}

![Health-Check-Bildschirm der SWAO-TUI mit sieben Prüfungen](../../samples/12-tui-health-check.png)

Der Bildschirm Health Check (Menüpunkt 2) mit allen sieben Prüfungen. Sieben Prüfungen zeigen **OK** in Grün; Scope
und Audit ingestion zeigen **INFO** in Cyan; Prerequisites zeigt **INFO**. Der Hinweiskasten unten beschreibt die
markierte Prüfung ausführlich. Mit `Ctrl+G` klappen Sie ihn zu. "All probes passed." bestätigt, dass der Workspace
für eine Bewertung bereit ist. Enter oder Escape führt zurück zum Hauptmenü.

---

### Run Assessment: Auswahl des Bewertungstyps {#sample-13}

![Auswahl des Bewertungstyps in der SWAO-TUI](../../samples/13-tui-run-assessment.png)

Der Bildschirm **Run Assessment** (Menüpunkt 3), aufgenommen mit einer früheren Version. Die aktuelle Version bietet
fünf Bewertungstypen:

| Typ | Befehl |
|---|---|
| Application Assessment | `swao assess --app <id>`, statische und LLM-Passes |
| Service Portfolio Assessment | `swao service ...` und `swao assess --app <id>` je Service-App |
| Landing Zone Catalog Assessment | `swao assess --type landing-zone-catalog`, Fit/Gap-Bericht der CSPs |
| Landing Zone Live Assessment | `swao assess --type landing-zone-live --lz <lz-id>` (Consultant), schreibgeschützte Sicht auf eine bereitgestellte Landing Zone |
| LLM Assessment | `swao assess --type llm`, Souveränitäts-Benchmark der Anbieter |

Der Hinweiskasten beschreibt den markierten Typ vollständig. Das Application Assessment ist der wichtigste Einstieg:
Es führt bis zu 14 Analyse-Passes über Inventar, SBOM, Kryptografie, Compliance, 7R-Synthese und
Landing-Zone-Eignung aus und erzeugt Signale, Berichte, ein BI-Bundle und eine HTML-Publikation.

---

### Bildschirm Publish HTML {#sample-14}

![Bildschirm Publish HTML der SWAO-TUI](../../samples/14-tui-publish-html.png)

Der Bildschirm Publish (Menüpunkt 5) mit zwei aktiven Publikationsoptionen und drei Einträgen "coming soon":

- **[1] Single HTML page** (`swao publish --app`): erzeugt aus dem letzten Bewertungslauf eine einzelne, in sich
  geschlossene HTML-Datei unter `apps/<id>/wsp/publications/<ts>-<id>.html` (unter 2 MB, für E-Mail geeignet).
- **[2] HTML Editor** (`swao publish --edit`): öffnet den interaktiven Editor im Browser, um die Publikation vor dem
  Speichern anzupassen.

Der Hinweiskasten beschreibt Ausgabepfad und Format der markierten Option.

---

## MCP-Konnektor {#mcp-connector}

### SWAO in Claude Desktop verbunden {#sample-15}

![SWAO-MCP-Konnektor aktiv im Konnektor-Menü von Claude Desktop](../../samples/15-mcp-connector-claude-desktop.png)

Claude Desktop mit geöffnetem Bereich Connectors, der **SWAO-Konnektor ist aktiviert** (blauer Schalter). Das Menü
zeigt die Einträge "Add from SWAO" und "Tool access" neben den üblichen Optionen der Konnektorverwaltung. Der
SWAO-Konnektor ist Teil der Beispiel-Enterprise-Bereitstellung: Für Bedienerinnen und Bediener dieses Mandanten ist
keine manuelle Konfiguration nötig.

Nach der Verbindung kann Claude die MCP-Werkzeuge von SWAO direkt aus jeder Unterhaltung aufrufen: Workspace-Signale
lesen, Compliance-Lücken abfragen und strukturierte Bewertungsbefunde liefern, die auf den echten Workspace-Daten
beruhen.

---

### MCP: Compliance-Frage in natürlicher Sprache {#sample-16}

![Claude beantwortet eine Frage zu GDPR-Risiken mit Live-Signalen aus SWAO](../../samples/16-mcp-deep-dive-question.png)

Eine Unterhaltung in Claude Desktop im Projekt **Starting SWAO**. Die Frage lautet: _"what are the key GDPR risks and
how to overcome them?"_ Claude ruft das MCP-Werkzeug **Swao signals** auf und liefert eine strukturierte, auf Signale
gestützte Antwort:

- **High, DATA-01:** Personenbezogene Daten ohne Verschlüsselung auf Datenbankebene. Patientenfelder (E-Mail, Telefon,
  Notizen, Transkripte) sind nur in der Anwendungsschicht verschlüsselt; ein Datenbank-Dump oder Backup legt sie im
  Klartext offen. Abhilfe: TDE oder Verschlüsselung auf Spaltenebene im souveränen Ziel aktivieren.
- **High, DATA-07:** Externe Kennungen (`stripe_customer_id`, `affiliate_code`) haben keine Löschregel und werden von
  der vorhandenen Routine `purge_user()` nicht erfasst. Abhilfe: `purge_user()` erweitern oder die rechtliche
  Aufbewahrungsgrundlage im Verarbeitungsverzeichnis dokumentieren.
- **High, DATA-10:** Die Löschroutine nach Art. 17 ist unvollständig: Die Funktion `cron_hard_purge()` ist im
  gescannten Quellcode abgeschnitten.

Jeder Befund stammt direkt aus dem Signalspeicher des Workspace: keine Halluzination, kein allgemeiner Rat. Die
Antwort verwendet dieselben Signal-IDs und Begründungstexte wie die Power-BI-Seite Auditor und die HTML-Publikation.

**Das ist der Aha-Moment.** Eine Frage in natürlicher Sprache; eine strukturierte Antwort auf Audit-Niveau, gestützt
auf den echten Code.

---

## HTML-Publikationen {#html-publications}

In sich geschlossene Bewertungsberichte, die Sie direkt im Browser öffnen. Alle wurden am 2026-11-27 mit SWAO 1.7.0
erzeugt: die Anwendungs-, LZ-Catalog- und LLM-Publikation mit dem Demo-Workspace Sovereign Health, die
LZ-Live-Publikationen mit schreibgeschützt gelesenen Test-Landing-Zones. Die Dateien liegen in
[`examples/publications/`](https://github.com/Accenture/SWAO/tree/main/examples/publications) des öffentlichen
Repositorys.

### Application Assessment: Sovereign Health {#pub-01}

[Live-Bericht öffnen](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-05-11-sovereign-health.html)

Ein vollständiges Application Assessment von Sovereign Health, einer fiktiven Patientenverwaltung, gegen DSGVO, DORA,
KRITIS-DE und BSI Grundschutz++. Es zeigt die Signalbefunde mit Begründung, die Compliance-Matrix, das Risikoregister,
die Landing-Zone-Eignung von vier Zielregionen, Code Health, die Kennzahlen für Abdeckung, Cloud-Native und
Portabilität sowie die 7R-Migrationsstrategie (Replatform). Der Datenqualitätshinweis oben gehört zum Beispiel: Einige
Kontrollen von BSI Grundschutz++ haben kein Urteil, weil die LLM-Bewertung in diesem Lauf fehlschlug, und die
Publikation sagt das, statt zu raten. Die Datei ist etwa 18 MB groß und braucht einen Moment zum Laden.

---

### Landing Zone Catalog Assessment: Sovereign Health {#pub-02}

[Live-Bericht öffnen](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-27-53-sovereign-health-lz.html)

Der Fit/Gap-Bericht des Service-Footprints von Sovereign Health gegen die Landing-Zone-Kataloge von vier Regionen (AWS
eu-central-1, Azure germanywestcentral, T Cloud Public eu-de und STACKIT eu01). Er zeigt ein Urteil je Region, die
Dienste, die ein Anbieter nicht anbietet, die Zertifizierungen der Anbieter und die Landing-Zone-Blocker.

---

### Landing Zone Live Assessment {#pub-04}

Das Landing Zone Live Assessment liest eine bereitgestellte Landing Zone über die schreibgeschützten APIs des
Anbieters. Native IDs und Namen sind nicht Teil dieser Publikationen: Knoten der Mandantenhierarchie sind
pseudonymisiert, Ressourcen werden nach Typ und Region gezählt, und jeder Befund trägt eine Nachweisreferenz, die nur
im lokalen Workspace aufgelöst wird.

- [Live-Bericht öffnen: AWS](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T09-00-38-aws-test-lz-live.html):
  Regionen, Dienstmatrix, Bestand, Guardrails, Kontingente, Mandantenhierarchie und Befunde einer AWS-Testorganisation.
- [Live-Bericht öffnen: T Cloud Public](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-30-44-otc-test-lz-live.html):
  dieselbe Ansicht für einen Testmandanten in T Cloud Public (früher Open Telekom Cloud).
- [Live-Bericht öffnen: STACKIT](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-31-56-stackit-test-lz-live.html):
  dieselbe Ansicht für ein STACKIT-Testprojekt, einschließlich der Quellen, die der Scope nicht lesen konnte.
- [Live-Bericht öffnen: Multi-Cloud-Portfolio](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T10-30-17-lz-live-portfolio.html):
  die drei Landing Zones in einer gemeinsamen Governance-Sicht (Enterprise), mit der Mandantenhierarchie jeder Landing
  Zone und den Abweichungen seit dem vorigen Lauf.

---

### LLM Assessment {#pub-03}

[Live-Bericht öffnen](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-32-05-llm-assessment.html)

Ein LLM Assessment von drei Modellen auf der Bewertung von Sovereign Health. Jedes Modell durchläuft die
LLM-abhängigen Passes und die Stakeholder-Challenge; der Bericht ordnet die Modelle nach Qualität, Zuverlässigkeit,
Performance, Kosten und Sicherheit, mit Laufkosten und Zahl der Aufrufe.

---

### Service Portfolio Assessment {#pub-05}

Beispiel folgt. Eine Publikation des Service Portfolio Assessment wird ergänzt, sobald sie aus einem neutralen
Demo-Intake erzeugt werden kann; Publikationen aus Kunden-Intakes werden nie veröffentlicht.
