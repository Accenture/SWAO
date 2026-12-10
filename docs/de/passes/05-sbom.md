# Pass 05: Abhängigkeiten und Schwachstellen (SBOM)

| Eigenschaft | Wert |
|---|---|
| Pass-Nummer | 05 |
| Schlüssel | `sbom` |
| Pass-Name in der Ausgabe | `sbom_cve` |
| Signal-Präfix | `SBOM` |
| Typ | Deterministisch (Regel-Engine) mit optionaler Online-Schwachstellenabfrage, kein LLM |
| Standard | Aktiv |
| Assessment-Typen | `application`; `llm` (innerhalb jedes Legs); `service` (bedingt: läuft, wenn mit den Binärdateien ein CycloneDX- oder SPDX-SBOM geliefert wird). Läuft nicht bei `landing-zone-catalog`. |
| Lizenzstufe | Nicht eingeschränkt (ab Community) |

## Wofür der Pass gedacht ist

Drittanbieter-Pakete bringen bekannte Schwachstellen und Wartungsrisiken auf jede Zielplattform mit. Pass 05 beantwortet die Frage: **„Enthalten die Abhängigkeiten der Anwendung bekannte Schwachstellen oder verwaiste Pakete, und wird die Laufzeitumgebung noch unterstützt?“**

Es ist eine Prüfung vor dem Assessment, keine vollständige Software-Composition-Analyse. Der Pass fragt die Abhängigkeiten von npm-, Maven- und Gradle-Projekten (und eines gelieferten SBOM) in einem gebündelten Aufruf bei der OSV-Schwachstellendatenbank oder in einer lokalen OSV-Datenbank ab, markiert bekannt nicht gewartete Pakete, meldet den Supportstatus der Node.js- und der Java-Laufzeit und vermerkt immer, dass vor der Migration ein vollständiger SBOM-Scan erforderlich ist.

## Was Sie bereitstellen müssen

- Den Quellbaum der Anwendung mit einer oder mehreren `package.json`-Dateien, Maven-Builds (`pom.xml`) oder Gradle-Builds (`build.gradle`, `build.gradle.kts`, mit `gradle.properties`, `gradle/libs.versions.toml` und `gradle.lockfile`, falls vorhanden) und/oder
- einen externen SBOM direkt in `wsp/inputs/compliance/` (nicht in einem Unterordner):
  - CycloneDX-JSON: `*.cdx.json`
  - Tabellenexporte: `SBOM-*.xlsx.*.csv` (die CSV je Arbeitsblatt, die [Pass 00](/de/passes/00-ingest) aus einer direkt in `ingestion/` abgelegten Datei `SBOM-*.xlsx` erzeugt) oder `*.sbom.csv`. Die CSV benötigt eine Kopfzeile mit einer Namensspalte (`packageName`, `name` oder `component`) und optional einer Versionsspalte (`version` oder `ver`); Komma und Semikolon als Trennzeichen werden beide akzeptiert.
  Damit eine CycloneDX-Datei über [Pass 00](/de/passes/00-ingest) hierher gelangt, muss ihr Name `sbom` oder `bom` enthalten (zum Beispiel `app-sbom.cdx.json`) und sie muss direkt in `ingestion/` liegen, nicht in einem Unterordner; andernfalls landet sie in `structured/`, und dieser Pass liest sie nicht.
- oder einen SBOM im Quellbaum: CycloneDX (`*.cdx.json`, `bom.json`, `sbom.json`) oder SPDX (`*.spdx.json` oder Tag-Value `*.spdx`), bis zu drei Ordnerebenen unterhalb des Quellverzeichnisses (höchstens 20 Dateien; `node_modules` und versteckte Ordner werden übersprungen). In einem [Service Portfolio Assessment](/de/service-assessment/) ist das Quellverzeichnis der Ordner mit den Binäreingaben; ein mit den Installationspaketen gelieferter SBOM wird also dort gelesen.
- Netzwerkzugang zu `https://api.osv.dev` für die Schwachstellenabfrage (die Proxy-Variablen `HTTPS_PROXY` und `HTTP_PROXY` werden beachtet), einen erreichbaren OSV-kompatiblen Spiegel oder eine lokale OSV-Datenbank für Arbeit ohne Netz: OSV-JSON-Einträge oder die Ökosystem-Exporte von osv.dev (`<Ecosystem>/all.zip`) in `wsp/inputs/osv/` oder unter `SWAO_OSV_DB_PATH`. Ohne all das läuft der Pass trotzdem und vermerkt, dass die Abfrage übersprungen wurde.

