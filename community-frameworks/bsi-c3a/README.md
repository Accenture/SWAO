# BSI C3A Criteria enabling Cloud Computing Autonomy (SWAO community framework)

Framework id `BSI_C3A`, signal prefix `C3A`, catalogue version 1.0.0, C3A v1.0 of 27.04.2026.

This folder packages the **BSI C3A - Criteria enabling Cloud Computing Autonomy** as a SWAO community framework:
59 controls, one per requirement (43 criteria and 16 additional criteria) in the six groups SOV-1 Strategic
Sovereignty to SOV-6 Technology Sovereignty. C3A is the BSI catalogue for assessing whether a set of cloud services
allows self-determined use. It complements C5 (security) with autonomy and presupposes that the provider meets C5.
The design is in `docs/design/133-bsi-c3a-community-framework.md` of the SWAO repository (#4683).

Available on every edition (Community, Consultant, Enterprise), like every community framework. Not pre-installed
by `swao init`; copy the folder into `wsp/inputs/catalogs/community/` of a workspace and add `BSI_C3A` to
`assessment.regimes_active`, preferably together with `BSI_C5`.

## Files

| File | Content | Generated |
|---|---|---|
| `framework-meta.yaml` | SWAO framework metadata, BSI attribution in `redistribution_note` | hand-written |
| `input.csv` | One row per requirement: BSI id, label, group, topic, section, page, verbatim text, the supplementary information of the topic, SWAO treatment columns | yes (from the PDF) |
| `controls.yaml` | 59 SWAO controls built from `input.csv` and `framework-meta.yaml` | yes |
| `service-controls.yaml` | SWAO capability tags to the three controls a posture check can decide | yes |
| `LICENSE-CC-BY-ND-4.0.txt` | Creative Commons Attribution-NoDerivatives 4.0 International legal code, unchanged | copied |
| `README.md` | This file | hand-written |

## How the controls are built

The generator is `scripts/generate-bsi-c3a-controls.py` in the SWAO repository. It reads the BSI PDF
`C3A_Cloud_Computing_Autonomy_EN.pdf` (v1.0, 16 pages) and checks its sha256
(`d985b4e7a9969aefda5882a02eeaf4fd97636b2a3ae30f868b25c01a5dcffe2d`, also in `controls.yaml` `source_sha256`).
BSI publishes C3A as a PDF only; there is no machine-readable version.

- **Ids.** `BSI_C3A_<BSI id>`, for example `BSI_C3A_SOV-3-02-C`. The BSI id is kept unchanged in
  `official_control_id`, including `SOV-4-01-C3`, which the BSI labels an additional criterion.
- **Text.** `pillar` is the BSI group heading, `title` the BSI topic heading with the id, `description` the BSI
  requirement text, all verbatim. The supplementary information of a topic follows the text of every requirement
  of that topic, under the BSI's own label line (for example `SOV-1-02-SI Supplementary information`). The only
  normalisation SWAO applies to third-party text, en-dash and em-dash to a hyphen, changes nothing here: the C3A
  requirement texts contain neither.
- **Verbatim check.** The text is extracted with one PDF library (pdfminer.six) and checked control by control
  against a second extraction (pypdf): each text must occur, after whitespace normalisation only, between its own
  id line and the next item.
- **Variants.** The EU variants and the criteria apply by default (33 controls). The ten German variants carry
  `applies_when: {c3a_localisation: de}`, the 16 additional criteria `applies_when: {c3a_additional: "true"}`.
  Set the top-level `framework_context` of `.swao.yml` to include them:

  ```yaml
  framework_context:
    c3a_localisation: de
    c3a_additional: "true"
  ```

  Without the keys those controls are reported as N_A, decided by rule without an LLM call.
- **Evidence.** 12 controls bind a signal prefix a SWAO pass or the landing-zone live posture emits (LZ, CRYPTO,
  IAM, TF, SBOM, EGR) next to a document input. The other 47 are `layer: governance`: only a provider document (C3A
  audit report, contract annex, provider statement) can satisfy them.
- **Scope.** C3A regulates the cloud service provider. Most controls are scoped to `aud`; residency, key
  management, identity and logging also to `lz` and `service`; five to `app`.
- **Cross-mapping.** 12 controls carry 15 `maps_to` links to controls with the same subject and obligation in
  `EC_CSF`, `SECNUMCLOUD`, `EUCS`, `BSI_C5` and `DORA`. Weaker thematic links are not shipped.
- **Service mapping.** `service-controls.yaml` maps `key_vault` to SOV-3-02-C, `identity_management` to SOV-3-03-C
  and `audit_logging` and `log_management` to SOV-3-04-C. Every row is `confidence: derived` until a human review.

```bash
python -I scripts/generate-bsi-c3a-controls.py --build-input   # PDF -> input.csv (pdfminer.six)
python -I scripts/generate-bsi-c3a-controls.py --verify-pdf    # verbatim check (pypdf)
python -I scripts/generate-bsi-c3a-controls.py --check         # byte-identical regeneration and mirror
```

## Reading the results

- **Use is not offer.** Fifteen SOV-3 requirements ask the provider to offer an option ("MUST provide a service
  option", "MUST allow the integration of external encryption key management system", "MUST support"). When SWAO
  sees the option in use in your landing zone or workload, for example keys held outside the provider, this
  supports SATISFIED. When it is not in use, that does not show that the provider lacks it: read a GAP on a control
  tagged `offering` with that in mind and check the provider's service documentation.
- **Client baseline.** Residency and key custody give live evidence only with a client landing-zone policy baseline
  that states the allowed countries and operator jurisdictions (`region_residency`) and the minimum key custody
  (`encryption_at_rest`, for example `hyok`).
- **C5 prerequisite.** C3A presupposes that the provider meets C5 (C3A p. 4, section 1.2). The framework declares no
  sovereignty requirement for the landing-zone fit; select `BSI_C5` alongside `BSI_C3A`.
- **C5 version.** C3A builds on C5:2026. The SWAO `BSI_C5` framework is C5:2020, so the two `maps_to` links into
  `BSI_C5` point at C5:2020 controls.
- **Not an attestation.** Fulfilment of C3A is shown by an audit of the provider. SWAO results support expert
  review and are not an audit opinion.

## Notes on the BSI text

The text is shipped as published; the licence does not allow corrections. Four passages read like editorial slips
in v1.0:

1. `SOV-4-01-C3` is labelled "Additional criterion" but carries a `C3` suffix instead of `AC` (p. 11).
2. `SOV-4-02-C2` requires access paths "within the EU" but restricts access from "outside Germany" (p. 11).
3. `SOV-4-04-C1` and `-C2` refer to the disconnect as "SOV-4-10" (Disconnect is SOV-4-09, p. 12); `SOV-4-10-C`
   writes "SOV-4-9-C" without the zero (p. 14).
4. `SOV-1-03-SI` defines effective control as influence "from non-EU undertakings" (p. 7), which reads inverted
   against `SOV-1-03-C1`.

## Licence and attribution

C3A - Criteria enabling Cloud Computing Autonomy, v1.0 (27.04.2026), © Federal Office for Information Security
(BSI) 2026, licensed under [CC BY-ND 4.0](https://creativecommons.org/licenses/by-nd/4.0/). The licence text is in
[LICENSE-CC-BY-ND-4.0.txt](LICENSE-CC-BY-ND-4.0.txt). Source:
https://www.bsi.bund.de/SharedDocs/Downloads/EN/BSI/Publications/CloudComputing/C3A_Cloud_Computing_Autonomy.html

- **BSI content in this folder:** the criterion and supplementary information ids, the group and topic headings
  and the requirement and supplementary information texts, reproduced verbatim and unmodified.
- **SWAO additions:** control ids, severities, layers, evidence bindings, assessment scopes, `applies_when`
  defaults, tags, cross-mappings, remediation text and the service mapping. They are not part of the BSI work.
- The licence does not allow sharing a changed version of the BSI text. If you customise a copy, change SWAO
  fields (severity, scope, evidence), not the criterion text.
- SWAO is not endorsed by the BSI.
