# BSI C3A: Criteria enabling Cloud Computing Autonomy (BSI_C3A)

Diese Seite beschreibt das Community-Rahmenwerk `BSI_C3A` in der mit SWAO ausgelieferten Fassung: was es abdeckt, wann man es einsetzt, was SWAO prüft und wie man es aktiviert.

## Überblick

| Eigenschaft | Wert |
|---|---|
| Rahmenwerk-ID (für `regimes_active`) | `BSI_C3A` |
| Herausgeber | Bundesamt für Sicherheit in der Informationstechnik (BSI) |
| Version | C3A v1.0 (27.04.2026) |
| Status | Veröffentlichter Handlungsrahmen; von sich aus nicht verbindlich |
| SWAO-Katalogversion | 1.0.0 |
| Kontrollen | 59 (43 Kriterien, 16 Zusatzkriterien) |
| Sprache | Englisch (BSI-Originaltext; eine deutsche Fassung hat das BSI angekündigt, aber noch nicht veröffentlicht) |
| Bewertungsmodus | `binary` |
| Assessment-Typen (Metadaten) | `app`, `lz`, `aud`, `service` |
| Lizenz | C3A-Inhalte des BSI unter CC BY-ND 4.0; die Kriterientexte sind wörtlich und unverändert übernommen, der Rahmenwerk-Ordner enthält den Lizenzhinweis. SWAO-Ergänzungen sind als solche gekennzeichnet. Nicht vom BSI unterstützt oder empfohlen. |
| Ordner | `bsi-c3a` |

## Worum es geht

C3A (Criteria enabling Cloud Computing Autonomy) ist der Kriterienkatalog des BSI, mit dem sich bewerten lässt, ob ein Angebot von Cloud-Diensten im jeweiligen Risikokontext selbstbestimmt genutzt werden kann. Er ergänzt den C5: Der C5 behandelt die Sicherheit eines Cloud-Dienstes, die C3A seine Selbstbestimmtheit, und die C3A setzen voraus, dass der Anbieter die C5-Kriterien erfüllt.

Die C3A übernehmen die Kategorien des EU Cloud Sovereignty Framework und decken sechs davon ab: SOV-1 Strategic, SOV-2 Legal & Jurisdictional, SOV-3 Data, SOV-4 Operational, SOV-5 Supply Chain und SOV-6 Technology Sovereignty. SOV-7 Security & Compliance überlassen sie dem C5, SOV-8 Environmental Sustainability liegt außerhalb der Zuständigkeit des BSI.

Der Katalog ist ein Baukasten. Er enthält Kriterien und Zusatzkriterien, die die Anforderungen anheben, und mehrere Kriterien gibt es in einer EU- und einer Deutschland-Variante, etwa für Daten in der EU oder in Deutschland. Der Cloud-Kunde wählt aus, was für seinen Anwendungsfall gilt. Ein Anbieter weist die Erfüllung durch ein Audit nach; einen Leitfaden für C3A-Audits, vergleichbar mit der C5-Testierung, hat das BSI angekündigt.

## Wer es in SWAO einsetzt und wann

- Engagements, die einen Cloud-Anbieter unter einer deutschen oder europäischen Souveränitätsanforderung auswählen oder prüfen: "Welche C3A-Kriterien erfüllt der gewählte Dienst, und welche Nachweise brauchen wir noch vom Anbieter?"
- Workloads der öffentlichen Verwaltung und der KRITIS, die bereits `BSI_C5` nutzen und die Souveränitätssicht daneben brauchen.
- Teams, die einen eigenen Cloud-Dienst bauen und ein C3A-Audit vorbereiten wollen (Assessment-Typ `service`).

## Was SWAO prüft

Die Kontrollen werden in [Pass 11 (Compliance-Bewertung)](/de/passes/11-comp) bewertet, wie bei jedem Community-Rahmenwerk: Das LLM bewertet jede Kontrolle aus den Signalen des Laufs mit `SATISFIED`, `PARTIAL`, `GAP`, `UNKNOWN` oder `N_A`. Ohne konfigurierten LLM-Anbieter erscheint jede Kontrolle als `UNKNOWN`. Das [Landing-Zone-Live-Assessment](/de/assessment/landing-zone-live) bewertet das Rahmenwerk mit denselben Regeln aus den Live-Signalen.

