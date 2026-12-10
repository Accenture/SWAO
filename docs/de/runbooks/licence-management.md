# Lizenzverwaltung

SWAO wird in drei Stufen ausgeliefert (Community, Consultant und Enterprise), die jeweils zusätzliche Funktionen freischalten. Dieses Runbook beschreibt die Lizenzanforderung, Aktivierung, den Offline-Betrieb, die Statusabfrage sowie den Umfang der einzelnen Stufen.

---

## Stufenvergleich

| Funktion | Community | Consultant | Enterprise |
|---|---|---|---|
| Anwendungs-, Landing-Zone-, LLM- und Service-Portfolio-Bewertung (alle Passes, alle LLM-Adapter) | Ja | Ja | Ja |
| Service-Recherche inkl. LLM-Recherche (`swao service research`) | Ja | Ja | Ja |
| Community- und eigene Compliance-Frameworks (YAML) | Ja | Ja | Ja |
| Text-, YAML- und JSON-Berichte (`swao report`) | Ja | Ja | Ja |
| Sternschema-BI-Export: CSV, NDJSON, XLSX (`swao export`) | Ja | Ja | Ja |
| Auditprotokoll (`swao log`) | Ja | Ja | Ja |
| Landing-Zone-Live-Verbindungen (`swao lz connect`, `probe`, `list`, `remove`) | Ja | Ja | Ja |
| HTML-Veröffentlichung (`swao publish --app`, `swao report --format html`) | Nein | Ja | Ja |
| PDF-Bericht (`swao report --format pdf`) | Nein | Ja | Ja |
| Power-BI-Dashboard-Vorlagen (.pbit, von `swao export` und `swao init --powerbi` abgelegt) | Nein | Ja | Ja |
| LZ-Katalog-Aktualisierung (`swao lz catalogue update`, auch `--source live`) | Nein | Ja | Ja |
| Landing-Zone-Live-Bewertung und -Publikation (`swao lz scan`, `swao lz diff`, `swao assess --type landing-zone-live`, `swao publish --lz-live`) | Nein | Ja | Ja |
| E-Mail-Support-SLA | Nein | Ja | Ja |
| Portfolio-Bewertung, -Bericht und -BI-Export (`--portfolio`) | Nein | Nein | Ja |
| Service-Portfolio-Export (`swao service export`) | Nein | Nein | Ja |
| Landing-Zone-Live-Portfolio (`swao assess --portfolio --type landing-zone-live`, `swao publish --portfolio --block-profile lz-live-portfolio`) | Nein | Nein | Ja |
| Adversarielle Challenge-Review (`swao challenge`) | Nein | Nein | Ja |
| HTML-Editor (interaktiver Evidenz-Editor, `swao publish --edit`) | Nein | Nein | Ja |
| MCP-Server (`swao mcp`) | Nein | Nein | Ja |
| SWAO Chat (`swao chat`) | Nein | Nein | Ja |
| Terraform-Modul-Stubs (`swao generate-tf`) und meshcloud-UniPipe-Integration (`swao unipipe`) | Nein | Nein | Roadmap |

Ein Befehl, der eine höhere Stufe erfordert, gibt einen `[LICENSE]`-Block mit der erforderlichen Lizenz aus und endet mit Exit-Code 2 (eine ungültige Lizenzdatei endet mit 3). `swao export` schreibt in der Community-Edition das Sternschema und gibt anstelle der Power-BI-Vorlagen einen `[LICENSE]`-Hinweis aus.

Die Community-Edition läuft ohne Lizenzschlüssel. Alle Funktionen sind lokal verfügbar, ohne Registrierung.

---

## 1. Aktuellen Lizenzstatus prüfen

```bash
swao license status
```

Beispielausgabe:

```
Licence tier:    Community
Key:             (none)
Expires:         n/a
Features:        core, llm, report/pdf
```

Der Befehl `swao health-check` gibt den Lizenzstatus ebenfalls als einen seiner Prüfpunkte aus.

---

## 2. Upgrade von Community auf Consultant

