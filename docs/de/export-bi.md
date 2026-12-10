# 6. BI exportieren

Wählen Sie Option 6 im Hauptmenü (oder führen `swao export` aus), um ein strukturiertes Datenexportpaket für Power BI, Tableau, Excel oder ein anderes BI-Tool zu erstellen.

## Exportformate

| Format | Inhalt | Anwendungsfall |
|---|---|---|
| CSV (Sternschema) | 26 Fakten-, Dimensions- und Verknüpfungstabellen | Power BI Desktop, Tableau, Excel |
| NDJSON | Zeilengetrennte JSON-Spiegelung der CSV-Tabellen | Datenpipelines, dbt, eigene Werkzeuge |
| XLSX | Einzelne Arbeitsmappe als Rollup | Schnelle Überprüfung, Stakeholder-Weitergabe |

Der Sternschema-Export ist in jeder Edition verfügbar, auch in Community <Badge type="info" text="Community"/>.

## Vorgefertigte Power-BI-Vorlagen

In Consultant und Enterprise sind zwei `.pbit`-Vorlagen in Ihrem Workspace unter `wsp/templates/powerbi/` enthalten <Badge type="tip" text="Consultant"/>. In Community schreibt `swao export` das Sternschema und einen Lizenzhinweis anstelle der Vorlagen.

| Vorlage | Edition | Seiten |
|---|---|---|
| `swao-report.pbit` | Consultant und Enterprise | Übersicht, Compliance, Signale, Risiken, Prüfer, Laufstatistiken, Code Health Trend |
| `swao-portfolio.pbit` | Consultant und Enterprise (Portfolio-Daten erfordern Enterprise) | Portfolio-Übersicht, Heatmap, Compliance, Risiko & 7R, Wellensequenzierung, Code Health Trend |

Öffnen Sie die `.pbit`-Datei in Power BI Desktop, setzen Sie `SWAOExportPath` auf Ihren `star/`-Ordner und klicken Sie **Laden**.

Beide Vorlagen laden jede Tabelle, die der Export schreibt, auch die Tabellen der Landing-Zone-Bewertung (`fact_lz_assessment`, `dim_landing_zone`, `link_lz_gap`) und den Code-Health-Verlauf (`fact_code_health_run`). Sie lesen die Zahlen der CSV-Dateien mit der Kultur en-US, daher lädt ein Power BI Desktop mit deutschen Regionaleinstellungen einen Wert von 0.85 als 0,85 und nicht als 85.

![Power-BI-Seite Auditor mit Begründungsabdeckung, Bewertungen je Block und der Falsch-Positiv-Prüfung je Signal](../samples/07-powerbi-auditor.png)
*Die Seite Auditor von `swao-report.pbit` für die Demo-Anwendung Sovereign Health: Jedes Signal trägt seine Begründung und den Bewerter.*

![Power-BI-Seite Risks mit Risikoregister, Risikowerten und Risikokategorien](../samples/06-powerbi-risks.png)
*Die Seite Risks von `swao-report.pbit`: Risikoregister mit Eintrittswahrscheinlichkeit, Auswirkung und Maßnahme, nach Wert sortiert.*

## Code Health je Lauf

Das Sternschema enthält `fact_code_health_run.csv` (Bundle-Schema 1.6.0): eine Zeile je Lauf der App mit einem Code-Health-Ergebnis, der älteste zuerst, bis zum exportierten Lauf. Sie enthält den Gesamtwert, die vier Kennzahlen (Komplexität, Wartbarkeit, Duplikation, Konfigurationshygiene), Dateien, NLOC, fest codierte URLs und IPs, den Duplikationsanteil und einen `settings_hash`. Läufe mit unterschiedlichem `settings_hash` haben eine andere Dateimenge gemessen (Testcode-Regeln, `source.exclude`); ein Kennzahlsprung zwischen ihnen ist daher keine Codeänderung. Die Tabelle speist denselben Verlauf wie die Publikation ([Pass 26](/de/passes/26-quality)). Der Portfolio-Export enthält sie ebenfalls.

```
app_id,run_id,run_folder,run_date,overall,complexity,maintainability,
duplication,configuration_hygiene,files,nloc,hardcoded_urls,hardcoded_ips,
duplication_pct,settings_hash
```

Beide `.pbit`-Vorlagen laden diese Tabelle, verknüpft mit `dim_app` über `app_id`. Ihre Seite **Code Health Trend** zeigt den Gesamtwert und die vier Kennzahlen über `run_date`, mit einem Datenschnitt je App und dem `settings_hash` im Tooltip, sodass ein Sprung durch eine geänderte Einstellung nicht als Codeänderung gelesen wird.

## Portfolio-Export (Anwendungs- und Service-Apps)

`swao service export` <Badge type="warning" text="Enterprise"/> schreibt das Portfolio-Sternschema (`wsp/star-schema/portfolio-*.json`, 9 Tabellen) und die Portfolio-Arbeitsmappe (`wsp/reports/swao-portfolio-YYYYMMDD.xlsx`, 14 Blätter) aus `wsp/portfolio-summary.json`. Seit der kombinierten Portfolio-Sicht ([Portfolio-Betrieb](/de/portfolio)) enthalten beide Anwendungs- und Service-Apps:

- `dim_service_app.assessment_type` ist `application` oder `service`; verbinden Sie die anderen Portfolio-Tabellen über `app_id`, um nach Typ zu filtern.
- Die Blätter Portfolio Overview, Migration Waves, Migration Candidates und Cost vs Risk enden mit der Spalte `Assessment Type`; Source Data enthält `computed.assessment_type` (und `computed.seven_r_label`, sobald eine Anwendungs-App vorhanden ist).

Ein reiner Service-Workspace erzeugt dieselben Tabellen und Blätter wie bisher, abgesehen von der neuen Spalte. Die `.pbit`-Vorlagen oben lesen den Anwendungsexport (`swao export`); ein Power-BI-Modell über die Portfolio-Tabellen filtert über `dim_service_app.assessment_type`.

## CLI

```bash
swao export --app meine-app --formats csv,ndjson,xlsx
swao export --app meine-app --output D:/bi/meine-app   # Paket in einen Ordner Ihrer Wahl
```

Standardmäßig landet das Paket in `apps/<id>/wsp/exports/<Zeitstempel>/`. Mit `--output <Ordner>` landet es in `<Ordner>` (wird bei Bedarf angelegt, darunter `star/`, `ndjson/` und `xlsx/`). In beiden Fällen aktualisiert SWAO `wsp/exports/latest/star/`, den Ordner, den die Power-BI-Vorlagen lesen; eine Vorlage lädt also immer den neuesten Export. CSV-Zellen enthalten keine Zeilenumbrüche (ein Umbruch im Text wird zu einem Leerzeichen); NDJSON und XLSX behalten sie.

Siehe auch: [HTML veröffentlichen](/de/publish-html)
