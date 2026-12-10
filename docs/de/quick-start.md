# SWAO: Schnellstart

**Lesezeit:** 5 Minuten. **Von der Installation zur ersten Bewertung:** ca. 15 Minuten.

SWAO ist eine souveräne Workload-Bewertungsplattform. Aus einer Cloud-Anwendung erstellt es:
einen audit-konformen Bewertungsbericht, ein PowerBI-Dashboard, eine HTML-Veröffentlichung
und ein 7R-Migrationsurteil, mit vollständiger Nachvollziehbarkeit für jedes Signal und jedes Compliance-Urteil.

<iframe
  width="100%"
  style="aspect-ratio: 16/9; border: none; border-radius: 8px;"
  src="https://www.youtube.com/embed/WFH7jiuhMj4"
  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
  allowfullscreen>
</iframe>

---

## Voraussetzungen

- Windows / macOS / Linux (keine Laufzeitumgebung erforderlich, vorkompiliertes Binary)
- Einen zu bewertenden Workload (eigenes Repository oder der mitgelieferte Beispiel-Workspace)
- Optional: **Anthropic-API-Schlüssel** für echte LLM-Analyse. Ohne ihn liefert `--skip-llm`
  deterministische Ergebnisse offline.
- Optional: **Power BI Desktop** (nur Windows), um das Dashboard zu öffnen.

---

## Installation

