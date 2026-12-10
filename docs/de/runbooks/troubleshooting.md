# Fehlerbehebung

Referenz für die häufigsten SWAO-Fehler. Jeder Eintrag enthält die Fehlermeldung oder das Symptom, die wahrscheinliche Ursache und die Behebungsschritte.

---

## MODULE_NOT_FOUND pdfkit

**Symptom:** SWAO beendet sich mit `Error: Cannot find module 'pdfkit'` oder einem ähnlichen Fehler zu nativen Modulen.

**Ursache:** Die im Binary gebündelte native Abhängigkeit (pdfkit oder ein plattformspezifischer Begleiter) wurde beim Start nicht korrekt extrahiert. Dies kann passieren, wenn die Binary unvollständig heruntergeladen wurde, an einen schreibgeschützten Ort verschoben wurde oder der Extraktionscache (`~/.swao/cache/`) beschädigt ist.

**Behebung:**

```bash
# Clear the extraction cache and let SWAO re-extract on next run
rm -rf ~/.swao/cache/

# Then re-run the command that failed
swao --version
```

Bleibt der Fehler bestehen, eine frische Kopie der Binary von der Releases-Seite herunterladen und deren SHA-256-Prüfsumme vor der Installation verifizieren.

---

## EACCES permission denied

**Symptom:** `Error: EACCES: permission denied` beim Ausführen von `swao` unter Linux oder macOS.

**Ursache:** Das Ausführungsrechte-Bit der Binary ist nicht gesetzt.

**Behebung:**

```bash
chmod +x /usr/local/bin/swao

# Or wherever the binary lives
which swao
chmod +x "$(which swao)"
```

---

## API-Key nicht gesetzt

**Symptom:** `Error: ANTHROPIC_API_KEY is not set` oder `LLM connectivity: red` in `swao health-check`.

**Ursache:** Die Anthropic-API-Key-Umgebungsvariable fehlt in der aktuellen Shell-Sitzung.

**Behebung:**

```bash
# Set for the current session
export ANTHROPIC_API_KEY="sk-ant-..."

# Set permanently in your shell profile
echo 'export ANTHROPIC_API_KEY="sk-ant-..."' >> ~/.zshrc
source ~/.zshrc

# Verify
swao health-check
```

Für CI-Umgebungen den Schlüssel als Repository-Secret speichern und per Workflow einbinden (siehe [CI/CD-Pipeline-Integration](./cicd-pipeline.md)).

---

## WSP-Schema-Diskrepanz

**Symptom:** `swao health-check` meldet `Schema version: red`; das Assessment schlägt mit einem Schema-Validierungsfehler fehl.

**Ursache:** Die `.swao.yml` des Workspaces deklariert eine ältere Schema-Version als die installierte Binary erwartet, oder umgekehrt.

**Behebung:**

```bash
# Preview the migration
swao migrate-config --dry-run

# Apply
swao migrate-config

# Verify
swao health-check
```

Bei einem bewussten Rollback auf eine ältere Binary sicherstellen, dass die Binary-Version mit der in `.swao.yml` deklarierten Schema-Version übereinstimmt.

---

## Playwright nicht gefunden

**Symptom:** `Playwright: yellow` in `swao health-check`; der `dynamic`-Pass wird übersprungen.

**Ursache:** Playwright und/oder Chromium sind nicht installiert. Der gelbe Status bedeutet, dass der Dynamic Pass automatisch deaktiviert wird. Andere Passes laufen normal.

**Behebung:**

```bash
npx playwright install chromium

# On Linux, also install system dependencies
npx playwright install-deps chromium
```

Nach der Installation `swao health-check` erneut ausführen, um zu bestätigen, dass der Prüfpunkt grün wird.

---

## MCP-Verbindung verweigert

**Symptom:** Claude Code (oder ein anderer MCP-Client) meldet `Connection refused` beim Versuch, SWAO-Tools zu nutzen.

**Ursache:** Der SWAO-MCP-Server läuft nicht.

**Behebung:**

```bash
# Start the MCP server
swao mcp --http

# Verify it is listening
curl http://localhost:3737/health
```

Optionen für einen persistenten Server-Betrieb findet sich unter [MCP-Server-Integration](./mcp-integration.md).

---

## Lizenz abgelaufen

**Symptom:** `swao health-check` meldet `Licence: red`; Consultant-/Enterprise-Funktionen sind nicht verfügbar.

**Ursache:** Der Aktivierungsschlüssel hat sein Ablaufdatum überschritten.

**Behebung:**

```bash
swao license request
# Send the token to the SWAO team to receive a renewal key
swao license activate <new-key>
swao license status
```

Community-Edition-Funktionen bleiben ohne Lizenzschlüssel verfügbar.

