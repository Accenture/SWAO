---
title: SWAO Orbit (Simulation)
description: SWAO Orbit zeigt Unternehmensarchitektur, generiert aus SWAO-Assessment-Ergebnissen. Eine interaktive Simulation, um Feedback für 2027 zu sammeln.
---

<script setup>
import { ref } from 'vue'
// Browsers block autoplay with sound; the button gives the user gesture that unmutes at 50 % volume.
const player = ref(null)
const muted = ref(true)
function soundOn() {
  const w = player.value && player.value.contentWindow
  if (!w) return
  const send = (func, args = []) => w.postMessage(JSON.stringify({ event: 'command', func, args }), 'https://www.youtube-nocookie.com')
  send('unMute'); send('setVolume', [50]); send('playVideo')
  muted.value = false
}
</script>

# SWAO Orbit (Simulation)

SWAO Orbit zeigt, wie SWAO seine Assessment-Ergebnisse als navigierbare Unternehmensarchitektur
darstellen könnte: Applikations-, Daten-, Netzwerk-, Plattform- und Compliance-Architektur, vollständig
generiert aus den Daten, die SWAO bereits erhebt. Keine handgezeichneten Diagramme, kein separates
Repository, das gepflegt werden muss.

::: warning Eine Simulation, keine Funktion
Orbit ist eine Wizard-of-Oz-Simulation: handgebaut und klickbar, gespeist aus echten Assessment-Daten des
SWAO-Referenz-Workspace. Sie zeigt eine mögliche Entwicklung für 2027, um Feedback zu sammeln. Sie ist
nicht Teil der veröffentlichten SWAO-Editionen und keine Produktzusage oder Roadmap.
:::

<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:8px;margin:16px 0">
<iframe ref="player" src="https://www.youtube-nocookie.com/embed/Z9x_pA57cpU?start=13&autoplay=1&mute=1&rel=0&enablejsapi=1" title="SWAO Orbit Walkthrough" style="position:absolute;top:0;left:0;width:100%;height:100%;border:0" allow="autoplay; accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>
<button v-if="muted" @click="soundOn" style="position:absolute;left:16px;bottom:56px;padding:10px 18px;border-radius:999px;border:2px solid #c77dff;background:rgba(26,11,58,.85);color:#fff;font-weight:600;font-size:15px;cursor:pointer;box-shadow:0 0 16px rgba(161,0,255,.6)">&#128264; Ton an (50 %)</button>
</div>

