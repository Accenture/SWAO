# 5. HTML veröffentlichen

Wählen Sie Option 5 im Hauptmenü (oder führen `swao publish` aus), um eine **eigenständige HTML-Datei** aus Ihren Bewertungsergebnissen zu erstellen. Die Datei funktioniert offline, in luftgespalteten Umgebungen und als E-Mail-Anhang: kein Server erforderlich.

## Was die Veröffentlichung enthält

| Ansicht | Zielgruppe | Inhalt |
|---|---|---|
| Führungsübersicht | Programmsponsor / CISO | 7R-Urteil, Abdeckungspunktzahl, wichtigste Risiken |
| Technische Erkenntnisse | Architekt / Entwickler | Alle Signale mit Begründung und Evidenzlinks |
| Compliance-Ansicht | DSB / Compliance-Beauftragter | Rahmenwerkspezifische Kontrolltabelle |
| Prüferansicht | Externer / interner Prüfer | Prüfprotokoll mit Zeitstempeln und Bewerteridentität |
| Evidenzgalerie | Prüfer | Screenshots und Artefakte aus der dynamischen Analyse |
| Laufprotokoll | Consultant | Dauer, LLM-Kosten, Durchlauf-Aufschlüsselung |

Die Veröffentlichung enthält einen Volltextsuchindex, der zur Generierungszeit erstellt wird: kein externer Suchdienst.

Worauf die Zahlen beruhen:

