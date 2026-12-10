# MITRE ATT&CK: Enterprise-Mitigations (MITRE_ATTACK)

Diese Seite beschreibt das Community-Rahmenwerk `MITRE_ATTACK` in der mit SWAO ausgelieferten Fassung: was es abdeckt, wann man es einsetzt, was SWAO prüft und wie man es aktiviert.

## Überblick

| Eigenschaft | Wert |
|---|---|
| Rahmenwerk-ID (für `regimes_active`) | `MITRE_ATTACK` |
| Herausgeber | The MITRE Corporation |
| Version | ATT&CK v20.1 (Enterprise, STIX-Collection vom 05.11.2026) |
| SWAO-Katalogversion | 1.0.0 |
| Kontrollen | 42 |
| Sprache | Englisch (MITRE-Originaltext) |
| Bewertungsmodus | `binary` |
| Assessment-Typen (Metadaten) | `app`, `lz`, `aud` |
| Lizenz | MITRE-ATT&CK-Inhalte unter der ATT&CK-Lizenz; der Rahmenwerk-Ordner enthält den Copyright-Vermerk und den Lizenztext von MITRE. Nicht von MITRE unterstützt oder empfohlen. |
| Ordner | `mitre-attack` |

## Worum es geht

MITRE ATT&CK® ist eine Wissensbasis über Taktiken und Techniken von Angreifern, aufgebaut aus realen Beobachtungen. Sie ist kein Katalog von Pflichten. SWAO bewertet deshalb die ATT&CK-**Mitigations**: die Schutzmaßnahmen, die eine Technik an der erfolgreichen Ausführung hindern.

Der Katalog enthält eine Kontrolle je aktiver Mitigation der Enterprise-Matrix, M1013 bis M1060. M1055 Do Not Mitigate und M1056 Pre-compromise fehlen bewusst. Namen und Beschreibungen sind MITREs eigener Text (Englisch). Jede Kontrolle trägt als Tags die IDs der Techniken und Sub-Techniken, gegen die die Mitigation wirkt, und die IDs ihrer Taktiken. Eine Lücke nennt deshalb die Angriffstechniken, die offen bleiben; fehlt zum Beispiel die Multi-Faktor-Authentifizierung, bleiben `T1078.004` Cloud Accounts und `T1110` Brute Force offen.

## Wer es in SWAO einsetzt und wann

- Engagements, die neben einem regulatorischen Rahmenwerk eine bedrohungsorientierte Sicht brauchen: "Welchen Angriffen hält dieser Workload stand, welche lässt er offen?"
- Finanzunternehmen, die bedrohungsorientierte Penetrationstests vorbereiten (DORA TLPT, TIBER-EU); deren Szenarien sind meist in ATT&CK-IDs beschrieben.
- Sicherheitsarchitekten, die Befunde mit einem SOC oder Red Team in ATT&CK-Begriffen besprechen.

## Was SWAO prüft

Die Kontrollen werden in [Pass 11 (Compliance-Bewertung)](/de/passes/11-comp) bewertet, wie bei jedem Community-Rahmenwerk: Das LLM bewertet jede Kontrolle aus den Signalen des Laufs mit `SATISFIED`, `PARTIAL`, `GAP`, `UNKNOWN` oder `N_A`. Ohne konfigurierten LLM-Anbieter erscheint jede Kontrolle als `UNKNOWN`.

### Welche Nachweise die Kontrollen erwarten

| Nachweis | Mitigations |
|---|---|
| Signale aus Code und Konfiguration (SBOM, TF, CRYPTO, EGR, DATA, DYN, INV, MAL) | zum Beispiel M1016 Vulnerability Scanning, M1051 Update Software, M1049 Antivirus/Antimalware |
| Signale der Landing Zone (LZ, LZR) und IAM | zum Beispiel M1032 Multi-factor Authentication, M1030 Network Segmentation, M1053 Data Backup |
| Dokumente (Governance-Kontrollen; Code-Signale allein erfüllen sie nie) | M1013 Application Developer Guidance, M1017 User Training, M1019 Threat Intelligence Program, M1060 Out-of-Band Communications Channel |
| Nur ein Dokument (heute beobachtet kein Pass diese Maßnahme) | M1020, M1033, M1036, M1038, M1042 |

In einer Anwendungsbewertung beschreiben die LZ-Signale die Katalog-Eignung, nicht den Live-Zustand eines Tenants.

### Windows- und Host-Mitigations

