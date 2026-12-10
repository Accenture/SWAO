<!--
// =======================================================================
//
//                          S  W  A  O
//
//     Sovereign Workload Assessment and Onboarding
//     Windows Allowlisting
//
//     Community Edition  -  Apache 2.0
//
//     Website       :  https://steady-echo-yp4z.here.now/
//     Technical Docs:  https://accenture.github.io/SWAO/en/
//     Source Code   :  https://github.com/Accenture/SWAO
//
// =======================================================================
-->
# Windows Binary Allowlisting Guide

**Applies to:** `swao-enterprise-win-x64.exe` distributed via GitHub Releases or operator channels.

SWAO's Windows binary is packaged using `@yao-pkg/pkg` (Node.js runtime + bundled
application). Some security tools flag pkg-packaged binaries via heuristics because they
self-extract a temporary snapshot at startup. This is not malware: it is a packaging
artefact. The extractions go to `%TEMP%\pkg-<hash>\` and are cleaned up on exit.

---

## Step 1: Verify the SHA-256 hash

Download the checksum file of your edition from the GitHub Release page alongside the binary
(`SHA256SUMS-community`, `SHA256SUMS-consultant` or `SHA256SUMS-enterprise`, each with a signed
`.asc`; see [Verify a release](verify-release.md)):

```
https://github.com/Accenture/SWAO/releases/download/vX.Y.Z/SHA256SUMS-enterprise
```

Compute the local hash on Windows (PowerShell):
```powershell
Get-FileHash swao-enterprise-win-x64.exe -Algorithm SHA256 | Select-Object Hash
```

Or Command Prompt:
```cmd
certutil -hashfile swao-enterprise-win-x64.exe SHA256
```

Compare against the `swao-enterprise-win-x64.exe` line of the checksum file. If hashes match,
the binary is unmodified from the CI build. If they do not match, do not run the binary.

---

## Step 2: Check the VirusTotal report

The release process submits the released binaries to VirusTotal. Look a binary up by its
SHA-256 hash on virustotal.com to see its report.

If the scan shows detections, check whether they are:
- **Heuristic / generic** (e.g. "packed binary", "temp-dir dropper"): expected for
  pkg-packaged binaries. Submit a false-positive report to each vendor.
- **Signature match** to a known malware family: contact Accenture before proceeding.

---

## Step 3: Add to endpoint-protection allowlist

### Windows Defender (manual)

```powershell
Add-MpPreference -ExclusionPath "C:\path\to\swao-enterprise-win-x64.exe"
```

Or by process name:
```powershell
Add-MpPreference -ExclusionProcess "swao-enterprise-win-x64.exe"
```

A hash-based allow rule (it survives a rename) is set as a custom indicator, see the next section.

### Enterprise GPO (Windows Defender)

1. Open `Group Policy Management` > your target OU.
2. `Computer Configuration` > `Administrative Templates` > `Windows Defender Antivirus`
   > `Exclusions` > `Path Exclusions`.
3. Add the full path to `swao-enterprise-win-x64.exe`.

Or use Defender ATP / Intune custom indicator (hash-based):
- Navigate to `Security Center` > `Settings` > `Endpoints` > `Indicators`.
- Add SHA-256 hash. Action: `Allow`. Scope: your deployment group.

### CrowdStrike

Submit a Machine Learning (ML) exclusion or IOA exclusion via the CrowdStrike console:
- `Configuration` > `Prevention Policy` > `Machine Learning` > `Add exclusion`.
- Use full path or SHA-256.

---

## Step 4: SmartScreen (first-run dialog)

If Windows SmartScreen shows "Windows protected your PC":

1. Click **More info**.
2. Click **Run anyway**.

This is expected for binaries that are not yet in Microsoft's reputation database.
Code signing for future releases will eliminate this dialog.

---

## Step 5: The binary does not start on a managed notebook

**Symptom:** on a corporate-managed Windows notebook, `swao-<edition>-win-x64.exe --version` prints nothing and does
not return; the process stays in Task Manager (about 2.5 MB of memory) and cannot be stopped ("Access is denied")
until you sign out. The same binary starts in about a second on a machine without the endpoint agent.

**Cause:** the Windows binaries are not yet Authenticode-signed. Some endpoint-protection and privilege-management
products hold an unsigned executable at start without showing a dialog. Signing the Windows binaries is planned for a
coming release.

**What to do:**

1. Ask your IT or security team to allow the binary by its SHA-256 hash (Step 1) or by its path, with the
   communication template below.
2. Meanwhile, run SWAO in a container: the Docker images need no Windows executable (see
   [Install, Option B: Docker](install.md#option-b-docker)).
3. Or build and run SWAO from source with Node.js (`node dist/index.js`), see `CONTRIBUTING.md`.

Sign out (or restart) to clear processes that are held.

---

## Communication template

> **Subject:** SWAO binary allowlisting: action required before first use
>
> Please add the attached SWAO binary (`swao-enterprise-win-x64.exe`) to your endpoint-protection
> allowlist before deploying. The binary is packaged using Node.js pkg and triggers
> heuristic false positives in some AV engines.
>
> **SHA-256:** `<paste from the checksum file>`
> **VirusTotal report:** `<paste the VirusTotal link of the SHA-256 hash>`
>
> All detections are heuristic (no signature match). Steps to allowlist are at:
> `docs/runbooks/windows-binary-allowlisting.md` in the SWAO repository.
>
> Contact: https://github.com/Accenture/SWAO/issues
