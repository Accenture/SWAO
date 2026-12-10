# BSI C3A: Criteria enabling Cloud Computing Autonomy (BSI_C3A)

This page describes the community framework `BSI_C3A` as shipped with SWAO: what it covers, when to use it, what SWAO checks, and how to enable it.

## Summary

| Property | Value |
|---|---|
| Framework ID (for `regimes_active`) | `BSI_C3A` |
| Authority / publisher | Bundesamt für Sicherheit in der Informationstechnik (BSI), Germany |
| Version | C3A v1.0 (27.04.2026) |
| Status | Published guiding framework; not binding in itself |
| SWAO catalogue version | 1.0.0 |
| Total controls | 59 (43 criteria, 16 additional criteria) |
| Language | English (verbatim BSI text; a German BSI version is announced but not yet published) |
| Scoring mode | `binary` |
| Assessment types (metadata) | `app`, `lz`, `aud`, `service` |
| Licence | BSI C3A content under CC BY-ND 4.0; criterion texts are reproduced verbatim and unmodified, and the framework folder carries the licence notice. SWAO additions are marked as such. Not endorsed by the BSI. |
| Folder | `bsi-c3a` |

## What it is

C3A (Criteria enabling Cloud Computing Autonomy) is the BSI catalogue of criteria for assessing whether a set of cloud services allows self-determined use within its risk context. It complements C5: C5 covers the security of a cloud service, C3A covers its autonomy, and C3A presupposes that the provider meets C5.

C3A adopts the categories of the EU Cloud Sovereignty Framework and covers six of them: SOV-1 Strategic, SOV-2 Legal & Jurisdictional, SOV-3 Data, SOV-4 Operational, SOV-5 Supply Chain and SOV-6 Technology Sovereignty. SOV-7 Security & Compliance is left to C5, and SOV-8 Environmental Sustainability is outside the BSI's remit.

The catalogue is a menu. It has criteria and additional criteria that raise the bar, and several criteria exist as an EU and a German variant, for example data held in the EU or in Germany. The cloud customer picks what applies to its use case. A provider proves fulfilment through an audit; BSI has announced guidance for C3A audits, comparable to C5 attestations.

## Who should use it in SWAO and when

- Engagements that select or review a cloud provider under a German or European sovereignty requirement: "which C3A criteria does our chosen service meet, and which evidence do we still need from the provider?"
- Public-sector and KRITIS workloads that already use `BSI_C5` and need the sovereignty view next to it.
- Teams building their own cloud service that want to prepare for a C3A audit (assessment type `service`).

## What SWAO checks

Controls are evaluated in [Pass 11 (compliance evaluation)](/passes/11-comp), in the same way as for every community framework: the LLM rates each control `SATISFIED`, `PARTIAL`, `GAP`, `UNKNOWN` or `N_A` from the signals of the run. Without a configured LLM provider every control is reported as `UNKNOWN`. The [landing-zone live assessment](/assessment/landing-zone-live) evaluates the framework from the live posture signals with the same rules.

C3A regulates the cloud provider. SWAO assesses your workload and landing zone, so most criteria are decided from documents the provider gives you, and a few from what SWAO can observe. The controls are scoped accordingly: an application assessment evaluates 5 of them, a landing-zone assessment 12, a service portfolio assessment 16 and an audit all 59; the others are reported as not evaluated (out of scope) for that assessment type.

### What evidence the controls expect

| Evidence | Criteria |
|---|---|
| Landing-zone signals: live posture and catalogue facts (LZ, TF, CRYPTO) | data residence (SOV-3-01-C1, -C3, -C4), external key management (SOV-3-02-C), logging offered to the customer (SOV-3-04-C), and jurisdiction, head office and control of the region operator (SOV-1-01-C1, SOV-1-02-C1, SOV-1-03-C1) |
| Code and configuration signals (IAM, CRYPTO, SBOM, EGR) | external identity provider (SOV-3-03-C), client-side encryption (SOV-3-05-C); software components (SOV-5-01-C) and external service dependencies (SOV-5-03-C) when the assessed application is itself the cloud service |
| Documents (governance controls; signals alone never satisfy them) | the other 44 requirements, for example personnel (SOV-4-01), SOC location (SOV-4-04), disconnect and reconnect (SOV-4-09, SOV-4-10), supply chain inventories (SOV-5-02, SOV-5-04), source code backup (SOV-6-01) |
| Not visible to the customer | SOV-4-05-AC2, SOV-4-08-AC, SOV-4-09-AC: information the provider gives the authority on request |

Place provider documents (C3A audit report, contract annexes, provider statements) in `apps/<app-id>/wsp/inputs/` or, for a landing zone, in `landing-zones/<lz-id>/ingestion/`, so that they are read as evidence. Without them, expect `UNKNOWN` for the governance controls.

### Use of a feature is not the same as its offer

Fifteen SOV-3 requirements ask the provider to offer an option, for example "MUST provide a service option" or "MUST allow the integration of external encryption key management". When SWAO sees that your landing zone uses the option, for example keys held outside the provider, this supports `SATISFIED`. When your landing zone does not use it, that does not show that the provider lacks it. Read a `GAP` on these controls with that in mind and check the provider's service documentation.

Residency and key-custody checks in the live assessment need your choice in a client landing-zone policy baseline: the allowed countries and operator jurisdictions (`region_residency`) and the minimum key custody (`encryption_at_rest`, for example `hyok`). Without a baseline these checks give no evidence for C3A.

### C5 as a prerequisite

