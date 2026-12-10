# MITRE ATT&CK Enterprise Mitigations (SWAO community framework)

Framework id `MITRE_ATTACK`, signal prefix `ATTACK`, catalogue version 1.0.0, ATT&CK v20.1.

This folder packages the **active mitigations of the MITRE ATT&CK® Enterprise matrix v20.1** as a SWAO community
framework: 42 controls, one per mitigation from M1013 to M1060. M1055 Do Not Mitigate and M1056 Pre-compromise are
excluded. ATT&CK is a knowledge base of adversary tactics and techniques, not a list of obligations. SWAO therefore
assesses the mitigations, and each control lists the techniques and tactics it mitigates as tags. A gap then names
the attack techniques it leaves open. The design is in `docs/design/131-mitre-attack-community-framework.md` of the
SWAO repository (#4637).

Available on every edition (Community, Consultant, Enterprise), like every community framework. Not pre-installed
by `swao init`; copy the folder into `wsp/inputs/catalogs/community/` of a workspace and add `MITRE_ATTACK` to
`assessment.regimes_active`.

## Files

| File | Content | Generated |
|---|---|---|
| `framework-meta.yaml` | SWAO framework metadata, MITRE notice in `redistribution_note` | hand-written |
| `input.csv` | One row per mitigation: MITRE name and description, SWAO treatment columns | yes |
| `controls.yaml` | 42 SWAO controls built from `input.csv` and `framework-meta.yaml` | yes |
| `service-controls.yaml` | SWAO capability tags to mitigations, derived from the CTID cloud mappings | yes |
| `LICENSE-MITRE-ATTACK.txt` | MITRE's ATT&CK licence and disclaimers, copied unchanged | copied |
| `README.md` | This file | hand-written |

## How the controls are built

The generator is `scripts/generate-mitre-attack-controls.py` in the SWAO repository. It reads the pinned STIX 2.1
bundle `enterprise-attack-20.1.json` from https://github.com/mitre-attack/attack-stix-data and checks its sha256
(`539a843a7b53ed9749740b2123dddae3726b1a4831841c32aca740b011b910b5`, also in `controls.yaml` `source_sha256`).

- **Ids.** `MITRE_ATTACK_<M-id>`, for example `MITRE_ATTACK_M1032`. The ATT&CK id is kept in
  `official_control_id` and in the title.
- **Text.** The mitigation name and description are MITRE's text, verbatim. Dashes are normalised as for every
  third-party text in SWAO (en-dash and em-dash become a hyphen); ATT&CK v20.1 contains none, so no character
  changed.
- **Tags.** Every technique and sub-technique id that the bundle's `mitigates` relationships link to the mitigation
  (revoked and deprecated objects left out), then the tactic ids of those techniques (518 distinct techniques over
  all controls).
- **Evidence.** `evidence_basis` names only signal prefixes that a SWAO pass emits (IAM, LZ, LZR, CRYPTO, SBOM, TF,
  EGR, DATA, DYN, INV, STATE, MAL, CTX). LZ evidence in an application run is catalogue fit, not live posture. The
  four governance mitigations (M1013, M1017, M1019, M1060) carry `layer: governance` and need a document; code
  signals alone never satisfy them.
- **Not applicable by default.** Nine Windows or host mitigations carry `applies_when` and are N/A unless the
  workspace sets the top-level `framework_context` of `.swao.yml`:
  `host_platform: windows` for M1015, M1024, M1025 and M1052; `host_managed: "true"` for M1034, M1040, M1043, M1044
  and M1046 (M1046 is also marked `csp_inherited`).
- **Cross-mapping.** `maps_to` names ISO/IEC 27001:2022 Annex A controls of the bundled `ISO_27001` framework, a
  reviewed subset of an analyst anchor table. Coarse anchors are left out. The reverse direction (other frameworks
  mapping to these controls) follows in a later sprint.
- **Service mapping.** `service-controls.yaml` maps SWAO capability tags to at most three mitigations. CSP services
  of the CTID Mappings Explorer (AWS and GCP at ATT&CK 19.1, Azure at 16.1, remapped to 20.1) are assigned
  capability tags, and each capability lists the mitigations whose technique set is most similar. Every row is
  `confidence: derived` until a human review. Logging services carry no CTID technique scores, so
  `audit_logging` and `log_management` stay grey.

To regenerate after a new ATT&CK release (April and October): download the new bundle into an empty folder, update
the pinned version and sha256 in the generator, run it, and review the diff.

```bash
python -I scripts/generate-mitre-attack-controls.py --bundle <folder>/enterprise-attack-20.1.json
python -I scripts/generate-mitre-attack-controls.py --bundle <folder>/enterprise-attack-20.1.json --check
```

## Reading the results

- A SATISFIED mitigation is not "technique covered". ATT&CK does not enumerate every adversary behaviour, and one
  mitigation (for example M1047 Audit) spans more than 100 techniques.
- The landing zone live posture checks (privileged MFA, admin ingress, public exposure, audit trail, backup,
  encryption, credential age) do not yet decide these controls directly. That binding needs a product change
  and is tracked as a follow-up.

## Licence and attribution

MITRE ATT&CK® and ATT&CK® are registered trademarks of The MITRE Corporation.

© 2026 The MITRE Corporation. This work is reproduced and distributed with the permission of The MITRE Corporation.

MITRE grants a non-exclusive, royalty-free licence to use ATT&CK for research, development and commercial
purposes, provided that MITRE's copyright designation and the licence are reproduced in any copy. The full licence
and MITRE's disclaimers are in [LICENSE-MITRE-ATTACK.txt](LICENSE-MITRE-ATTACK.txt).

- **MITRE content in this folder:** the mitigation names and descriptions, the ATT&CK ids, and the technique and
  tactic relationships in `tags`.
- **SWAO additions:** control ids, pillars, severities, evidence bindings, layers, assessment scopes,
  `applies_when` defaults, cross-mappings, remediation text and the service mapping.
- **CTID data:** the service mapping is derived from the Center for Threat-Informed Defense Mappings Explorer
  (Apache-2.0).
- SWAO is not endorsed by MITRE. Using ATT&CK to address categories of techniques does not guarantee full
  defensive coverage.