Die C3A richten sich an den Cloud-Anbieter. SWAO bewertet Ihren Workload und Ihre Landing Zone. Die meisten Kriterien entscheiden deshalb Dokumente, die Ihnen der Anbieter gibt, einige wenige das, was SWAO beobachten kann. Entsprechend sind die Kontrollen zugeordnet: Eine Anwendungsbewertung bewertet 5 davon, ein Landing-Zone-Assessment 12, ein Service-Portfolio-Assessment 16 und ein Audit alle 59; die übrigen erscheinen für diesen Assessment-Typ als nicht bewertet (außerhalb des Geltungsbereichs).

### Welche Nachweise die Kontrollen erwarten

| Nachweis | Kriterien |
|---|---|
| Signale der Landing Zone: Live-Zustand und Katalogfakten (LZ, TF, CRYPTO) | Datenlokalisierung (SOV-3-01-C1, -C3, -C4), externes Schlüsselmanagement (SOV-3-02-C), Protokollierung für den Kunden (SOV-3-04-C) sowie Rechtsordnung, Sitz und Kontrolle des Regionsbetreibers (SOV-1-01-C1, SOV-1-02-C1, SOV-1-03-C1) |
| Signale aus Code und Konfiguration (IAM, CRYPTO, SBOM, EGR) | externer Identitätsanbieter (SOV-3-03-C), clientseitige Verschlüsselung (SOV-3-05-C); Softwarekomponenten (SOV-5-01-C) und externe Dienstabhängigkeiten (SOV-5-03-C), wenn die bewertete Anwendung selbst der Cloud-Dienst ist |
| Dokumente (Governance-Kontrollen; Signale allein erfüllen sie nie) | die übrigen 44 Anforderungen, zum Beispiel Betriebspersonal (SOV-4-01), Standort des SOC (SOV-4-04), Trennen und Wiederverbinden (SOV-4-09, SOV-4-10), Lieferketten-Inventare (SOV-5-02, SOV-5-04), Sicherung des Quellcodes (SOV-6-01) |
| Für den Kunden nicht sichtbar | SOV-4-05-AC2, SOV-4-08-AC, SOV-4-09-AC: Unterlagen, die der Anbieter auf Anfrage der Behörde gibt |

Legen Sie Dokumente des Anbieters (C3A-Auditbericht, Vertragsanlagen, Erklärungen des Anbieters) unter `apps/<app-id>/wsp/inputs/` oder für eine Landing Zone unter `landing-zones/<lz-id>/ingestion/` ab, damit sie als Nachweis gelesen werden. Ohne sie erscheinen die Governance-Kontrollen als `UNKNOWN`.

### Nutzung eines Merkmals ist nicht dasselbe wie sein Angebot

Fünfzehn Anforderungen in SOV-3 verlangen, dass der Anbieter eine Option anbietet, etwa "MUST provide a service option" oder "MUST allow the integration of external encryption key management". Sieht SWAO, dass Ihre Landing Zone die Option nutzt, zum Beispiel Schlüssel außerhalb des Anbieters, stützt das `SATISFIED`. Nutzt Ihre Landing Zone sie nicht, zeigt das nicht, dass der Anbieter sie nicht hat. Lesen Sie ein `GAP` bei diesen Kontrollen in diesem Sinn und prüfen Sie die Dienstbeschreibung des Anbieters.

Die Prüfungen zu Lokalisierung und Schlüsselhoheit im Live-Assessment brauchen Ihre Auswahl in einer Client-Landing-Zone-Policy-Baseline: die zulässigen Länder und Betreiber-Rechtsordnungen (`region_residency`) und die Mindest-Schlüsselhoheit (`encryption_at_rest`, zum Beispiel `hyok`). Ohne Baseline liefern diese Prüfungen keinen Nachweis für die C3A.