Laden Sie das Binary für Ihre Plattform von der [SWAO-Releases-Seite](https://github.com/Accenture/SWAO/releases/latest) herunter:

| Plattform | Datei |
|---|---|
| Windows x64 | `swao-community-win-x64.exe` |
| macOS Apple Silicon | `swao-community-macos-arm64` |
| macOS Intel | `swao-community-macos-x64` |
| Linux x64 | `swao-community-linux-x64` |

```bash
# macOS / Linux: ausführbar machen und auf den PATH legen
chmod +x swao-community-linux-x64
mv swao-community-linux-x64 /usr/local/bin/swao
```

Verifizieren:

```bash
swao --version
# SWAO, Sovereign Workload Assessment and Onboarding v1.8.0 (Community)
```

---

## Erste Bewertung: über die geführte Oberfläche

Starten Sie `swao menu`, um die Terminal-Oberfläche zu öffnen (`swao` ohne Befehl gibt die Hilfe aus):

```bash
swao menu
```

Das Hauptmenü erscheint (die Menüeinträge sind englisch):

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

Navigieren Sie mit den Pfeiltasten oder tippen Sie die Nummer.

> Siehe auch: [Beispielgalerie: TUI-Hauptmenü](/de/samples/#sample-10)

### Schritt 1: Workspace Setup

Wählen Sie **1. Workspace Setup**. Der Assistent hat einen allgemeinen Teil und ein kurzes Setup je Bewertungstyp:

1. **Workspace**: Engagement-Name, Kundenkürzel, verantwortliche Person und Workspace-Verzeichnis (z. B. `mein-engagement`).
2. **LLM-Anbieter**: Anthropic Claude, OpenAI, Amazon Bedrock Gateway, ein lokales Ollama-Modell oder ein Stub
   für Offline-Tests.
3. **Zugangsdaten**: der API-Schlüssel des gewählten Anbieters.
4. Der optionale Schritt **MCP-Client** und ein **Health Check** der allgemeinen Konfiguration.
5. **Welche Bewertungen führen Sie aus?**: Kreuzen Sie die benötigten Bewertungstypen an, für diese Anleitung
   **Application Assessment**. Jeder gewählte Typ bekommt ein eigenes kurzes Setup (für das Application
   Assessment: erste App, Quellzugriff, Playwright, Testcode und Werkzeuge), einen Health Check nur für
   diesen Typ und eine Zusammenfassung **Fertig**.

Einen weiteren Bewertungstyp richten Sie später über denselben Menüeintrag ein. Die Schritte jedes Typs
beschreibt [Workspace-Setup](/de/workspace-setup).

Neue Workspaces enthalten vier Demo-Rahmenwerke. Weitere kopieren Sie jederzeit von
[GitHub](https://github.com/Accenture/SWAO/tree/main/community-frameworks) nach `wsp/inputs/catalogs/community/` (`swao framework list` listet die Rahmenwerke im Workspace); die Rahmenwerke je App
wählen Sie beim Ausführen der Bewertung.

Der Assistent legt den Workspace-Ordner und die Konfiguration auf der Festplatte an. Weitere Einrichtung ist nicht nötig.

### Schritt 2: Health Check

Wählen Sie **2. Health Check** im Hauptmenü. Die Vorabprüfungen laufen (26 im aktuellen Release; mit
`swao health-check --type <typ>` nur die Prüfungen eines Bewertungstyps), und jede meldet `ok` oder eine konkrete
Maßnahme. Darunter:

| Prüfung | Was sie prüft |
|---|---|
| Lizenz | Edition erkannt und gültig |
| Playwright | Bereitschaft für die dynamische Analyse |
| MCP | Konfiguration des Model Context Protocol |
| Compliance-Kataloge | Framework-Dateien vorhanden und konsistent |
| Importvorlagen | Struktur des Ingestion-Ordners |
| Nachvollziehbarkeit | Audit-Felder der Signale aktiviert |
| BI-Export-Bundle | Integrität des vorigen Exports |

Sind alle Prüfungen grün, sind Sie bereit für die Bewertung.

> Siehe auch: [Beispielgalerie: Health Check](/de/samples/#sample-12)

### Schritt 3: Bewertung

<iframe
  width="100%"
  style="aspect-ratio: 16/9; border: none; border-radius: 8px;"
  src="https://www.youtube.com/embed/_7fUUIq7XH4"
  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
  allowfullscreen>
</iframe>

Wählen Sie **3. Run Assessment** im Hauptmenü und dann **Application Assessment** (die vollständige
Quellcode-Pipeline), danach die App, die Frameworks, die Passes und optional die Ziel-Landing-Zones.
Der letzte Schritt, **Review**, zeigt Ihre Auswahl und die geschätzten LLM-Kosten; erst sein Enter
(`Enter start the run`) startet den Lauf. SWAO läuft dann automatisch; ein Fortschrittsbalken zeigt
jeden Pass. Siehe [Anwendungsbewertung](/de/assessment/application#schritt-fur-schritt-tui).

Typische Dauer und Kosten:

| Workload-Größe | Dauer (Anthropic) | Kosten (Anthropic) |
|---|---|---|
| Klein (<100 Dateien) | ca. 30 Sek. | ca. 0,02 USD |
| Mittel (~1.000 Dateien) | 3-5 Min. | ca. 0,10 USD |
| Groß (~10.000 Dateien) | 10-15 Min. | ca. 0,50 USD |

Durch das Prompt-Caching von Anthropic kosten Wiederholungsläufe fast nichts: Ein dreimonatiges Engagement mit
einem SWAO-Lauf pro Woche kostet Tokens im einstelligen Dollarbereich.

### Schritt 4: Ergebnisse ansehen

Öffnen Sie nach der Bewertung die HTML-Veröffentlichung:

```
wsp/publications/latest/index.html
```

Die Veröffentlichung enthält eine Zusammenfassung für das Management, die vollständige Signalspur, die
Compliance-Tabelle und die Auditor-Sicht, alles in einer in sich geschlossenen Datei, die Sie per E-Mail
versenden oder offline nutzen können.

---

## Das PowerBI-Dashboard

Wenn Sie Power BI Desktop haben, liegt die `.pbit`-Vorlage in Ihrem Workspace:

```
wsp/templates/powerbi/swao-report.pbit
```

Öffnen Sie sie in Power BI Desktop. Wenn nach `SWAOExportPath` gefragt wird, fügen Sie den Pfad zum
`star/`-Ordner Ihres letzten Exports ein:

```
C:\my-engagement\apps\my-app\wsp\exports\2026-05-11T12-00-00\star
```

Klicken Sie auf **Laden**. Sechs Seiten werden dargestellt: Overview, Compliance, Signals, Risks, Auditor, Run Stats.

Für Portfolio-Bewertungen (mehrere Apps) verwenden Sie `swao-portfolio.pbit` mit dem Parameter
`SWAOPortfolioExportPath`. Abläufe mit mehreren Bundles beschreibt das [Export-BI-Runbook](/de/export-bi).

Kein Power BI? Öffnen Sie `wsp/exports/<ts>/xlsx/swao-export.xlsx` in Excel: dieselben Daten in einer
Arbeitsmappe mit 18 Blättern.

---

## Was Sie erzeugt haben

Nach den Schritten oben enthält Ihr Workspace:

```
wsp/
+-- runs/<timestamp>/
|   +-- passes/01-inv.yaml ... 14-evidence.yaml
|   +-- run-manifest.json    LLM-Anbieter, Kosten, Schemaversion
+-- exports/<timestamp>/
|   +-- star/                17 CSV-Dateien (Sternschema, UTF-8 mit BOM)
|   +-- ndjson/              17 Spiegeldateien für ETL-Pipelines
|   +-- xlsx/swao-export.xlsx
|   +-- manifest.yaml        SHA-256 und Zeilenzahl je Datei
+-- publications/latest/
|   +-- index.html           in sich geschlossener HTML-Bericht
+-- reports/auditor.md       Audit-Bericht in Markdown
```

Jedes Signal trägt: **outcome**, **derivation**, **false_positive_considered**,
**assessor** (rule_engine oder llm) und **assessed_at** (ISO-Zeitstempel).

---

## Alternativ: über die Befehlszeile

Dieselben Schritte lassen sich direkt im Terminal ausführen:

```bash
# 1. Workspace anlegen
swao init --name meine-app

# 2. LLM-Schlüssel setzen
swao credential set anthropic-api-key <ihr-api-schluessel>

# 3. Compliance-Framework in den Workspace kopieren und auswählen
#    (Ordner gdpr von github.com/Accenture/SWAO/tree/main/community-frameworks
#    nach wsp/inputs/catalogs/community/gdpr/ kopieren)
swao regime-select --app meine-app --regimes GDPR

# 4. Vorabprüfung
swao health-check

# 5. Bewerten und exportieren
swao assess --app meine-app
swao export --app meine-app --formats csv,ndjson,xlsx
```

---

## Nächste Schritte

| Sie möchten | Lesen Sie |
|---|---|
| Mit einem neuen Export in Power BI erneut laden | [Export-BI-Runbook](/de/export-bi) |
| Ein Community-Framework hinzufügen | Einen Framework-Ordner von [GitHub](https://github.com/Accenture/SWAO/tree/main/community-frameworks) nach `wsp/inputs/catalogs/community/<ordner>/` kopieren |
| Eine Portfolio-Bewertung ausführen | `swao export --portfolio` (Consultant/Enterprise) |
| Claude AI über MCP anbinden | [So funktioniert es: MCP](/de/how-it-works) |
| Ergebnisse mit dem Kunden teilen | `wsp/publications/latest/index.html` öffnen |

---

## Hilfe

```bash
swao --help
swao <befehl> --help
swao health-check
```

SWAO arbeitet **ausschließlich mit Dateien auf der Festplatte**: keine Telemetrie, kein gehosteter Endpunkt, kein Call-home.
Ihr Quellcode verlässt Ihren Rechner nicht.