### Schritt 1: Lizenztoken anfordern

```bash
swao license request
```

Dieser Befehl gibt einen Token auf stdout aus, der den Rechner-Fingerabdruck verschlüsselt. Den vollständigen Token kopieren.

### Schritt 2: Token an das SWAO-Team senden

Den Token an die auf der SWAO-Releases-Seite oder in der Beschaffungsvereinbarung angegebene Adresse senden. Das Team stellt einen an den Token gebundenen Aktivierungsschlüssel aus.

### Schritt 3: Schlüssel aktivieren

```bash
swao license activate <activation-key>
```

Bei Erfolg zeigt `swao license status` die neue Stufe und das Ablaufdatum an.

---

## 3. Offline-Aktivierung

Für Rechner ohne ausgehenden Internet-Zugang steht ein Export-/Import-Workflow bereit:

```bash
# On the internet-connected machine: generate the request file
swao license request --export /tmp/swao-licence-request.json

# Transfer the JSON file to the machine that can reach the SWAO licensing service
# then on that machine:
swao license import --key <activation-key> --output /tmp/swao-licence-token.json

# Transfer the token file back to the air-gapped machine and apply it
swao license import /tmp/swao-licence-token.json
```

Das Lizenztoken ist ein signiertes JSON-Payload. Es enthält keine personenbezogenen Daten außer dem Rechner-Fingerabdruck, der beim `request`-Aufruf eingebettet wird.

---

## 4. Erneuerung

Lizenzen haben ein Ablaufdatum. Wenn eine Lizenz innerhalb von 30 Tagen abläuft, gibt `swao health-check` eine gelbe Warnung beim Lizenz-Prüfpunkt aus. Nach dem Ablauf wird der Prüfpunkt rot, und Consultant-/Enterprise-Funktionen werden bis zur Erneuerung gesperrt.

```bash
# Check days remaining
swao license status

# Renew: follow the same request -> activate flow as initial activation
swao license request
# email the token, receive new key
swao license activate <new-key>
```

Die Community-Edition läuft unbegrenzt und erfordert keine Erneuerung.

---

## 5. Speicherort der Lizenzdatei

Die aktivierte Lizenz wird lokal als `licence.json` in einem Ordner des Benutzers gespeichert:

- **Windows:** `%LOCALAPPDATA%\swao\licence.json`
- **macOS:** `~/Library/Application Support/swao/licence.json`
- **Linux:** `${XDG_CONFIG_HOME:-~/.config}/swao/licence.json`
- **Mit gesetztem `SWAO_CONFIG_DIR`** (jedes SWAO-Container-Image setzt es auf `/swao-home`):
  `licence.json` in diesem Verzeichnis, neben dem Lizenzstatus `.swao-state.json`.

Gibt es nur eine Lizenzdatei einer älteren Version im Home-Verzeichnis (`~/.swao-license.json`),
kopiert SWAO sie beim nächsten Start an den neuen Ort.

Diese Datei nicht manuell bearbeiten. Bei Beschädigung löschen Sie sie (und eine alte
`~/.swao-license.json`, die sonst erneut kopiert würde) und aktivieren neu.