### C5 als Voraussetzung

Die C3A setzen voraus, dass der Anbieter den C5 erfüllt; wählen Sie deshalb `BSI_C5` zusammen mit `BSI_C3A` aus. Das Rahmenwerk deklariert keine eigene Souveränitätsanforderung für das [Landing-Zone-Assessment](/de/assessment/landing-zone): Rechtsordnung und Lokalisierung wählen Sie in den C3A selbst und legen sie in einer Client-Policy-Baseline fest.

### EU- und Deutschland-Varianten, Zusatzkriterien

Standardmäßig wendet SWAO die EU-Varianten und die Kriterien an (33 Kontrollen). Setzen Sie den `framework_context` auf oberster Ebene der `.swao.yml` der Anwendung, um den Rest einzubeziehen:

```yaml
framework_context:
  c3a_localisation: de     # die 10 Deutschland-Varianten, zum Beispiel SOV-3-01-C4 Kundendaten in Deutschland
  c3a_additional: "true"   # die 16 Zusatzkriterien, zum Beispiel SOV-3-02-AC externe Schlüssel für SaaS
```

Nicht anwendbare Kontrollen erscheinen als `N_A`. Für das Landing-Zone-Live-Assessment setzen Sie dieselben Schlüssel in der `.swao.yml` im Workspace-Stammverzeichnis, die dieses Assessment liest.

## Aufbau der Controls

| Gruppe | Kontrollen |
|---|---|
| SOV-1 Strategic Sovereignty | 7 |
| SOV-2 Legal & Jurisdictional Sovereignty | 5 |
| SOV-3 Data Sovereignty | 15 |
| SOV-4 Operational Sovereignty | 19 |
| SOV-5 Supply Chain Sovereignty | 9 |
| SOV-6 Technology Sovereignty | 4 |
| **Summe** | **59** |

Die Kontroll-IDs behalten die BSI-ID: Aus `SOV-3-02-C` wird `BSI_C3A_SOV-3-02-C`; die Original-ID steht in `official_control_id`. Gruppe (pillar), Themenüberschrift (title) und Anforderungstext (description) sind der unveränderte englische Text des BSI. Die ergänzenden Informationen (Supplementary information) eines Themas folgen dem Text jeder Anforderung dieses Themas unter ihrer BSI-Bezeichnung, zum Beispiel `SOV-1-02-SI Supplementary information`. `SOV-4-01-C3` behält seine BSI-ID, obwohl das BSI es als Zusatzkriterium bezeichnet; SWAO behandelt es als Zusatzkriterium. Tags kennzeichnen die Varianten (`loc_eu`, `loc_de`), die Zusatzkriterien (`additional`) und die Angebotskriterien (`offering`).

Standard-Schweregrade: high 33, medium 26 (Deutschland-Varianten und Zusatzkriterien). Ebenen: 47 Kontrollen sind `governance` (nur aus Dokumenten entschieden), 12 `runtime` (ein Signalpräfix neben einer Dokumenteingabe).

## Cross-Mapping

12 der 59 Kontrollen tragen 15 `maps_to`-Verweise auf Kontrollen mit demselben Gegenstand: `EC_CSF` (8), `SECNUMCLOUD` (2), `EUCS` (2), `BSI_C5` (2) und `DORA` (1). Die Zuordnung ist eine geprüfte SWAO-Analyse, kein offizielles Mapping; schwächere thematische Bezüge werden nicht ausgeliefert. Zusätzlich liefert das Rahmenwerk eine `service-controls.yaml` für die Landing-Zone-Ansichten mit den drei Kontrollen, die eine Zustandsprüfung entscheiden kann (externes Schlüsselmanagement, externer Identitätsanbieter, Protokollierung), bis zu einer fachlichen Prüfung als `confidence: derived` markiert.

## Rahmenwerk beziehen oder anpassen

