# Docker-Deployment

SWAO lässt sich in einem Docker-Container betreiben, um reproduzierbare Assessments, Air-Gap-Umgebungen oder gemeinsam genutzte Team-Infrastruktur zu unterstützen. Dieses Runbook beschreibt den einfachen `docker run`-Aufruf, ein Docker Compose-Setup mit Named Volumes sowie den Offline-Betrieb mit `--skip-llm`.

---

## Voraussetzungen

- Docker Engine 24.x oder neuer (oder Docker Desktop 4.x)
- Docker Compose v2 (für das Compose-Beispiel)
- Ein Workspace-Verzeichnis auf dem Host-Rechner

---

## 1. Einfacher docker run

```bash
docker run --rm \
  -e ANTHROPIC_API_KEY="${ANTHROPIC_API_KEY}" \
  -v "$(pwd)/workspace:/workspace" \
  -v "$(pwd)/output:/output" \
  ghcr.io/accenture/swao:latest \
  assess --app sovereign-health --workspace /workspace --output /output
```

Wichtige Flags:

| Flag | Zweck |
|---|---|
| `--rm` | Container nach Beendigung entfernen |
| `-e ANTHROPIC_API_KEY` | LLM-API-Key aus der Host-Umgebung übergeben |
| `-v workspace:/workspace` | SWAO-Workspace in den Container einbinden |
| `-v output:/output` | Assessment-Ausgabe in ein Host-Verzeichnis schreiben |

---

## 2. Umgebungsvariablen

| Variable | Erforderlich | Beschreibung |
|---|---|---|
| `ANTHROPIC_API_KEY` | Ja (außer bei `--skip-llm`) | Anthropic-API-Key für Claude |
| `SWAO_LLM_PROVIDER` | Nein | Standard-LLM-Provider überschreiben (`anthropic`, `ollama`, `openai`) |
| `SWAO_LOG_LEVEL` | Nein | Log-Ausführlichkeit: `debug`, `info`, `warn`, `error` |
| `SWAO_WORKSPACE` | Nein | Standard-Workspace-Pfad innerhalb des Containers |
| `SWAO_CONFIG_DIR` | Vom Image gesetzt | Ein Verzeichnis für den Lizenzstatus, die Lizenzdatei und den Credential-Tresor. Jedes SWAO-Image setzt es auf `/swao-home` und deklariert dieses Volume |
| `SWAO_VAULT_ID` | Empfohlen bei dauerhaftem Tresor | Eine beliebige stabile, nicht geheime ID (zum Beispiel der Deployment-Name). Sie ersetzt Benutzer- und Hostnamen im Tresorschlüssel, sodass der Tresor lesbar bleibt, wenn sich der Hostname des Containers ändert. Ein ohne sie geschriebener Tresor ist mit ihr nicht lesbar, und umgekehrt |
| `SWAO_CREDENTIAL_<NAME>` | Nein | Ein Credential aus der Umgebung, zum Beispiel `SWAO_CREDENTIAL_ANTHROPIC_API_KEY`; wird auch genutzt, wenn der Tresor nicht lesbar ist |
| `SWAO_MCP_TOKEN` | Ja bei veröffentlichtem MCP-Port | Bearer-Token des MCP-HTTP-Servers, siehe Abschnitt 4 |

### Lizenz und Tresor dauerhaft speichern

Ohne Volume auf `/swao-home` ist jeder Containerstart ein Erststart: Die Lizenz sieht einen neuen Maschinen-Fingerprint, und der Credential-Tresor ist leer. Binden Sie dort ein dauerhaftes Volume ein und setzen Sie eine feste `SWAO_VAULT_ID`:

```bash
docker run --rm \
  -e SWAO_VAULT_ID=swao-team \
  -v swao_home:/swao-home \
  -v "$(pwd)/workspace:/workspace" \
  ghcr.io/accenture/swao:latest \
  assess --app sovereign-health --workspace /workspace
```

Lässt sich der Tresor nicht entschlüsseln (andere Maschine, anderer Benutzer oder andere `SWAO_VAULT_ID`, oder eine beschädigte Datei), liest SWAO Credentials weiterhin aus `SWAO_CREDENTIAL_*`-Variablen und verweigert nur das Schreiben in den Tresor; die Meldung nennt die Ursachen. Für einen neuen Tresor verschieben Sie die alte Datei und hinterlegen die Credentials erneut.

Außerhalb eines Containers sind `SWAO_CONFIG_DIR` und `SWAO_VAULT_ID` optional; ohne sie behält jede Datei ihren üblichen Ort.

### Lizenz in einem Container aktivieren

Eine Consultant- oder Enterprise-Lizenz ist an den Maschinen-Fingerprint gebunden, und in einem Container liegt der Fingerprint im Lizenzstatus auf dem Volume `/swao-home`. Fordern Sie die Lizenz mit demselben eingebundenen Volume an, aktivieren und nutzen Sie sie so, damit jeder spätere Start denselben Fingerprint und die aktivierte Lizenz sieht. `<swao-image>` steht für das Consultant- oder Enterprise-Image, das Sie verwenden:

```bash
# 1. Request: prints the request token with the fingerprint of this volume
#    (add --tier enterprise for an Enterprise licence; the default is consultant)
docker run --rm -v swao_home:/swao-home <swao-image> license request

# 2. Activate the key you received (written to /swao-home/licence.json)
docker run --rm -v swao_home:/swao-home <swao-image> license activate <key>

# 3. Check, then run as usual with the same volume
docker run --rm -v swao_home:/swao-home <swao-image> license status
```

