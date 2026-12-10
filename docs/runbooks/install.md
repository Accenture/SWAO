# Installation

SWAO is available as a self-contained binary and a Docker image. Pick the option that suits your environment.

---

## System requirements

| Item | Requirement |
|---|---|
| Operating system | Windows 10+ x64, macOS 12+ (Intel or Apple Silicon), Linux x64 (Ubuntu 22.04+ recommended) |
| Git | Required to assess an app from a repository (SWAO clones the repository at the first assessment) |
| Node.js | Required only when building from source (v20 LTS or later) |
| Docker | Required only for the Docker install path |

---

## Option A: Binary download (recommended)

Download the latest Community binary from the GitHub Releases page:

**https://github.com/Accenture/SWAO/releases/latest**

| Platform | File to download |
|---|---|
| Windows x64 | `swao-community-win-x64.exe` |
| macOS Apple Silicon (M1/M2/M3) | `swao-community-macos-arm64` |
| macOS Intel | `swao-community-macos-x64` |
| Linux x64 | `swao-community-linux-x64` |

Always verify the download against `checksums.sha256` (included in the release):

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

### macOS and Linux

```bash
# Make executable and move to PATH
chmod +x swao-community-macos-arm64      # or swao-community-macos-x64 / swao-community-linux-x64
mv swao-community-macos-arm64 /usr/local/bin/swao

# Verify
swao health-check
```

On macOS, the first run may be blocked by Gatekeeper. To approve:

```bash
xattr -d com.apple.quarantine /usr/local/bin/swao
```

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

See the [Docker deployment runbook](docker-deployment.md) for full configuration options including
LLM provider setup, air-gapped usage, and licence file mounting.

---

## Option C: Build from source

The Community Edition source is published in the [SWAO repository](https://github.com/Accenture/SWAO)
under Apache 2.0. You need Node.js 20 LTS or later and pnpm 10 or later:

```bash
git clone https://github.com/Accenture/SWAO.git
cd SWAO
pnpm install
```

The development setup, the checks and the commit convention are described in
[CONTRIBUTING.md](https://github.com/Accenture/SWAO/blob/main/CONTRIBUTING.md). For day-to-day use,
Option A (binary) or Option B (Docker) is simpler.

---

## First run

After installation:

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

---

## Consultant and Enterprise editions

Consultant and Enterprise binaries include additional features such as HTML publications,
PDF reports, the Landing Zone Live Assessment (Consultant), Power BI templates, and the
portfolio views, the Engagement Hub and the MCP server (Enterprise).

Contact [swao-tool@accenture.com](mailto:swao-tool@accenture.com) to request a licence.

See the [Features & Editions](/features) page for a full breakdown of what each tier includes.

---

## Updating SWAO

Download the new binary from the latest GitHub Release and replace the old one. SWAO has
no built-in auto-update mechanism.

For Docker: `docker pull ghcr.io/accenture/swao:latest`.
