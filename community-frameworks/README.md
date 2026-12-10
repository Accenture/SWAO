```
// =======================================================================
//
//                          S  W  A  O
//
//     Sovereign Workload Assessment and Onboarding
//     Community Frameworks
//
//     Community Edition  -  Apache 2.0
//
//     Website       :  https://accenture.github.io/SWAO/
//     Source Code   :  https://github.com/Accenture/SWAO
//
// =======================================================================
```

# SWAO Community Frameworks

Community frameworks for SWAO - Sovereign Workload Assessment and Onboarding.

Each framework is a pair of YAML files:

| File | Purpose |
|---|---|
| `framework-meta.yaml` | Framework identity, authority, applicability, and contributor attribution |
| `controls.yaml` | Control definitions with signal mappings and guidance |

## Available frameworks

| ID (for `regimes_active`) | Folder | Framework | Controls |
|---|---|---|---|
| `AI_10_PILLARS` | `ai-10-pillars` | 10 Pillars of Secure AI Systems | 11 |
| `BSI_C3A` | `bsi-c3a` | BSI C3A Criteria enabling Cloud Computing Autonomy (v1.0); BSI content under CC BY-ND 4.0 | 59 |
| `BSI_C5` | `bsi-c5` | BSI Cloud Computing Compliance Criteria Catalogue (C5:2020) | 62 |
| `BSI_GRUNDSCHUTZ_2023` | `bsi-grundschutz-2023` | BSI IT-Grundschutz Kompendium Edition 2023 | 105 |
| `BSI_GRUNDSCHUTZ_PP` | `bsi-grundschutz-plus-plus` | BSI Grundschutz++ (Anwenderkatalog, BSI-Standard 300-1); BSI content under CC BY-SA 4.0 | 1000 |
| `CLIENT_LZ_POLICY_BASELINE` | `client-lz-policy-baseline` | Client LZ Policy Baseline (German public agency default) | 20 |
| `COBIT_5` | `cobit-5` | COBIT 5: Governance and Management of Enterprise IT (original SWAO wording) | 37 |
| `DORA` | `dora` | Digital Operational Resilience Act (Regulation (EU) 2022/2554) with its eight Level 2 acts | 55 |
| `EC_CSF` | `ec-csf` | EC Cloud Sovereignty Framework v1.2.1 | 34 |
| `EU_AI_ACT` | `eu-ai-act` | EU Artificial Intelligence Act | 37 |
| `EU_CRA` | `eu-cra` | EU Cyber Resilience Act (CRA) | 35 |
| `EUCS` | `eucs` | EU Cloud Security Certification Scheme (EUCS) | 66 |
| `GDPR` | `gdpr` | General Data Protection Regulation (Regulation (EU) 2016/679) | 53 |
| `KRITIS_DE` | `kritis-de` | KRITIS-DE: German Critical Infrastructure IT Security | 40 |
| `LLM_SELECTION` | `llm-selection` | LLM Selection Framework for Sovereign Deployment | 34 |
| `MITRE_ATTACK` | `mitre-attack` | MITRE ATT&CK Enterprise Mitigations (v20.1); MITRE content under the ATT&CK licence | 42 |
| `NCA_CCC_CSP` | `nca-ccc-2-2024-csp` | NCA Cloud Cybersecurity Controls (CCC-2:2024): Cloud Service Provider | 37 |
| `NCA_CCC_CST` | `nca-ccc-2-2024-cst` | NCA Cloud Cybersecurity Controls (CCC-2:2024): Cloud Service Tenant | 18 |
| `NCA_ECC` | `nca-ecc-2-2024` | NCA Essential Cybersecurity Controls (ECC-2:2024) | 28 |
| `NIS2` | `nis2` | NIS2: Network and Information Security Directive 2 | 46 |
| `NIST_SP_800_66R2` | `nist-sp-800-66r2-hipaa` | HIPAA Security Rule: Implementation Guidance (NIST SP 800-66 Revision 2) | 49 |
| `OPENSSF_SCORECARD` | `openssf-scorecard` | OpenSSF Security Scorecard | 17 |
| `PCI_DSS` | `pci-dss` | Payment Card Industry Data Security Standard v4.0 | 5 |
| `SAMA_CSF` | `sama-csf-v1` | SAMA Cyber Security Framework v1.0 | 30 |
| `SECNUMCLOUD` | `secnumcloud` | SecNumCloud v3.2: ANSSI Sovereign Cloud Certification | 59 |
| `SOC_2` | `soc-2` | SOC 2 Trust Services Criteria (criterion ids and SWAO's own descriptions; AICPA criteria text not reproduced) | 61 |
| `SWAO_APM` | `swao-apm` | SWAO Application Portfolio Management | 72 |

There is no index file: each folder's `framework-meta.yaml` declares its framework, and
`swao framework list` reads those files in a workspace and lists the frameworks there.

## How to use

SWAO assesses against the frameworks that sit in the workspace. `swao init` seeds a few
demo frameworks; SWAO installs nothing else and never updates a framework copy in the
workspace.

To add a framework, for example from a download of this directory, copy the
framework directory (e.g. `gdpr/`) into the workspace at
`wsp/inputs/catalogs/community/<folder>/`:

```
my-workspace/
  wsp/
    inputs/
      catalogs/
        community/
          gdpr/
            framework-meta.yaml
            controls.yaml
```

Then enable it for an app in `apps/<app-id>/.swao.yml`:

```yaml
assessment:
  regimes_active: [GDPR]
```

The compliance pass evaluates the framework on the next assessment run of that app.

## Customising a framework

Edit `controls.yaml` inside your copied framework directory to add, remove, or adjust
controls for your context.

Controls use paraphrased language - do not reproduce verbatim text from copyrighted
standards documents. Paraphrasing is acceptable fair use; verbatim reproduction is not.

### Organisational controls: `layer: governance`

Every framework follows the same rule (#4656):

- A control is **document-only** when it has at least one `evidence_basis` entry and every
  entry is a document kind: `context_input` (a document in the ingestion folder, named after
  the input) or `manual_questionnaire` (a questionnaire file).
- A document-only control carries `layer: governance`.
- A `layer: governance` control names at least one document kind. It may also name a
  `signal_prefix`, for example `CTX`, next to its document.
- All other kinds are evidence SWAO observes or reads, not documents. These are code and
  configuration signals (`signal_prefix`, `signal`, `local_signal_regex`, `pass`,
  `external_scanner`, `scorecard_api`, `sbom_scan`) and records from a register or a tool
  export (`apm_export`, `csp_certification`, `regulatory_approval`). A control that names one
  of them is not document-only.
- A control with an empty `evidence_basis` is not document-only.
- `layer` takes `runtime` or `governance` in the frameworks SWAO ships.

What `layer: governance` does:

- **Application assessment.** A SATISFIED or PARTIAL verdict needs a cited document named
  after one of the control's `context_input` values. Without one, the verdict becomes "not
  evaluated (insufficient evidence)", because missing evidence is never a pass.
- **Landing zone live assessment.** The control is decided from the documents in the
  landing zone ingestion folder, if its `assessment_type_scope` is empty or lists `lz`. Only
  `context_input` names are matched. A governance control that has only a
  `manual_questionnaire` entry therefore stays not evaluated there, for a reviewer to decide.

When you edit a framework, add `layer: governance` to every document-only control. The
maintainers check the rule for every framework SWAO ships.

### Service mappings list only controls with a signal

`service-controls.yaml` says which controls a cloud service provides or supports, keyed by
capability tag. It lists only controls that a posture signal can decide (#4658):

- A technical control (logging, encryption, access accounts, residency, backup,
  vulnerabilities, network segmentation) names the `signal_prefix` of its subject next to
  its documents (`TF`, `CRYPTO`, `IAM`, `LZ`, `STATE`, `SBOM`, `EGR`). It is not
  document-only and has no `layer: governance`.
- An organisational control (a policy, concept, plan, role, process, test programme,
  procedure, inventory or legal duty) is not listed in any mapping row. A row left without
  controls is removed, so the capability shows no mapping for that framework (grey).

When you add a control to a mapping row, check that it names a signal.

## Contributing a new framework

Open a [GitHub Issue](https://github.com/Accenture/SWAO/issues) using the
**Community Framework** template, or submit a pull request following the guide in
[CONTRIBUTING.md](../CONTRIBUTING.md#contributing-compliance-frameworks).

## Licence

Apache-2.0. See [LICENSE](../LICENSE).
