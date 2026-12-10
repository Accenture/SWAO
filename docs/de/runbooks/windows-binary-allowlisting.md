# Windows: SWAO-Binary freigeben

**Gilt für:** `swao-enterprise-win-x64.exe`, verteilt über GitHub Releases oder die Kanäle des Betreibers.

Die Windows-Binary von SWAO wird mit `@yao-pkg/pkg` gepackt (Node.js-Laufzeit und gebündelte Anwendung). Manche
Sicherheitswerkzeuge melden mit pkg gepackte Binaries über Heuristiken, weil sie beim Start einen temporären Snapshot
entpacken. Das ist keine Schadsoftware, sondern eine Folge der Paketierung. Die entpackten Dateien liegen unter
`%TEMP%\pkg-<hash>\` und werden beim Beenden entfernt.

---

## Schritt 1: SHA-256-Hash prüfen

Laden Sie die Prüfsummendatei Ihrer Edition von der GitHub-Release-Seite neben der Binary herunter
(`SHA256SUMS-community`, `SHA256SUMS-consultant` oder `SHA256SUMS-enterprise`, jeweils mit signierter `.asc`;
siehe [Release verifizieren](verify-release.md)):

```
https://github.com/Accenture/SWAO/releases/download/vX.Y.Z/SHA256SUMS-enterprise
```

Lokalen Hash unter Windows berechnen (PowerShell):
```powershell
Get-FileHash swao-enterprise-win-x64.exe -Algorithm SHA256 | Select-Object Hash
```

Oder in der Eingabeaufforderung:
```cmd
certutil -hashfile swao-enterprise-win-x64.exe SHA256
```

Vergleichen Sie mit der Zeile `swao-enterprise-win-x64.exe` der Prüfsummendatei. Stimmen die Hashes überein, ist die
Binary gegenüber dem CI-Build unverändert. Stimmen sie nicht überein, führen Sie die Binary nicht aus.

---

## Schritt 2: VirusTotal-Bericht prüfen

Der Release-Prozess reicht die veröffentlichten Binaries bei VirusTotal ein. Suchen Sie eine Binary über ihren
SHA-256-Hash auf virustotal.com, um ihren Bericht zu sehen.

Zeigt der Scan Treffer, prüfen Sie, ob sie:
- **heuristisch / generisch** sind (zum Beispiel "packed binary", "temp-dir dropper"): bei mit pkg gepackten
  Binaries zu erwarten. Melden Sie jedem Hersteller einen Fehlalarm.
- einer bekannten Schadsoftware-Familie per **Signatur** zugeordnet sind: Wenden Sie sich an Accenture, bevor Sie
  weitermachen.

---

## Schritt 3: In die Allowlist des Endpunktschutzes aufnehmen

### Windows Defender (manuell)

```powershell
Add-MpPreference -ExclusionPath "C:\path\to\swao-enterprise-win-x64.exe"
```

Oder über den Prozessnamen:
```powershell
Add-MpPreference -ExclusionProcess "swao-enterprise-win-x64.exe"
```

Eine hashbasierte Freigaberegel (sie übersteht eine Umbenennung) setzen Sie als benutzerdefinierten Indikator, siehe
den nächsten Abschnitt.

### Unternehmens-GPO (Windows Defender)

1. `Group Policy Management` öffnen und die Ziel-OU wählen.
2. `Computer Configuration` > `Administrative Templates` > `Windows Defender Antivirus`
   > `Exclusions` > `Path Exclusions`.
3. Den vollständigen Pfad zu `swao-enterprise-win-x64.exe` eintragen.

Oder einen benutzerdefinierten Indikator in Defender ATP / Intune verwenden (hashbasiert):
- `Security Center` > `Settings` > `Endpoints` > `Indicators` öffnen.
- SHA-256-Hash hinzufügen. Aktion: `Allow`. Geltungsbereich: Ihre Bereitstellungsgruppe.

### CrowdStrike

Legen Sie in der CrowdStrike-Konsole eine Machine-Learning-Ausnahme (ML) oder eine IOA-Ausnahme an:
- `Configuration` > `Prevention Policy` > `Machine Learning` > `Add exclusion`.
- Vollständigen Pfad oder SHA-256 verwenden.

---

## Schritt 4: SmartScreen (Dialog beim ersten Start)

Zeigt Windows SmartScreen "Der Computer wurde durch Windows geschützt":

1. Auf **Weitere Informationen** klicken.
2. Auf **Trotzdem ausführen** klicken.

Das ist bei Binaries zu erwarten, die noch nicht in der Reputationsdatenbank von Microsoft stehen. Die Codesignierung
künftiger Releases wird diesen Dialog beseitigen.

---

## Schritt 5: Die Binary startet auf einem verwalteten Notebook nicht

**Symptom:** Auf einem zentral verwalteten Windows-Notebook gibt `swao-<Edition>-win-x64.exe --version` nichts aus und
kehrt nicht zurück; der Prozess bleibt im Task-Manager (etwa 2,5 MB Speicher) und lässt sich bis zur Abmeldung nicht
beenden ("Zugriff verweigert"). Dieselbe Binary startet auf einem Rechner ohne den Endpunkt-Agenten in etwa einer
Sekunde.

**Ursache:** Die Windows-Binaries sind noch nicht mit Authenticode signiert. Manche Produkte für Endpunktschutz und
Rechteverwaltung halten eine unsignierte ausführbare Datei beim Start an, ohne einen Dialog zu zeigen. Die Signierung
der Windows-Binaries ist für ein kommendes Release geplant.

**Vorgehen:**

1. Bitten Sie Ihr IT- oder Sicherheitsteam, die Binary über ihren SHA-256-Hash (Schritt 1) oder ihren Pfad
   freizugeben, mit der Vorlage unten.
2. Bis dahin SWAO in einem Container ausführen: Die Docker-Images brauchen keine ausführbare Windows-Datei (siehe
   [Installation, Option B: Docker](install.md#option-b-docker)).
3. Oder SWAO aus dem Quellcode bauen und mit Node.js ausführen (`node dist/index.js`), siehe `CONTRIBUTING.md`.

Melden Sie sich ab (oder starten Sie neu), um angehaltene Prozesse zu beenden.

---

## Vorlage für die Kommunikation

> **Betreff:** Freigabe der SWAO-Binary: Maßnahme vor der ersten Nutzung erforderlich
>
> Bitte nehmen Sie die beigefügte SWAO-Binary (`swao-enterprise-win-x64.exe`) vor der Bereitstellung in die
> Allowlist Ihres Endpunktschutzes auf. Die Binary ist mit Node.js pkg gepackt und löst in einigen
> Virenscannern heuristische Fehlalarme aus.
>
> **SHA-256:** `<aus der Prüfsummendatei einfügen>`
> **VirusTotal-Bericht:** `<VirusTotal-Link zum SHA-256-Hash einfügen>`
>
> Alle Treffer sind heuristisch (keine Signaturübereinstimmung). Die Schritte zur Freigabe stehen in
> `docs/runbooks/windows-binary-allowlisting.md` im SWAO-Repository.
>
> Kontakt: https://github.com/Accenture/SWAO/issues