In einem Container legen Sie den Lizenzstatus auf ein dauerhaftes Volume (`SWAO_CONFIG_DIR`, von
jedem SWAO-Image auf `/swao-home` gesetzt); sonst ist jeder Containerstart ein Erststart mit neuem
Fingerprint. Siehe [Lizenz in einem Container aktivieren](/de/runbooks/docker-deployment#lizenz-in-einem-container-aktivieren).

```bash
# Linux
rm "${XDG_CONFIG_HOME:-$HOME/.config}/swao/licence.json"
swao license activate <key>

# macOS
rm "$HOME/Library/Application Support/swao/licence.json"
swao license activate <key>

# Windows (PowerShell)
Remove-Item "$env:LOCALAPPDATA\swao\licence.json"
swao license activate <key>
```

---

## 6. Enterprise-Lizenzen

Enterprise-Lizenzen werden organisationsweit über einen Lizenzserver bereitgestellt. Für den Enterprise-Onboarding-Leitfaden das SWAO-Team kontaktieren. Die oben beschriebenen `swao license`-Unterbefehle gelten gleichermaßen; der Unterschied besteht darin, dass der Aktivierungsschlüssel pro Organisation statt pro Nutzer ausgestellt wird.

---

## 7. Lizenz anfordern

Um eine Consultant- oder Enterprise-Lizenz anzufordern, senden Sie dem SWAO-Team eine E-Mail mit dem
Fingerabdruck-Token Ihres Rechners.

### Schritt 1: Rechner-Fingerabdruck erzeugen

```bash
swao machine-id
```

Der Befehl gibt ein kurzes Token aus, das die Identität Ihres Rechners ohne personenbezogene Daten kodiert.
Kopieren Sie das vollständige Token.

### Schritt 2: Anfrage senden

Senden Sie eine E-Mail an [swao-tool@accenture.com](mailto:swao-tool@accenture.com?subject=SWAO%20Consultant%20Licence%20Request) mit:

- dem Fingerabdruck-Token aus Schritt 1,
- dem geplanten Einsatz: Consultant-Engagement oder Enterprise-Bereitstellung,
- dem Namen Ihrer Organisation (bei Enterprise-Lizenzen).

**Vorausgefüllte E-Mail-Links:**

- [Consultant-Lizenz anfordern](mailto:swao-tool@accenture.com?subject=SWAO%20Consultant%20Licence%20Request)
- [Enterprise-Lizenz anfordern](mailto:swao-tool@accenture.com?subject=SWAO%20Enterprise%20Licence%20Request)

Das SWAO-Team antwortet innerhalb von zwei Arbeitstagen mit einem Aktivierungsschlüssel.

### Schritt 3: Aktivieren

```bash
swao license activate <activation-key>
```

Ergebnis prüfen:

```bash
swao license status
```

---

## 8. Häufige Fragen

**Was zählt als Rechner?**

Eine Lizenz ist an den Fingerabdruck gebunden, den `swao machine-id` erzeugt. Er wird aus stabilen
Hardwaremerkmalen abgeleitet. Eine virtuelle Maschine, ein Container-Host oder ein CI-Runner zählt jeweils als
eigener Rechner. In einem Container legen Sie den Lizenzzustand auf ein dauerhaftes Volume (`SWAO_CONFIG_DIR`, in
jedem SWAO-Image auf `/swao-home` gesetzt), sonst ist jeder Containerstart ein erster Start mit neuem Fingerabdruck;
siehe [Docker-Bereitstellung](/de/runbooks/docker-deployment#lizenz-und-tresor-dauerhaft-speichern).

**Kann ich eine Lizenz auf mehreren Rechnern nutzen?**

Consultant-Lizenzen gelten für einen Rechner. Enterprise-Lizenzen decken eine organisationsweite Bereitstellung ab;
die Zahl der enthaltenen Plätze besprechen Sie mit dem Team.

**Gibt es eine Testphase?**

Die Community Edition ist kostenlos und uneingeschränkt. Sie umfasst die vollständige Bewertungs-Engine, die
LLM-Anbindung, Textberichte und den BI-Export im Sternschema. Funktionen von Consultant und Enterprise
(HTML-Publikation, PDF-Berichte, Power-BI-Vorlagen, Portfolio-Bewertung, SWAO Chat) stehen auf Anfrage zur
Evaluierung bereit: Schreiben Sie "trial" in den Betreff Ihrer Lizenzanfrage.

**Was passiert, wenn eine Lizenz abläuft?**

`swao health-check` gibt eine Warnung aus, wenn die Lizenz in weniger als 30 Tagen abläuft, und einen blockierenden
Hinweis, wenn sie abgelaufen ist. Die Community-Funktionen bleiben verfügbar. Funktionen von Consultant und
Enterprise sind bis zur Erneuerung gesperrt. Zur Erneuerung folgen Sie demselben Ablauf aus Anfrage und Aktivierung
wie bei der ersten Aktivierung.
