# MITRE ATT&CK Enterprise Mitigations (MITRE_ATTACK)

This page describes the community framework `MITRE_ATTACK` as shipped with SWAO: what it covers, when to use it, what SWAO checks, and how to enable it.

## Summary

| Property | Value |
|---|---|
| Framework ID (for `regimes_active`) | `MITRE_ATTACK` |
| Authority / publisher | The MITRE Corporation |
| Version | ATT&CK v20.1 (Enterprise, STIX collection of 2026-11-05) |
| SWAO catalogue version | 1.0.0 |
| Total controls | 42 |
| Language | English (verbatim MITRE text) |
| Scoring mode | `binary` |
| Assessment types (metadata) | `app`, `lz`, `aud` |
| Licence | MITRE ATT&CK content under the ATT&CK licence; the framework folder carries MITRE's copyright notice and licence text. Not endorsed by MITRE. |
| Folder | `mitre-attack` |

## What it is

MITRE ATT&CK® is a knowledge base of adversary tactics and techniques, built from real-world observations. It is not a list of obligations. SWAO therefore assesses the ATT&CK **mitigations**: the defensive measures that prevent techniques from being executed successfully.

The catalogue has one control per active mitigation of the Enterprise matrix, M1013 to M1060. M1055 Do Not Mitigate and M1056 Pre-compromise are left out. The names and descriptions are MITRE's own text. Each control carries, as tags, the ids of the techniques and sub-techniques that the mitigation mitigates and the ids of their tactics. A gap therefore names the attack techniques it leaves open, for example missing multi-factor authentication leaves `T1078.004` Cloud Accounts and `T1110` Brute Force open.

## Who should use it in SWAO and when

- Engagements that want a threat-informed view next to a regulatory framework: "which attacks does this workload resist, and which does it leave open?"
- Financial entities preparing threat-led penetration tests (DORA TLPT, TIBER-EU), whose scenarios are usually written in ATT&CK ids.
- Security architects who want to discuss findings with a SOC or red team in ATT&CK terms.

## What SWAO checks

Controls are evaluated in [Pass 11 (compliance evaluation)](/passes/11-comp), in the same way as for every community framework: the LLM rates each control `SATISFIED`, `PARTIAL`, `GAP`, `UNKNOWN` or `N_A` from the signals of the run. Without a configured LLM provider every control is reported as `UNKNOWN`.

### What evidence the controls expect

| Evidence | Mitigations |
|---|---|
| Code and configuration signals (SBOM, TF, CRYPTO, EGR, DATA, DYN, INV, MAL) | for example M1016 Vulnerability Scanning, M1051 Update Software, M1049 Antivirus/Antimalware |
| Landing zone signals (LZ, LZR) and IAM | for example M1032 Multi-factor Authentication, M1030 Network Segmentation, M1053 Data Backup |
| Documents (governance controls; code signals alone never satisfy them) | M1013 Application Developer Guidance, M1017 User Training, M1019 Threat Intelligence Program, M1060 Out-of-Band Communications Channel |
| A document only (no pass observes it today) | M1020, M1033, M1036, M1038, M1042 |

In an application run the LZ signals describe catalogue fit, not the live posture of a tenant.

### Windows and host mitigations

Nine mitigations are not applicable by default, because a cloud workload assessment rarely covers Windows hosts or endpoints. Set the top-level `framework_context` in the app's `.swao.yml` to include them:

```yaml
framework_context:
  host_platform: windows   # M1015, M1024, M1025, M1052
  host_managed: "true"     # M1034, M1040, M1043, M1044, M1046 (the client operates hosts or endpoints)
```

### Filtering with tags

Every control carries ATT&CK ids as tags: techniques such as `T1078` and `T1078.004`, and tactics such as `TA0001` Initial Access. Use them to build a workspace copy for one tactic, or to look up which mitigations bear on a technique from a threat report.

## Control structure

| Pillar | Controls |
|---|---|
| Identity and Access | 8 |
| Network Protection | 5 |
| Data Protection | 5 |
| Software and Configuration | 13 |
| Application and Endpoint Protection | 6 |
| Logging and Audit | 1 |
| Governance and Awareness | 4 |
| **Total** | **42** |

Control IDs follow the ATT&CK ID: `M1032` becomes `MITRE_ATTACK_M1032`, and the original ID is kept in `official_control_id`.

## Cross-mapping to other frameworks

32 of 42 controls map to ISO/IEC 27001:2022 Annex A (`ISO_27001`), the control set that most other SWAO frameworks cite. The mapping is a reviewed SWAO analysis, not an official crosswalk. The framework also ships a `service-controls.yaml` for the landing zone views, derived from the Center for Threat-Informed Defense cloud mappings (AWS, Google Cloud, Azure) and marked `confidence: derived` until a human review.

## Get or customise this framework

- Source: [github.com/Accenture/SWAO/tree/main/community-frameworks/mitre-attack](https://github.com/Accenture/SWAO/tree/main/community-frameworks/mitre-attack)
- Upstream data: [github.com/mitre-attack/attack-stix-data](https://github.com/mitre-attack/attack-stix-data)

To customise it for one engagement, copy the folder into the workspace at `wsp/inputs/catalogs/community/mitre-attack/` and edit the copy. Keep the `id` in `regime_meta` unchanged, and check the copy with the [health check](/health-check).

## How to enable

1. Copy the `mitre-attack` folder into `wsp/inputs/catalogs/community/` in the workspace.
2. Add the framework ID to the app's `.swao.yml`:

   ```yaml
   assessment:
     regimes_active: [MITRE_ATTACK]
   ```

3. Run the [application assessment](/assessment/application) with an LLM configured.

## Limitations and notes

- **Mitigations, not coverage.** A `SATISFIED` mitigation does not mean that its techniques are covered. ATT&CK does not enumerate every adversary behaviour, and a broad mitigation such as M1047 Audit spans more than 100 techniques.
- **Live posture not yet bound.** The landing zone live posture checks (privileged MFA, admin ingress, public exposure, audit trail, backup, encryption) do not yet decide these controls directly; this is planned.
- **Release cadence.** MITRE publishes ATT&CK in April and October; SWAO pins one release and updates deliberately.
- **Not an audit.** Outcomes come from an LLM that interprets signals and documents. They support expert review and do not replace a penetration test or an audit.

MITRE ATT&CK® and ATT&CK® are registered trademarks of The MITRE Corporation. © 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation.

## Related pages

- [Frameworks overview](/frameworks/)
- [ISO/IEC 27001:2022](/frameworks/iso-27001)
- [Pass 11: compliance evaluation](/passes/11-comp)