C3A presupposes that the provider meets C5, so select `BSI_C5` together with `BSI_C3A`. The framework declares no sovereignty requirement of its own for the [landing-zone assessment](/assessment/landing-zone): jurisdiction and residency are your choice in C3A, and you set them in a client policy baseline.

### EU and German variants, additional criteria

By default SWAO applies the EU variants and the criteria (33 controls). Set the top-level `framework_context` in the app's `.swao.yml` to include the rest:

```yaml
framework_context:
  c3a_localisation: de     # the 10 German variants, for example SOV-3-01-C4 customer data in Germany
  c3a_additional: "true"   # the 16 additional criteria, for example SOV-3-02-AC external keys for SaaS
```

Controls that do not apply are reported as `N_A`. For the landing-zone live assessment, set the same keys in the workspace-root `.swao.yml`, which that assessment reads.

## Control structure

| Group | Controls |
|---|---|
| SOV-1 Strategic Sovereignty | 7 |
| SOV-2 Legal & Jurisdictional Sovereignty | 5 |
| SOV-3 Data Sovereignty | 15 |
| SOV-4 Operational Sovereignty | 19 |
| SOV-5 Supply Chain Sovereignty | 9 |
| SOV-6 Technology Sovereignty | 4 |
| **Total** | **59** |

Control IDs keep the BSI ID: `SOV-3-02-C` becomes `BSI_C3A_SOV-3-02-C`, and the original ID is kept in `official_control_id`. The group (pillar), the topic heading (title) and the requirement text (description) are the BSI's English text, verbatim. The BSI supplementary information of a topic follows the text of every requirement of that topic, under its BSI label, for example `SOV-1-02-SI Supplementary information`. `SOV-4-01-C3` keeps its BSI ID although the BSI labels it an additional criterion; SWAO treats it as one. Tags mark the variants (`loc_eu`, `loc_de`), the additional criteria (`additional`) and the offering-type criteria (`offering`).

Default severities: high 33, medium 26 (German variants and additional criteria). Layers: 47 controls are `governance` (decided from documents only), 12 `runtime` (a signal prefix next to a document input).

## Cross-mapping to other frameworks

12 of 59 controls carry 15 `maps_to` references to controls with the same subject: `EC_CSF` (8), `SECNUMCLOUD` (2), `EUCS` (2), `BSI_C5` (2) and `DORA` (1). The mapping is a reviewed SWAO analysis, not an official crosswalk; thematic links that are weaker are not shipped. The framework also ships a `service-controls.yaml` for the landing-zone views with the three controls that a posture check can decide (external key management, external identity provider, logging), marked `confidence: derived` until a human review.

## Get or customise this framework

- Source: [github.com/Accenture/SWAO/tree/main/community-frameworks/bsi-c3a](https://github.com/Accenture/SWAO/tree/main/community-frameworks/bsi-c3a)
- Upstream publication: [BSI: C3A - Criteria enabling Cloud Computing Autonomy](https://www.bsi.bund.de/EN/Themen/Unternehmen-und-Organisationen/Informationen-und-Empfehlungen/Empfehlungen-nach-Angriffszielen/Cloud-Computing/C3A/C3A_node.html)

To customise it for one engagement, copy the folder into the workspace at `wsp/inputs/catalogs/community/bsi-c3a/` and edit the copy. Keep the `id` in `regime_meta` unchanged, and check the copy with the [health check](/health-check). The licence does not allow sharing a changed version of the BSI text: change SWAO fields such as severity, scope or evidence, not the criterion text, if you pass the copy on.

## How to enable

1. Copy the `bsi-c3a` folder into `wsp/inputs/catalogs/community/` in the workspace.
2. Add the framework ID to the app's `.swao.yml`, preferably together with `BSI_C5`:

   ```yaml
   assessment:
     regimes_active: [BSI_C3A, BSI_C5]
   ```

3. Run the [application assessment](/assessment/application) or the [landing-zone live assessment](/assessment/landing-zone-live) with an LLM configured.

## Limitations and notes

- **A provider catalogue.** C3A addresses the cloud provider. SWAO shows what your workload and landing zone use and which provider evidence is still missing; about three quarters of the criteria are decided from documents.
- **Not an attestation.** Fulfilment of C3A is shown by an audit of the provider. SWAO outcomes come from an LLM that interprets signals and documents; they support expert review and are not an audit opinion.
- **English text.** The criterion texts are BSI's English text, unchanged. BSI announced a German version for the second quarter of 2026; it was not published when this catalogue was built.
- **C5 version.** C3A builds on C5:2026; the SWAO `BSI_C5` framework is C5:2020, so the two `maps_to` links into `BSI_C5` point at C5:2020 controls.
- **The BSI text as published.** The licence does not allow corrections, so four editorial slips of v1.0 ship unchanged, for example `SOV-4-04-C1` refers to the disconnect as SOV-4-10 (Disconnect is SOV-4-09). The framework README lists them.
- This page and SWAO results are not legal advice.

C3A - Criteria enabling Cloud Computing Autonomy, v1.0 (27.04.2026), © Federal Office for Information Security (BSI) 2026, licensed under [CC BY-ND 4.0](https://creativecommons.org/licenses/by-nd/4.0/). SWAO IDs, severities, evidence bindings, scopes and cross-mappings are SWAO additions and not part of the BSI work.

## Related pages

- [Frameworks overview](/frameworks/)
- [BSI C5:2020](/frameworks/bsi-c5)
- [EC Cloud Sovereignty Framework](/frameworks/ec-csf)
- [Pass 11: compliance evaluation](/passes/11-comp)
- [Landing-zone live assessment](/assessment/landing-zone-live)
