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
- **Sprünge zur Evidenz.** Ein Klick auf eine Evidenz-Pille oder einen Querverweis, eine eingegebene Adresse `#evidence-...` und ein geteilter Link auf eine Zeile der Galerie markieren die Zielzeile in der Evidence Gallery, auch auf einer späteren Tabellenseite, und öffnen ihr Detail. Das Detail listet die Referenzen einzeln und hebt die hervor, die eine Dateizeile oder einen Treffervermerk nennen; ein Quelltextauszug ist nicht eingebettet. **Ansicht vergrößern** zeigt das Detail als breites Feld über der Seite; Esc schließt es.
- **Signaltabelle.** Die Evidenz-Pillen eines Signals erscheinen in der aufgeklappten Zeile, sodass die Spalte Derivation die Breite erhält. Die Spalte Evidence bleibt im CSV-Export und im Spaltenmenü. Die Spalte Tags erscheint nur, wenn ein Signal der Tabelle ein Tag trägt.
- **Code-Health-Verlauf.** Der Abschnitt Code Health zeigt die letzten Läufe der App und ob jeder dieselbe Dateimenge gemessen hat ([Pass 26](/de/passes/26-quality)).
- **Wählbare Anbieter.** Ein US-Dienst neben einer souveränen Alternative derselben Kategorie im Produktivcode bleibt als Befund sichtbar, höchstens mittel, mit der Alternative und der Bewertung, die er ohne sie hätte ([Workspace-Setup](/de/workspace-setup#waehlbare-anbieter)).

![Publish-Bildschirm in der Terminaloberfläche mit den Optionen Single HTML page und HTML Editor](../samples/14-tui-publish-html.png)
*Der Publish-Bildschirm in der Terminaloberfläche (Menüpunkt 5): eine eigenständige HTML-Seite oder der HTML-Editor (Enterprise). Aufgenommen mit einer früheren SWAO-Version.*

## Beispiel-Veröffentlichungen

Mit SWAO 1.7.0 erzeugte HTML-Veröffentlichungen, dargestellt aus dem öffentlichen Repository. Mehr dazu in der [Beispielgalerie](/de/samples/#html-publications).

| Typ | Beschreibung | Link |
|---|---|---|
| Anwendungsbewertung | Vollständige Bewertung von Sovereign Health, einer fiktiven Patientenverwaltung, gegen DSGVO, DORA, KRITIS-DE und BSI Grundschutz++: Signalbefunde, Compliance-Matrix, Risikoregister, Landing-Zone-Eignung, Code Health und 7R-Migrationsstrategie. Etwa 18 MB. | [Live-Bericht öffnen](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-05-11-sovereign-health.html) |
| Landing-Zone-Catalog-Bewertung | Fit/Gap-Bericht des Service-Footprints von Sovereign Health gegen die Kataloge von vier Regionen (AWS, Azure, T Cloud Public, STACKIT), mit einem Urteil je Region. | [Live-Bericht öffnen](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-27-53-sovereign-health-lz.html) |
| Landing-Zone-Live-Bewertung | Schreibgeschützt gelesene Sicht auf eine AWS-Test-Landing-Zone: Regionen, Dienste, Bestand, Guardrails, Kontingente, pseudonymisierte Mandantenhierarchie und Befunde. T Cloud Public, STACKIT und die Multi-Cloud-Portfoliosicht stehen in der [Beispielgalerie](/de/samples/#html-publications). | [Live-Bericht öffnen](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T09-00-38-aws-test-lz-live.html) |
| LLM-Bewertung | Drei Modelle im Vergleich auf der Bewertung von Sovereign Health, geordnet nach Qualität, Zuverlässigkeit, Performance, Kosten und Sicherheit. | [Live-Bericht öffnen](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/2026-11-27T08-32-05-llm-assessment.html) |
| Service-Portfolio-Bewertung | Beispiel folgt: Es wird aus einem neutralen Demo-Intake erzeugt. | - |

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