## Wie der Pass arbeitet

1. **Externe SBOMs lesen** aus der obersten Ebene von `wsp/inputs/compliance/` sowie die CycloneDX- und SPDX-Dateien im Quellbaum, und Komponentennamen sowie Versionen sammeln.
2. **`package.json`-Dateien finden.** Liegt eine im Wurzelverzeichnis, wird nur diese verwendet. Andernfalls sucht der Pass bis zu vier Verzeichnisebenen tief (ohne `node_modules` und versteckte Ordner) und verwendet höchstens fünf Dateien; damit sind typische Monorepos abgedeckt.
3. **Abhängigkeiten zusammenführen.** `dependencies` und `devDependencies` aller Dateien werden zusammengeführt; die Laufzeit-`dependencies` werden separat gehalten. Externe SBOM-Komponenten werden der zusammengeführten Liste hinzugefügt.
4. **Maven- und Gradle-Builds lesen**, ohne Maven oder Gradle auszuführen und ohne Netzwerkzugriff. Versionen stammen aus dem, was das Repository deklariert: Maven-Properties (mit Vererbung lokaler Parents), `dependencyManagement`, lokale BOM-Importe und die Spring-Boot-Familienregel; bei Gradle String-, Map- und Kotlin-Notation, Variablen, `gradle.properties`, der Versionskatalog und `gradle.lockfile` (exakt, einschließlich transitiver Abhängigkeiten). Eine Version, die sich lokal nicht auflösen lässt (entfernter Parent oder BOM, Versionsbereich, unbekannte Property), wird als nicht aufgelöst vermerkt, nie geraten. Die JVM-Dateien einer Android-App bleiben außen vor (dieselbe Regel wie in Pass 02).
5. **Schwachstellen abfragen.** Abgefragt wird jede Abhängigkeit mit konkreter Version: npm-Laufzeitabhängigkeiten, Maven- und Gradle-Abhängigkeiten außer Test-Scope und SBOM-Komponenten mit Package-URL (`pkg:npm`, `pkg:maven`). Mit einer lokalen OSV-Datenbank läuft die Abfrage offline (kein Netzwerkaufruf; betroffene Versionsbereiche werden lokal ausgewertet). Sonst sendet der Pass `POST /v1/querybatch` in Blöcken zu 1.000 Abfragen, höchstens 2.000 Abfragen je Lauf, und holt den vollständigen Eintrag von höchstens 200 verschiedenen Advisories (`/v1/vulns/{id}`) für ihren Schweregrad; Advisories über dieser Grenze behalten den Schweregrad `unknown`, die Zahl der Treffer mit high oder critical ist dann eine Untergrenze. Jeder OSV-Eintrag wird anschließend nach Schweregrad eingestuft: zuerst nach der Bewertung der Advisory-Datenbank (`CRITICAL`, `HIGH`, `MODERATE`, `LOW`), sonst nach einem numerischen Wert, sonst durch Berechnung des Basiswerts aus einem CVSS-v3-Vektor (ab 9,0 critical, ab 7,0 high, ab 4,0 medium, über 0 low). Ein Eintrag ohne diese Angaben gilt als `unknown`.
6. **Auf nicht gewartete Pakete prüfen**: Die zusammengeführte Liste wird mit einer eingebauten Liste von sechs Paketen abgeglichen: `alphavantage`, `left-pad`, `event-stream`, `node-uuid`, `csurf`, `request`.
7. **Node.js-Laufzeit bewerten** anhand des ersten gefundenen Werts von `engines.node`: Hauptversion 22 oder höher ist `active_lts`, 20 bis 21 ist `maintenance_lts`, unter 20 ist `eol`.
8. **Java-Laufzeit bewerten** bei einem Maven- oder Gradle-Build: Das niedrigste deklarierte Java-Release wird gegen `pass-catalogs/pass-05-runtime-eol.yaml` datiert. Der Status ist `eol` nach dem EOL-Datum, `near_eol`, wenn das EOL-Datum weniger als 12 Monate entfernt ist (zum Beispiel Java 8 bis 31.12.2026), davor `supported`, und `unknown` ohne Katalogeintrag oder deklariertes Release.

## Wie gemessen wird