---

## Binary wird als Virus gemeldet

**Symptom:** Windows Defender oder ein Drittanbieter-AV-Produkt stellt `swao-enterprise-win-x64.exe` unter Quarantäne oder löscht die Datei.

**Ursache:** Heuristischer Fehlalarm. Gepackte Node.js-Binaries werden von reputationsbasierten AV-Engines manchmal markiert.

**Behebung:** Die vollständige Freigabeprozedur findet sich unter [Windows: SWAO-Binary freigeben](./windows-binary-allowlisting.md). Den SHA-256-Hash der heruntergeladenen Binary vor der Freigabe gegen die veröffentlichte `sha256sums.txt` verifizieren, um eine echte Bedrohung auszuschließen.

---

## Windows: Assessment mit neuer Binary deutlich langsamer

**Symptom:** Pass 01 Inventory (und andere dateiintensive Schritte wie die Portfolio-Zusammenfassung) dauert mit einer neu installierten oder neu gebauten `swao-*.exe` mehrere Minuten, während dasselbe Assessment desselben Ordners nach einer Weile oder aus dem Quellcode nur Sekunden dauert. Die Fortschrittszeilen im App-Log zeigen einen langsamen Language Census; auch der erste Start einer neuen Kopie der Binary dauert deutlich länger als spätere Starts.

**Ursache:** Der Endpoint-Schutz prüft eine neue, noch unbekannte ausführbare Datei genauer, einschließlich der Dateien, die sie liest. Die Verlangsamung hängt von der Binary und vom Ordner ab, nicht vom Assessment-Code: In einer Messung auf einem Entwicklerrechner brauchte dieselbe Binary auf demselben Ordner mit 940 Dateien in den ersten beiden Läufen 65 s und 39 s für Pass 01 und ab etwa 15 Minuten später 1 bis 4,5 s; Node.js brauchte auf demselben Ordner durchgehend 2 bis 3,4 s.

**Behebung:**

- Die signierten Release-Binaries verwenden; ihre Reputation ist etabliert, unsignierte Entwickler-Builds starten ohne.
- Den Administrator des Arbeitsplatzes bitten, den Workspace-Ordner (und den Ordner der Binary) vom Echtzeit-Scan auszunehmen, sofern die Sicherheitsrichtlinie der Organisation das erlaubt.
- Nach einigen Läufen der Binary erneut messen; die Pass-01-`duration_ms` aus `assessment.pass.complete` im App-Log festhalten.

---

## swao health-check: LLM-Timeout

**Symptom:** `LLM connectivity: red` oder `yellow` mit Timeout-Fehler; Assessment-Passes hängen sich auf.

**Ursache:** Der LLM-Provider-Endpunkt ist nicht erreichbar oder zu langsam. Häufige Ursachen sind eine Proxy-Fehlkonfiguration, eine Firewall-Regel, die ausgehendes HTTPS blockiert, oder eine eingeschränkte Verfügbarkeit der Anthropic-/OpenAI-API.

**Behebung:**

```bash
# Test direct connectivity
curl -v https://api.anthropic.com/v1/models \
  -H "x-api-key: ${ANTHROPIC_API_KEY}" \
  -H "anthropic-version: 2023-06-01"

# Temporarily bypass using --skip-llm
swao assess --app my-app --skip-llm
```

Wenn die Umgebung den Datenverkehr über einen HTTP-Proxy leitet, `HTTPS_PROXY` vor dem Ausführen von SWAO setzen:

```bash
export HTTPS_PROXY="http://proxy.example.com:8080"
swao health-check
```

---

## publish: Browser nicht gefunden

**Symptom:** `swao publish` bricht mit einem Fehler ab, dass kein Browser gefunden wurde.

**Ursache:** `swao publish` verwendet den Standard-Systembrowser (oder Playwrights Chromium), um die Berichtsgalerie zu öffnen. Ist keiner konfiguriert, schlägt der Befehl fehl.

**Behebung:**

```bash
# Option A: export the gallery to HTML instead of opening a browser
swao publish --export ./dist/gallery

# Option B: set the BROWSER environment variable
export BROWSER=/usr/bin/chromium-browser
swao publish

# Option C: install Playwright Chromium
npx playwright install chromium
```

---

## pbit-Vorlage lädt nicht

**Symptom:** Power BI Desktop verweigert das Öffnen der `.pbit`-Vorlage oder zeigt einen "beschädigte Datei"-Fehler.

**Ursache:** Die `.pbit`-Vorlagendatei wurde programmatisch verändert (z. B. per Zip-Rewrite-Skript). Das OPC-Paketformat von Power BI übersteht keine generischen Zip-Roundtrips.