- **Landing-Zone-Überschrift.** Das LZR-Abzeichen auf dem Deckblatt nennt die Landing Zone, zu der sein Urteil gehört (zum Beispiel `LZR stackit/eu01: Needs Verification`): das Ziel der Migrationssynthese, sonst das am besten passende Ziel; bei gleichem Urteil gewinnen die wenigsten Bereitschaftsblocker, und danach noch gleiche Ziele werden alle genannt (#4568). Sein Tooltip listet das Urteil jedes bewerteten Ziels, sodass eine schlechte Passung bei einem Anbieter eine gute Passung bei einem anderen nicht mehr verdeckt.
- **Abdeckung und Migrationsblocker.** Die Abdeckungspunktzahl zählt nur bewertete Evidenz, und die Zahl der Migrationsblocker wird aus den Befunden der Passes Inventar, Egress und Kryptografie abgeleitet, ohne wählbare Anbieter ([Pass 09](/de/passes/09-synth)). Erwähnungen, Treffer nur im Testcode und informative Auflistungen sind kein Nachweis einer Nutzung.
- **Compliance-Banner.** Bleiben Controls ohne Urteil, sagt das Banner warum: Der Anbieter war nicht erreichbar (`llm_unavailable`), oder er hat geantwortet, aber Controls ausgelassen (`llm_incomplete_answer`, neuer Lauf mit `--no-cache`). Siehe [Pass 11](/de/passes/11-comp).
- **Code-Health-Verlauf.** Der Abschnitt Code Health zeigt die letzten Läufe der App und ob jeder dieselbe Dateimenge gemessen hat ([Pass 26](/de/passes/26-quality)).
- **Wählbare Anbieter.** Ein US-Dienst neben einer souveränen Alternative derselben Kategorie im Produktivcode bleibt als Befund sichtbar, höchstens mittel, mit der Alternative und der Bewertung, die er ohne sie hätte ([Workspace-Setup](/de/workspace-setup#waehlbare-anbieter)).

![Publish-Bildschirm in der Terminaloberfläche mit den Optionen Single HTML page und HTML Editor](../samples/14-tui-publish-html.png)
*Der Publish-Bildschirm in der Terminaloberfläche (Menüpunkt 5): eine eigenständige HTML-Seite oder der HTML-Editor (Enterprise). Aufgenommen mit einer früheren SWAO-Version.*

## Beispiel-Veröffentlichungen

Drei HTML-Veröffentlichungen für die Demo-Anwendung Sovereign Health, dargestellt aus dem öffentlichen Repository:

| Typ | Beschreibung | Link |
|---|---|---|
| Anwendungsbewertung | Vollständiger DSGVO- und BSI-C5-Compliance-Bericht für eine fiktive Patientenverwaltungsanwendung. Signalbefunde, Risikoregister und 7R-Migrationsstrategie, alle aus statischer und LLM-Analyse belegt. | [Live-Bericht öffnen](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-08-23T17-29-27-sovereign-health.html) |
| Landing-Zone-Bewertung | Fit/Gap-Analyse, die EU-souveräne Cloud-Anbieter und Hyperscaler für die Anwendung Sovereign Health vergleicht. Zeigt, welche Anbieter die Anforderungen an Datenresidenz und Compliance erfüllen. | [Live-Bericht öffnen](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-08-24T11-36-12-sovereign-health-lz.html) |
| LLM-Bewertung | Souveränitäts-Benchmark über mehrere LLMs. Bewertet Sprachmodelle anhand von Datenresidenz, DSGVO und BSI C5, mit Urteilen pro Modell und belegter Begründung. | [Live-Bericht öffnen](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-08-24-08-32-09-llm-assessment.html) |

::: tip Vorschau: SWAO Orbit (Simulation)
Was wäre, wenn die Veröffentlichung die Architektur zeichnet? **SWAO Orbit** zeigt Cloud-, Daten- und
Compliance-Architektur, generiert aus denselben Assessment-Ergebnissen, von der Multi-Cloud-Landschaft bis
zur Codezeile, als eine in sich geschlossene HTML-Datei mit geführter Tour. Es ist eine Simulation, um
Feedback für 2027 zu sammeln, und nicht Teil einer veröffentlichten Edition.
[SWAO Orbit öffnen](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/swao-orbit.html) | [Über Orbit und Feedback](/de/orbit)
:::

## CLI

```bash
swao publish --app meine-app
# Ausgabe: wsp/publications/latest/index.html

# Landing Zone Live View einer registrierten Landing Zone (TUI: Publish HTML, Modus 4)
swao publish --lz-live <lz-id>
```

## Engagement Hub

Der **Engagement Hub** des Workspace ist eine Portfolio-Ansicht über alle
bewerteten Anwendungen hinweg, veröffentlicht nach
`wsp/publications/engagement-hub.html`. Er bietet einem Einsatz einen zentralen
Einstiegspunkt mit:

- **Portfolio-Kennzahlen** je Bewertungstyp: Anwendungen, bewertet,
  Portfolio-Risiko, End-of-Life, Blocker und kritische Findings.
- **Kacheln je Anwendung** mit der 7R-Migrationsstrategie und ihrer Herkunft
  (bewertet, aus TIME abgeleitet oder durch Analyst), dem TIME-Quadranten, Risiko
  und Gesundheit, Abdeckung und End-of-Life-Status, jeweils verlinkt auf die
  Publikationen der Anwendung.
- **Diagramme** (nur CSS): TIME, 7R, End-of-Life, Risikoverteilung, Findings nach
  Schweregrad und Compliance je Framework.
- **Landing-Zone-Eignung** je Ziel sowie geschätzte monatliche Cloud-Kosten für
  Services.
- Eine **sortierbare, filterbare Tabelle**: Filtern zuerst nach Bewertungstyp,
  dann TIME, 7R, End-of-Life und Welle, plus eine Freitextsuche.

Der Hub wird nach jeder Veröffentlichung automatisch neu erstellt. Auf Abruf
neu erstellen mit `swao publish --portfolio` oder über den Eintrag
"Portfolio Engagement Hub (Enterprise)" im Publish-HTML-Bildschirm.

```bash
swao publish --portfolio
# Ausgabe: wsp/publications/engagement-hub.html
```

## Edition

<Badge type="tip" text="Consultant"/> <Badge type="warning" text="Enterprise"/>

Verfügbar in **Consultant** und **Enterprise** Editionen. Der HTML-Editor (`swao publish --edit`) und der Engagement Hub (`swao publish --portfolio`) sind nur in Enterprise enthalten.

Der HTML-Editor läuft nur auf `127.0.0.1` und nimmt nur Anfragen an, deren `Host` und `Origin` diese lokale Adresse und diesen Port nennen (sonst 403); jeder Schreibzugriff muss als `application/json` gesendet werden (sonst 415). Eine im selben Browser geöffnete Webseite kann deshalb weder den Editor-Kontext lesen noch über ihn `.swao.yml`, Vorlagen oder Pipeline-Dateien schreiben.

Siehe auch: [Bericht erstellen](/de/generate-report) | [BI exportieren](/de/export-bi)