| Signal | Wird erzeugt, wenn | Schweregrad | Bedeutung |
|---|---|---|---|
| `SBOM-01` (vorzeitiger Abbruch) | Keine `package.json`, kein Maven- oder Gradle-Build und kein externer SBOM | high | Abhängigkeitsscan nicht möglich; der Pass endet hier mit `scan_type: skipped` |
| `SBOM-00` | Mindestens eine Abhängigkeit sollte abgefragt werden, und keine Abfrage war möglich: OSV nicht erreichbar, eine OSV-Datenbank ohne lesbare Datei oder `SWAO_OSV_OFFLINE=true` ohne Datenbank | low | CVE-Daten nicht verifiziert; vor dem Produktivbetrieb ist ein manueller SBOM-Scan erforderlich |
| `SBOM-01` | Normaler Lauf | high, wenn ein abgefragtes Paket mindestens einen OSV-Eintrag mit Schweregrad high oder critical hat; medium, wenn Pakete nur niedrigere oder nicht eingestufte Einträge haben; informational, wenn nichts abgefragt wurde (zum Beispiel ein SBOM ohne Package-URLs) oder die Abfrage übersprungen wurde, weil nichts verifiziert wurde; sonst positive | Ergebnis der Abfrage: abgefragte Abhängigkeiten je Ökosystem (npm, Maven), Abfragestatus, betroffene Pakete, Abhängigkeiten ohne auflösbare Version und über der Grenze, Hinweis, dass ein vollständiger Scan Voraussetzung vor der Migration ist |
| `SBOM-02` und folgende | Je gefundenem nicht gewartetem Paket | medium | Paket wird nicht mehr gewartet (CWE-1104, Nutzung nicht gewarteter Drittkomponenten); vor dem Produktivbetrieb ersetzen |
| Nächste Nummer nach den nicht gewarteten Paketen | Bei jedem normalen Lauf | high (`eol`), low (`maintenance_lts`), sonst positive | Supportstatus der Node.js-Laufzeit |
| Signal zur Java-Laufzeit | Ein Maven- oder Gradle-Build | high (`eol`), medium (`near_eol`), low (`supported` oder `unknown`; positive, wenn der Katalog das Release positiv bewertet) | Supportstatus der Java-Laufzeit; `assessment.java_runtime` hält Release, Einstellung, Datei, EOL-Datum und Status fest |

Die Nummerierung ist dynamisch: Bei zwei nicht gewarteten Paketen heißen diese `SBOM-02` und `SBOM-03`, das Laufzeitsignal ist dann `SBOM-04`.

Der `assessment`-Block enthält `scan_type` (`osv_batch`, `osv_offline_db` oder `static_analysis`, wenn keine Abfrage möglich war), `cve_lookup` (`completed` oder `skipped`), `full_scan_required: true`, `full_scan_gate: pre_migration`, `critical_cves_found` (Anzahl geprüfter Pakete mit mindestens einem OSV-Eintrag mit Schweregrad high oder critical), `vulnerable_packages_found` (geprüfte Pakete mit irgendeinem OSV-Eintrag), `known_vulnerabilities_found` (Gesamtzahl der OSV-Einträge), `dependency_count`, `unmaintained_packages`, `external_sbom_files`, `external_sbom_component_count`, `runtime`, `node_constraint` und `node_eol_status`. `osv` hält die Details der Abfrage fest (`mode`, `queried`, `queried_by_ecosystem`, `truncated`, `unresolved_versions_not_queried`, `batch_size`, `query_cap`, `detail_cap`, `details_fetched`, `details_capped` und bei einer Offline-Abfrage `database_files`); `high_critical_vulnerabilities` listet bis zu 50 betroffene Pakete mit ihren Advisory-IDs. Bei einem Maven- oder Gradle-Projekt fasst `jvm_build` Build-Werkzeuge, Build-Dateien, Module, direkte und gesperrte transitive Abhängigkeiten, nicht aufgelöste Versionen und Spring Boot zusammen, `jvm_dependencies` listet bis zu 500 Abhängigkeiten (Gruppe, Artefakt, Version, Scope, Herkunft der Version, direkt, Build-Werkzeug, Build-Datei, Package-URL; `jvm_dependencies_truncated` zählt den Rest), und `java_runtime` hält das Ergebnis zur Java-Laufzeit fest.