Zwei Containerstarts auf demselben Volume behalten einen Fingerprint und eine Lizenz, auch wenn sich der Hostname des Containers ändert. Ein Start ohne das Volume oder mit einem neuen ist ein Erststart mit neuem Fingerprint, und die Lizenz gilt dort nicht. In Kubernetes gibt der Wert `pvcName` unten jedem Pod dasselbe Volume. Die Speicherorte außerhalb eines Containers nennt die [Lizenzverwaltung](/de/runbooks/licence-management#_5-speicherort-der-lizenzdatei).

### Kubernetes (Helm)

Das Beispiel-Chart in `examples/helm/swao/` führt SWAO als Job mit derselben Struktur aus. Die relevanten Werte:

```yaml
home:
  pvcName: swao-home        # existing PersistentVolumeClaim, mounted on /swao-home; without it every pod is a first run
  vaultId: swao-prod        # becomes SWAO_VAULT_ID
credentialsSecretName: swao-credentials   # existing Secret whose keys are SWAO_CREDENTIAL_* names (envFrom)
```

Nutzen Sie `credentialsSecretName` statt der Inline-Map `credentials:`, damit kein Credential-Wert in der Values-Datei steht.

---

## 3. Health Check vor assess ausführen

```bash
# Check all probes before running a full assessment
docker run --rm \
  -e ANTHROPIC_API_KEY="${ANTHROPIC_API_KEY}" \
  -v swao_home:/swao-home \
  ghcr.io/accenture/swao:latest \
  health-check
```

---

## 4. Docker Compose-Beispiel

Für persistente Named Volumes und einfachere Mehrfachnutzung:

```yaml
# docker-compose.yml
version: "3.9"

services:
  swao:
    image: ghcr.io/accenture/swao:latest
    environment:
      - ANTHROPIC_API_KEY=${ANTHROPIC_API_KEY}
      - SWAO_LOG_LEVEL=info
      - SWAO_VAULT_ID=swao-compose
    volumes:
      - workspace:/workspace
      - output:/output
      - swao_home:/swao-home
    command: assess --app sovereign-health --workspace /workspace --output /output

  swao-mcp:
    image: ghcr.io/accenture/swao:latest
    environment:
      - ANTHROPIC_API_KEY=${ANTHROPIC_API_KEY}
      - SWAO_VAULT_ID=swao-compose
      - SWAO_MCP_TOKEN=${SWAO_MCP_TOKEN}   # mandatory with --allow-remote
    volumes:
      - swao_home:/swao-home
    ports:
      - "3737:3737"
    command: mcp --http --host 0.0.0.0 --port 3737 --allow-remote
    restart: unless-stopped

volumes:
  workspace:
  output:
  swao_home:
```

Ein veröffentlichter MCP-Port ist eine Remote-Bindung: Im Container muss der Server auf allen Schnittstellen lauschen, was `--allow-remote` erfordert, und mit `--allow-remote` startet er ohne `SWAO_MCP_TOKEN` nicht. Jeder Client sendet `Authorization: Bearer <token>`. Der Server hat kein eigenes TLS: Betreiben Sie ihn in einem vertrauenswürdigen Netz oder hinter einem TLS-Proxy. Siehe [MCP-Server-Integration](/de/runbooks/mcp-integration).

MCP-Server im Hintergrund starten und ein einmaliges Assessment ausführen:

```bash
docker compose up -d swao-mcp
docker compose run --rm swao
```

---

## 5. Workspace-Volume befullen

So werden Daten aus einem lokalen Verzeichnis in das Named Volume `workspace` kopiert:

```bash
# Copy workspace files into the named volume
docker run --rm \
  -v "$(pwd)/my-workspace:/src" \
  -v "swao_workspace:/workspace" \
  alpine sh -c "cp -r /src/. /workspace/"
```

Alternativ kann ein Host-Verzeichnis direkt als Bind-Mount eingebunden werden (den `workspace:`-Volume-Verweis durch einen absoluten Host-Pfad ersetzen):

```yaml
volumes:
  - /path/to/my-workspace:/workspace
```

---

## 6. Air-Gap-Betrieb mit --skip-llm

Verwenden Sie `--skip-llm`, um LLM-Passes vollständig zu überspringen, hilfreich für CI-Pipelines oder Umgebungen ohne LLM-Zugang.

```bash
docker run --rm \
  -v "$(pwd)/workspace:/workspace" \
  -v "$(pwd)/output:/output" \
  ghcr.io/accenture/swao:latest \
  assess --app sovereign-health --skip-llm --workspace /workspace --output /output
```


---

## 7. Image-Versionen festschreiben

Den Tag `:latest` in Produktions-Pipelines vermeiden. Stattdessen auf ein bestimmtes Release festschreiben:

```bash
docker pull ghcr.io/accenture/swao:0.5.1
docker run --rm \
  -e ANTHROPIC_API_KEY="${ANTHROPIC_API_KEY}" \
  -v "$(pwd)/workspace:/workspace" \
  ghcr.io/accenture/swao:0.5.1 \
  assess --app sovereign-health --workspace /workspace
```

Aktuelle Release-Tags sind unter `https://github.com/Accenture/SWAO/releases` aufgelistet.