*SWAO Orbit Walkthrough (Deutsch). Auch auf [YouTube](https://www.youtube.com/watch?v=Z9x_pA57cpU).*

## Simulation öffnen

[![SWAO Orbit Hauptansicht: die Multi-Cloud-Landschaft mit Public-Cloud-Plattformen, privatem Rechenzentrum, Hosting-Anbietern und dem Applikationsportfolio in fünf Migrationswellen](/home/swao-orbit-dashboard.png)](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/swao-orbit.html)
*Klicken Sie auf das Bild, um die Simulation zu öffnen: die Orbit-Multi-Cloud-Landschaft, die Einstiegsansicht der geführten Tour.*

[SWAO Orbit öffnen](https://htmlpreview.github.io/?https://github.com/Accenture/SWAO/blob/main/examples/publications/swao-orbit.html)

Starten Sie die **geführte Tour** in der Werkzeugleiste. Sie führt in 27 Schritten auf zwei Routen von der
Multi-Cloud-Landschaft bis in den Code:

- **SWAO bewertet sich selbst:** von der STACKIT-Plattform über die Landing Zone und den SWAO-Server bis
  zu den Komponenten des Single Binary und seinen Paketen.
- **Sovereign Health:** eine Demo-Gesundheitsplattform, von der AWS-Plattform über die Landing Zone, in
  der die bewertete Zieleignung AWS als souveränitätsblockiert und STACKIT sowie OTC als bereit einstuft,
  bis zur Konfigurationszeile, die Gesundheitsdaten an einen US-KI-Dienst sendet.

Lieber zuschauen? Das Walkthrough-Video gibt es auf Deutsch und Englisch auf dem
[SWAO-YouTube-Kanal](https://www.youtube.com/@SWAO-Tool).

Die Simulation ist eine einzige, in sich geschlossene HTML-Datei. Für die Offline-Nutzung
[swao-orbit.html](https://github.com/Accenture/SWAO/blob/main/examples/publications/swao-orbit.html)
herunterladen ("Download raw file") und im Browser öffnen. Links auf die zugrunde liegenden SWAO-Berichte
zeigen auf einen lokalen Referenz-Workspace und öffnen sich in der Web-Version nicht.

## Was Orbit zeigt

| Konzept | Was es tut | Nutzen |
|---|---|---|
| Drei Säulen, ein Modell | Hybrid-Multi-Cloud-Architektur (Landschaft, Plattform, Plattform-Landing-Zone, Applikations-Landing-Zone, Workload, Komponente), Datenarchitektur (D1 Datenlandschaft bis D5 physisches Modell) und Compliance-Architektur (C1 Regelwerkslandschaft bis C5 Nachweis), verbunden über Querverweise | Eine Architektur statt drei unverbundener Dokumente |
| Von der Landschaft bis zur Codezeile | Drill-down von der Multi-Cloud-Landschaft bis zur Konfigurationszeile, die ein Finding verursacht | Jede Box ist belegt |
| Findings dort, wo sie bewertet wurden | Jedes Finding erscheint nur auf der Ebene, auf der es bewertet wurde; Verdichtungen stehen im Kontextpanel | Lesbare Übersichten, auch bei Hunderten kritischer Punkte |
| Ist und Soll | Umschalten zwischen aktueller und Zielarchitektur, mit zwei Zielen und bewerteter Zieleignung | Migrations- und Souveränitätsentscheidungen auf derselben Karte |
| Belastbare Compliance | Control-Landkarte nach Ergebnis eingefärbt, Assurance Case in Goal Structuring Notation, W3C-PROV-Nachweiskette | Eine Maßnahme schließt oft mehrere Anforderungen, zum Beispiel KRITIS, DSGVO, DORA und BSI Grundschutz++ |
| Datenarchitektur auf Basis von Standards | Informationstypen (NIST SP 800-60, TOGAF, DAMA-DMBOK); Schutzbedarf nach ISO/IEC 27001, DSGVO und BSI-Standard 200-2; Cloud-Datenkategorien nach ISO/IEC 19944-1 | Datenschutz- und Datenresidenzfragen über alle Applikationen beantwortet |
| Stakeholder-Linse | Die neun Rollen der SWAO-Stakeholder-Challenge sehen dasselbe Diagramm mit ihren eigenen Findings und Fragen | Bereitet jedes Stakeholder-Gespräch vor |
| Ihre Notation | Presets für SWAO neutral, C4, ArchiMate und TOGAF auf denselben Nachweisen | Architektinnen und Architekten behalten ihre Methode |

## Souverän by Design

Orbit wird lokal aus lokalen Assessment-Ergebnissen erzeugt. Die Simulation ist eine einzige HTML-Datei
ohne externe Abhängigkeiten: Sie läuft offline und sendet keine Daten, wie jede andere SWAO-Publikation.

## Sagen Sie uns Ihre Meinung

Ihr Feedback entscheidet, wie es weitergeht. Wir möchten wissen:

1. Würde eine generierte Cloud-, Daten- und Compliance-Architektur Ihrer Organisation helfen? Für welche
   Entscheidung: Migrationsplanung, Souveränitätsprüfung, Audit, Architekturboard?
2. Welche Säule ist für Sie am wichtigsten: Multi-Cloud, Daten oder Compliance?
3. Mit welcher Notation arbeiten Sie: ArchiMate, TOGAF, C4, einer eigenen?
4. Was fehlt? Zum Beispiel eine Matrix für Entwicklung / Test / Produktion, Generierung von
   Audit-Dokumenten, Export nach draw.io oder SVG, animierte Migrationsbewegungen.

Schreiben Sie an **swao-tool@accenture.com** oder starten Sie eine Diskussion auf
[GitHub](https://github.com/Accenture/SWAO).

Die Assessments hinter Orbit gibt es schon heute in der kostenfreien Community Edition: siehe
[Schnellstart](/de/quick-start).
