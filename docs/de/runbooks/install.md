# Installation

SWAO gibt es als in sich geschlossene Binary und als Docker-Image. Wählen Sie die Variante, die zu Ihrer Umgebung passt.

---

## Systemvoraussetzungen

| Punkt | Voraussetzung |
|---|---|
| Betriebssystem | Windows 10+ x64, macOS 12+ (Intel oder Apple Silicon), Linux x64 (Ubuntu 22.04+ empfohlen) |
| Git | Nötig, um eine App aus einem Repository zu bewerten (SWAO klont das Repository bei der ersten Bewertung) |
| Node.js | Nur für den Build aus dem Quellcode nötig (v20 LTS oder neuer) |
| Docker | Nur für die Installation per Docker nötig |

---

## Option A: Binary herunterladen (empfohlen)

Laden Sie die aktuelle Community-Binary von der GitHub-Releases-Seite herunter:

**https://github.com/Accenture/SWAO/releases/latest**

| Plattform | Herunterzuladende Datei |
|---|---|
| Windows x64 | `swao-community-win-x64.exe` |
| macOS Apple Silicon (M1/M2/M3) | `swao-community-macos-arm64` |
| macOS Intel | `swao-community-macos-x64` |
| Linux x64 | `swao-community-linux-x64` |

Prüfen Sie den Download immer gegen `checksums.sha256` (im Release enthalten):

```bash
# macOS / Linux
sha256sum --check checksums.sha256

# Windows (PowerShell)
Get-FileHash swao-community-win-x64.exe -Algorithm SHA256
# Compare against the value in checksums.sha256
```

### Windows

```powershell
# Rename and add to PATH
Rename-Item swao-community-win-x64.exe swao.exe
# Move to a directory already on your PATH, e.g.:
Move-Item swao.exe C:\Windows\System32\swao.exe

# Verify
swao health-check
```

Meldet SmartScreen oder ein Endpunktschutz die Binary, hilft [Windows: SWAO-Binary freigeben](/de/runbooks/windows-binary-allowlisting).

### macOS und Linux

```bash
# Make executable and move to PATH
chmod +x swao-community-macos-arm64      # or swao-community-macos-x64 / swao-community-linux-x64
mv swao-community-macos-arm64 /usr/local/bin/swao

# Verify
swao health-check
```

Unter macOS kann Gatekeeper den ersten Start blockieren. So geben Sie die Binary frei:

```bash
xattr -d com.apple.quarantine /usr/local/bin/swao
```

Ausführlich: [Installation unter macOS](/de/runbooks/macos-install) und [Installation unter Linux](/de/runbooks/linux-install).

---

## Option B: Docker

```bash
# Pull the latest Community image
docker pull ghcr.io/accenture/swao:latest

# Run against a local workspace directory
docker run --rm \
  -v "$(pwd):/workspace" \
  -e ANTHROPIC_API_KEY=your-key-here \
  ghcr.io/accenture/swao:latest \
  assess --app <app-id> --workspace /workspace

# Health check
docker run --rm ghcr.io/accenture/swao:latest health-check
```

Alle Konfigurationsmöglichkeiten, darunter die Einrichtung des LLM-Anbieters, der Betrieb ohne Netzverbindung und das
Einbinden der Lizenzdatei, beschreibt das [Runbook zur Docker-Bereitstellung](docker-deployment.md).

---

## Option C: Build aus dem Quellcode

Der Quellcode der Community Edition ist im [SWAO-Repository](https://github.com/Accenture/SWAO) unter Apache 2.0
veröffentlicht. Sie brauchen Node.js 20 LTS oder neuer und pnpm 10 oder neuer:

```bash
git clone https://github.com/Accenture/SWAO.git
cd SWAO
pnpm install
```

Entwicklungsumgebung, Prüfungen und Commit-Konvention beschreibt
[CONTRIBUTING.md](https://github.com/Accenture/SWAO/blob/main/CONTRIBUTING.md). Für die tägliche Nutzung sind Option A
(Binary) oder Option B (Docker) einfacher.

---

## Erster Start

Nach der Installation:

```bash
# Open the terminal interface and choose 1 Workspace Setup (guided setup per assessment type)
swao menu

# Or scaffold the workspace and the first app on the command line
swao init --name <your-app-name>

# Verify your workspace and configuration
swao health-check

# Run your first assessment
swao assess --app <your-app-name>
```

Weiter mit dem [Workspace-Setup](/de/workspace-setup).

---

## Editionen Consultant und Enterprise

Die Binaries von Consultant und Enterprise enthalten zusätzliche Funktionen wie HTML-Publikationen, PDF-Berichte, die
Landing-Zone-Live-Bewertung (Consultant), Power-BI-Vorlagen sowie die Portfolio-Sichten, den Engagement Hub und den
MCP-Server (Enterprise).

Eine Lizenz fordern Sie unter [swao-tool@accenture.com](mailto:swao-tool@accenture.com) an.

Was jede Stufe enthält, zeigt die Seite [Funktionen und Editionen](/de/features).

---

## SWAO aktualisieren

Laden Sie die neue Binary aus dem aktuellen GitHub-Release herunter und ersetzen Sie die alte. SWAO hat keine
eingebaute automatische Aktualisierung.

Für Docker: `docker pull ghcr.io/accenture/swao:latest`.