Neun Mitigations sind standardmäßig nicht anwendbar, weil eine Cloud-Workload-Bewertung selten Windows-Hosts oder Endgeräte umfasst. Setzen Sie den `framework_context` auf oberster Ebene der `.swao.yml` der Anwendung, um sie einzubeziehen:

```yaml
framework_context:
  host_platform: windows   # M1015, M1024, M1025, M1052
  host_managed: "true"     # M1034, M1040, M1043, M1044, M1046 (der Kunde betreibt Hosts oder Endgeräte)
```

### Filtern mit Tags

Jede Kontrolle trägt ATT&CK-IDs als Tags: Techniken wie `T1078` und `T1078.004` und Taktiken wie `TA0001` Initial Access. Damit lässt sich eine Workspace-Kopie für eine Taktik bauen oder nachschlagen, welche Mitigations eine Technik aus einem Bedrohungsbericht betreffen.

## Aufbau der Controls

| Säule | Kontrollen |
|---|---|
| Identity and Access | 8 |
| Network Protection | 5 |
| Data Protection | 5 |
| Software and Configuration | 13 |
| Application and Endpoint Protection | 6 |
| Logging and Audit | 1 |
| Governance and Awareness | 4 |
| **Summe** | **42** |

Die Kontroll-IDs folgen der ATT&CK-ID: Aus `M1032` wird `MITRE_ATTACK_M1032`; die Original-ID steht in `official_control_id`.

## Cross-Mapping

32 der 42 Kontrollen verweisen auf ISO/IEC 27001:2022 Anhang A (`ISO_27001`), den Kontrollsatz, den die meisten anderen SWAO-Rahmenwerke zitieren. Die Zuordnung ist eine geprüfte SWAO-Analyse, kein offizielles Mapping. Zusätzlich liefert das Rahmenwerk eine `service-controls.yaml` für die Landing-Zone-Ansichten, abgeleitet aus den Cloud-Mappings des Center for Threat-Informed Defense (AWS, Google Cloud, Azure) und bis zu einer fachlichen Prüfung als `confidence: derived` markiert.

## Rahmenwerk beziehen oder anpassen

- Quelle: [github.com/Accenture/SWAO/tree/main/community-frameworks/mitre-attack](https://github.com/Accenture/SWAO/tree/main/community-frameworks/mitre-attack)
- Ursprungsdaten: [github.com/mitre-attack/attack-stix-data](https://github.com/mitre-attack/attack-stix-data)

Für ein einzelnes Engagement kopieren Sie den Ordner in den Workspace nach `wsp/inputs/catalogs/community/mitre-attack/` und bearbeiten die Kopie. Lassen Sie die `id` in `regime_meta` unverändert und prüfen Sie die Kopie mit dem [Health Check](/de/health-check).

## Aktivieren

1. Kopieren Sie den Ordner `mitre-attack` in den Workspace nach `wsp/inputs/catalogs/community/`.
2. Tragen Sie die Rahmenwerk-ID in die `.swao.yml` der Anwendung ein:

   ```yaml
   assessment:
     regimes_active: [MITRE_ATTACK]
   ```

3. Starten Sie die [Anwendungsbewertung](/de/assessment/application) mit konfiguriertem LLM.

## Grenzen und Hinweise

- **Mitigations, keine Abdeckung.** Eine erfüllte Mitigation bedeutet nicht, dass ihre Techniken abgedeckt sind. ATT&CK zählt nicht jedes Angreiferverhalten auf, und eine breite Mitigation wie M1047 Audit umfasst mehr als 100 Techniken.
- **Live-Zustand noch nicht angebunden.** Die Live-Prüfungen der Landing Zone (privilegierte MFA, Admin-Zugänge, öffentliche Erreichbarkeit, Audit-Trail, Backup, Verschlüsselung) entscheiden diese Kontrollen noch nicht direkt; das ist geplant.
- **Veröffentlichungsrhythmus.** MITRE veröffentlicht ATT&CK im April und Oktober; SWAO bindet eine Version fest und aktualisiert bewusst.
- **Kein Audit.** Die Ergebnisse stammen von einem LLM, das Signale und Dokumente auswertet. Sie unterstützen die fachliche Prüfung und ersetzen weder einen Penetrationstest noch ein Audit.

MITRE ATT&CK® und ATT&CK® sind eingetragene Marken der MITRE Corporation. © 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation.

## Verwandte Seiten

- [Übersicht der Rahmenwerke](/de/frameworks/)
- [ISO/IEC 27001:2022](/de/frameworks/iso-27001)
- [Pass 11: Compliance-Bewertung](/de/passes/11-comp)