**Wie die Ergebnisse in spätere Passes einfließen.** SBOM-Signale sind Evidenz für Controls zu Lieferkette und Schwachstellenmanagement, die Pass 11 (COMP) bewertet (zum Beispiel unter NIS2, DORA oder dem EU Cyber Resilience Act, wenn diese in `assessment.regimes_active` aktiv sind), sowie für [Pass 09 (SYNTH)](/de/passes/09-synth). Ein `SBOM-01` mit Schweregrad high wird zu einem abgeleiteten Sicherheits-Finding. Für einen vollständigen Schwachstellen- und Secret-Scan nutzen Sie den optionalen Malware-Pass, beschrieben unter [Malware-Scan](/de/malware-scanning).

## Drittanbieter-Module und Werkzeuge

| Name | Zweck in diesem Pass | Lizenz (Paket-Metadaten) | Gebündelt oder extern | Verhalten bei Fehlen |
|---|---|---|---|---|
| OSV-API (`api.osv.dev`) | Gebündelte Schwachstellenabfrage (`/v1/querybatch`, `/v1/vulns/{id}`) | Externer Dienst; Lizenz im Repository nicht erfasst | Extern, Netzwerkzugang | `SBOM-00` (low) wird erzeugt; `cve_lookup: skipped` |
| OSV-Datenbankdateien (Exporte von osv.dev) | Offline-Abfrage in `wsp/inputs/osv/` oder `SWAO_OSV_DB_PATH` | Vom Betreiber geliefert | Externe Dateien, lokal gelesen (`adm-zip` liest `all.zip`) | Die Online-Abfrage wird verwendet |

Der Pass nutzt das in Node.js eingebaute `fetch` sowie eigene Leser für CSV, CycloneDX-JSON und SPDX (JSON und Tag-Value). Er ruft weder OSV-Scanner noch Syft, Trivy oder ein anderes Kommandozeilenwerkzeug auf.

## Ausgaben

- `wsp/runs/<ts>/passes/05-sbom.yaml` mit Kopf (`id: 5`, `name: sbom_cve`), Signalen und `assessment`.
- Ein Eintrag `assess.pass.sbom.external-inputs-found` im App-Ereignisprotokoll, wenn externe SBOM-Dateien geladen wurden.

## Konfiguration und Einschränkungen

**Konfiguration**

| Einstellung | Wirkung |
|---|---|
| `SWAO_OSV_BASE_URL` | Basis-URL eines OSV-kompatiblen Spiegels für abgeschottete oder souveräne Umgebungen (Standard `https://api.osv.dev`) |
| `SWAO_OSV_DB_PATH` | Datei oder Ordner einer lokalen OSV-Datenbank; Standard `wsp/inputs/osv/`, falls vorhanden. Mit einer Datenbank läuft die Abfrage offline |
| `SWAO_OSV_OFFLINE=true` | Keine Netzwerkabfrage; ohne Datenbank wird die Abfrage übersprungen und `SBOM-00` erklärt das |
| `--passes sbom` | Pass allein ausführen |

**Einschränkungen und bekannte Lücken**

- Abgefragt werden nur die Ökosysteme npm und Maven; npm-devDependencies und JVM-Testabhängigkeiten werden nicht abgefragt. Höchstens 2.000 Abfragen und 200 Advisory-Details je Lauf (gezählt in `osv`); der Pass sagt in jedem Ergebnis, dass dies keinen vollständigen Scan ersetzt.
- Eine Abhängigkeit ohne lokal auflösbare Version (entfernter Parent oder BOM, Versionsbereich, npm-Bereich ohne konkrete Version) wird nicht abgefragt; die Anzahl steht in der Herleitung und in `osv.unresolved_versions_not_queried`. Python-, Go- oder Rust-Manifeste werden nicht gelesen.
- SBOM-Komponenten ohne Package-URL werden nur gegen die Liste nicht gewarteter Pakete geprüft.
- Das Laufzeitsignal setzt Node.js voraus. Fehlt eine Vorgabe `engines.node`, ist der Status `unknown`, der Schweregrad des Signals aber `positive`; lesen Sie in diesem Fall den Ableitungstext statt des Schweregrads.
- SPDX-Dateien werden nur aus dem Quellbaum gelesen; in `wsp/inputs/compliance/` werden nur CycloneDX-JSON und die CSV-Exporte gelesen.
- Dieser Pass nimmt keine Lizenzklassifizierung vor.