**Behebung:** Die `.pbit`-Datei nativ aus Power BI Desktop re-exportieren:

1. Die `.pbix`-Quelldatei in Power BI Desktop öffnen.
2. **Datei > Exportieren > Power BI-Vorlage** auswählen.
3. Die neue `.pbit`-Datei speichern.

Keine `jszip`- oder ähnlichen Bibliotheken zum Patchen von `.pbit`-Dateien verwenden. Die Begründung findet sich im Audit-Gate `pbit-template-native`.

---

## Speichermangel

**Symptom:** Der SWAO-Prozess wird während eines großen Assessment-Laufs aufgrund von Speichermangel beendet.

**Ursache:** Der LLM-Pass verarbeitet App-Quelldateien oder Kontexteingaben im Arbeitsspeicher. Sehr große Repositories oder hohe `--max-apps`-Werte können den verfügbaren RAM erschöpfen.

**Behebung:**

```bash
# Reduce the number of apps assessed in a single run
swao assess --app my-app --max-apps 5

# Run apps sequentially instead of in parallel
swao assess --app app-one
swao assess --app app-two

# Limit Node.js heap size
NODE_OPTIONS="--max-old-space-size=4096" swao assess --app my-app
```

Tritt das Problem bei einer bestimmten App weiterhin auf, große Kontextimportdateien (`imports/*.csv`) vor dem Assessment-Lauf auf ihre Größe prüfen und bei Bedarf reduzieren.

---

## Windows: leerer Bildschirm beim ersten Start oder TUI startet nicht

**Symptom:** Ein Doppelklick auf `swao-enterprise-win-x64.exe` im Explorer öffnet ein Fenster, das einige Sekunden
leer bleibt und sich dann schließt, oder die TUI erscheint, aber die Navigationstasten funktionieren nicht.

**Ursache:** SWAO ist ein Kommandozeilenprogramm. Ohne Befehl gestartet, gibt es seine Hilfe aus und beendet sich;
ein per Doppelklick geöffnetes Fenster schließt sich deshalb, sobald die Hilfe geschrieben ist. Die interaktive TUI ist
der Befehl `menu`, und sie braucht ein Terminal mit Unterstützung für VT100-Escape-Sequenzen (Ink/React); Windows
Terminal und PowerShell bieten das.

**Behebung:** Öffnen Sie Windows Terminal oder PowerShell, wechseln Sie in den Ordner der Binary und starten Sie die
TUI mit `menu`:

```powershell
# Interaktive TUI
cd C:\Tools\swao
.\swao-enterprise-win-x64.exe menu

# Skriptgesteuerte, nicht interaktive Nutzung (CI, MCP-Konfiguration): der Befehl mit seinen Optionen
.\swao-enterprise-win-x64.exe mcp --help
.\swao-enterprise-win-x64.exe assess --app my-app --skip-llm
```

Wenn Sie `swao` statt des Dateinamens tippen möchten, legen Sie in Ihrem PowerShell-Profil (`notepad $PROFILE`) einen
Alias an:

```powershell
Set-Alias swao C:\Tools\swao\swao-enterprise-win-x64.exe
```

Danach öffnet `swao menu` die TUI und `swao <Befehl>` führt einen Befehl aus. Verwenden Sie den Dateinamen Ihrer
Edition (`swao-community-win-x64.exe`, `swao-consultant-win-x64.exe` oder `swao-enterprise-win-x64.exe`). Benennen Sie
die Binary nicht um. Funktionieren die Navigationstasten im alten Konsolenhost (`cmd.exe`) weiterhin nicht, verwenden
Sie Windows Terminal.

**Hinweis zur Startverzögerung:** Der erste Start nach dem Download (oder nach einem Windows-Update) kann 5 bis 20
Sekunden lang ein leeres Terminal zeigen. Das ist normal: Die pkg-Laufzeit entpackt den V8-Snapshot. Spätere Starts
sind schneller.

---

## Support-Bundle

Wenn Sie ein Problem mit den Hinweisen oben nicht lösen können, erzeugen Sie ein Support-Bundle und senden Sie es an
das SWAO-Team. Das Bundle sammelt mit einem Befehl alle Diagnosedaten, die das Team zum Nachstellen und Untersuchen
des Problems braucht.

### Was das Bundle enthält