- Quelle: [github.com/Accenture/SWAO/tree/main/community-frameworks/bsi-c3a](https://github.com/Accenture/SWAO/tree/main/community-frameworks/bsi-c3a)
- Veröffentlichung: [BSI: C3A - Criteria enabling Cloud Computing Autonomy](https://www.bsi.bund.de/DE/Themen/Unternehmen-und-Organisationen/Informationen-und-Empfehlungen/Empfehlungen-nach-Angriffszielen/Cloud-Computing/C3A/C3A_node.html)

Für ein einzelnes Engagement kopieren Sie den Ordner in den Workspace nach `wsp/inputs/catalogs/community/bsi-c3a/` und bearbeiten die Kopie. Lassen Sie die `id` in `regime_meta` unverändert und prüfen Sie die Kopie mit dem [Health Check](/de/health-check). Die Lizenz erlaubt nicht, eine veränderte Fassung des BSI-Textes weiterzugeben: Ändern Sie SWAO-Felder wie Schweregrad, Geltungsbereich oder Nachweise, nicht den Kriterientext, wenn Sie die Kopie weitergeben.

## Aktivieren

1. Kopieren Sie den Ordner `bsi-c3a` in den Workspace nach `wsp/inputs/catalogs/community/`.
2. Tragen Sie die Rahmenwerk-ID in die `.swao.yml` der Anwendung ein, am besten zusammen mit `BSI_C5`:

   ```yaml
   assessment:
     regimes_active: [BSI_C3A, BSI_C5]
   ```

3. Starten Sie die [Anwendungsbewertung](/de/assessment/application) oder das [Landing-Zone-Live-Assessment](/de/assessment/landing-zone-live) mit konfiguriertem LLM.

## Grenzen und Hinweise

- **Ein Anbieterkatalog.** Die C3A richten sich an den Cloud-Anbieter. SWAO zeigt, was Ihr Workload und Ihre Landing Zone nutzen und welche Nachweise des Anbieters noch fehlen; etwa drei Viertel der Kriterien entscheiden Dokumente.
- **Keine Testierung.** Die Erfüllung der C3A weist ein Audit des Anbieters nach. Die Ergebnisse von SWAO stammen von einem LLM, das Signale und Dokumente auswertet; sie unterstützen die fachliche Prüfung und sind kein Prüfurteil.
- **Englischer Text.** Die Kriterientexte sind der unveränderte englische Text des BSI. Das BSI hat eine deutsche Fassung für das zweite Quartal 2026 angekündigt; sie war beim Erstellen dieses Katalogs nicht veröffentlicht.
- **C5-Version.** Die C3A bauen auf dem C5:2026 auf; das SWAO-Rahmenwerk `BSI_C5` entspricht dem C5:2020, die beiden `maps_to`-Verweise auf `BSI_C5` zeigen also auf C5:2020-Kontrollen.
- **Der BSI-Text wie veröffentlicht.** Die Lizenz erlaubt keine Korrekturen; vier redaktionelle Unstimmigkeiten der v1.0 bleiben deshalb unverändert, zum Beispiel verweist `SOV-4-04-C1` für das Trennen auf SOV-4-10 (Disconnect ist SOV-4-09). Die README des Rahmenwerks führt sie auf.
- Diese Seite und die Ergebnisse von SWAO sind keine Rechtsberatung.

C3A - Criteria enabling Cloud Computing Autonomy, v1.0 (27.04.2026), © Bundesamt für Sicherheit in der Informationstechnik (BSI) 2026, lizenziert unter [CC BY-ND 4.0](https://creativecommons.org/licenses/by-nd/4.0/deed.de). SWAO-IDs, Schweregrade, Nachweisbindungen, Geltungsbereiche und Cross-Mappings sind SWAO-Ergänzungen und nicht Teil des BSI-Werks.

## Verwandte Seiten

- [Übersicht der Rahmenwerke](/de/frameworks/)
- [BSI C5:2020](/de/frameworks/bsi-c5)
- [Cloud-Souveränitätsrahmen der Europäischen Kommission](/de/frameworks/ec-csf)
- [Pass 11: Compliance-Bewertung](/de/passes/11-comp)
- [Landing-Zone-Live-Assessment](/de/assessment/landing-zone-live)