| Inhalt | Beschreibung |
|---|---|
| `manifest.json` | Bundle-Version, Schwärzungsstufe, Attestierung und Zahl der Schwärzungen (nie die Werte) |
| `execution-trace.ndjson` | Geschwärzte Ereignisspur der letzten Läufe |
| `environment.json` | Version der Binary, Edition, Plattform, Node.js-Version und Betriebssystem |
| `workspace-config.json`, `workspace-structure.json` | Workspace-Konfiguration mit geschwärzten geheimnisähnlichen Werten und die Form der Workspace-Ordner |
| `run-manifests.json`, `pass-inventory.json` | Run-Manifeste und Passes der letzten Läufe |
| `health-check.json` | Ergebnis der Health-Check-Prüfungen |
| `licence-state.json` | Lizenzstufe und Ablaufdatum (der Schlüsselwert ist maskiert) |
| `frameworks-used.json`, `lz-catalogue-meta.json`, `connector-meta.json` | Verwendete Frameworks, Landing-Zone-Kataloge und LLM-Connectoren (nur Metadaten) |
| `llm-legs-summary.json`, `challenge-agents.json`, `agent-runs-index.json` | Legs der LLM-Bewertung und Challenge-Agenten (Zusammenfassungen) |
| `chat-transcripts.ndjson`, `chat-session-stats.json` | Chat-Beiträge nur mit ihrer Länge, ohne Prompt- oder Antworttext |
| `error-context.json` | Nur wenn ein Lauf Fehler aufgezeichnet hat |

Das Bundle enthält **keine** API-Schlüssel, keine Inhalte des Credential Vault, keine Details der Bewertungsbefunde,
keinen Quellcode der Anwendung und keine Daten aus `portfolio/apps/`.

Seit Bundle v2.4 (#3437) werden interne Hostnamen, URLs, absolute Pfade und Dateinamen in Log-Meldungen und
Werkzeugausgaben durch Platzhalter je Bundle ersetzt, Chat-Beiträge tragen nur ihre Länge (keinen Prompt- oder
Antworttext), und Schlüsselsuffixe entfallen. `manifest.json` hält die Attestierung und die Zahl der Schwärzungen fest
(nie die Werte).

Seit Bundle v2.5 (#3517) enthält das Bundle keine IDs oder Namen von Kundenanwendungen und keine Kundendateinamen.
App-IDs und App-Namen werden in jeder Datei und jedem Dateinamen des Bundles durch Pseudonyme je Bundle ersetzt (zum
Beispiel `<app-1a2b3c>`); die Namen von Eingabedokumenten, Intake-Arbeitsmappen und Quelldateien werden zu
`<file-...>`-Platzhaltern, die nur die Endung behalten; `workspace-structure.json` behält Form, Größen und Endungen der
Kundenordner, nicht ihre Namen. Blatt- und Spaltennamen einer Service-Intake-Arbeitsmappe entfallen:
`workspace-config.json` behält nur `sheet_count` und `column_counts`, und Blatt- oder Spaltennamen in anderen Dateien
werden zu `<sheet-...>` / `<column-...>`-Platzhaltern. Jeder Wert durchläuft eine abschließende Prüfung auf
E-Mail-Adressen, IP-Adressen und Zugangsdaten, und jeder geheime Wert, den SWAO in den Workspace-Eingaben, Läufen oder
im Chat-Verlauf findet, wird maskiert; wäre ein solcher Wert noch vorhanden, schreibt SWAO das Bundle nicht. Die
Zuordnung der Pseudonyme zu den echten Namen wird im Workspace unter
`wsp/support-diag/local/<timestamp>.pseudonyms.json` abgelegt, nie im Bundle: Bewahren Sie sie auf, senden Sie sie
nicht mit. Mit ihr beantworten Sie Rückfragen des SWAO-Teams zu einer pseudonymisierten App. `manifest.json` nennt
`bundle_version: 2.5` und `redaction_level`.

Bundles aus Versionen vor SWAO 1.5 (Bundle v2.3 und älter) enthalten den vollständigen Text von Chat-Antworten, der
Kundendaten wiederholen kann. Löschen Sie solche Bundles und erzeugen Sie ein neues mit der aktuellen Version.

### Bundle erzeugen

```bash
swao support-bundle
```

Das erzeugt ein Archiv mit Zeitstempel im Workspace-Ordner `wsp/support-diag/`, zum Beispiel:

```
wsp/support-diag/2026-09-22T14-30-00-123Z.tar.gz
```

Ein anderes Ausgabeverzeichnis geben Sie so an:

```bash
swao support-bundle --out /tmp/support
```

### Bundle senden

Senden Sie das Archiv per E-Mail an [swao-tool@accenture.com](mailto:swao-tool@accenture.com?subject=SWAO%20Support%20Bundle) mit einer kurzen Beschreibung:

- Der fehlgeschlagene Befehl und die genaue Fehlermeldung
- Die Plattform (Windows / macOS / Linux) und ob Sie die Binary oder den Quellcode-Modus verwenden
- Ob das Problem reproduzierbar ist oder nur gelegentlich auftritt

Das SWAO-Team antwortet in der Regel innerhalb von zwei Arbeitstagen.
